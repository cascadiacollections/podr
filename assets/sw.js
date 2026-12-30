/* eslint-env serviceworker */
'use strict';

/**
 * Podr service worker.
 *
 * Hand written rather than generated: the caching rules are the interesting part
 * and they are short. Cache names carry a build id derived from the emitted asset
 * names, so a new deploy retires every previous cache.
 *
 * Strategies, by what the request is for:
 *   navigation      network first. Known pages fall back to the cached home
 *                   shell; an unknown path falls back as a 404
 *   app assets      stale while revalidate (instant paint, refreshed in background)
 *   podcast APIs    network first, falling back to the last good response
 *   artwork         left to the browser (see the fetch handler)
 *   audio           never cached (episodes are large; the browser handles ranges)
 */

/**
 * Filled in at build time by CopyAssetsPlugin. The fallbacks keep this file
 * runnable as-is (an unbuilt copy caches the shell and nothing else).
 */
const PRECACHE_ASSETS = self.__PODR_PRECACHE__ || [];
const CACHE_VERSION = self.__PODR_BUILD_ID__ || 'dev';
const SHELL_CACHE = `podr-shell-${CACHE_VERSION}`;
const ASSET_CACHE = `podr-assets-${CACHE_VERSION}`;
const DATA_CACHE = `podr-data-${CACHE_VERSION}`;

// Artwork used to be cached here too; leaving it out of this list lets activate
// delete the podr-images-* caches older builds created
const CURRENT_CACHES = [SHELL_CACHE, ASSET_CACHE, DATA_CACHE];

/**
 * Cached up front so a cold, offline start still renders the app
 */
const SHELL_URLS = ['/', '/index.html', '/top-podcasts.json', '/site.webmanifest'];

/**
 * Hosts whose responses are podcast data worth keeping for offline reads
 */
const DATA_HOSTS = [self.__PODR_API_HOST__, 'itunes.apple.com'];

/**
 * The most podcast data responses kept for offline reads. Every search term and
 * every feed is its own URL, so without a limit a long session (or the days
 * between deploys) keeps adding entries nothing reads again. A refresh moves an
 * entry to the end, so the ones dropped first are the longest unrefreshed.
 */
const DATA_CACHE_MAX_ENTRIES = 100;

/**
 * Extensions treated as immutable, content-hashed app assets
 */
const ASSET_PATTERN = /\.(?:js|css|woff2?|ttf|png|svg|ico|webp)$/i;

const AUDIO_PATTERN = /\.(?:mp3|m4a|aac|ogg|opus|wav|mp4|m4v|webm)(?:$|\?)/i;

self.addEventListener('install', event => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL_CACHE);
      // Individually, so one missing file cannot fail the whole install
      await Promise.all(
        SHELL_URLS.map(url =>
          shell.add(new Request(url, { cache: 'reload' })).catch(() => undefined)
        )
      );

      // The bundle is precached by hashed name, so an offline visit does not
      // depend on what the HTTP cache happens to have retained
      const assets = await caches.open(ASSET_CACHE);
      await Promise.all(
        PRECACHE_ASSETS.map(url =>
          assets.add(new Request(url, { cache: 'reload' })).catch(() => undefined)
        )
      );

      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter(name => name.startsWith('podr-') && !CURRENT_CACHES.includes(name))
          .map(name => caches.delete(name))
      );
      await self.clients.claim();
    })()
  );
});

/**
 * Writes to a cache without ever letting the failure reach the page.
 *
 * A cache write can reject for reasons that have nothing to do with whether the
 * response is good: storage pressure, quota padding for opaque cross-origin
 * responses, or a browser that refuses to store them at all. WebKit is strict
 * here. Awaiting the write inside a fetch handler turned any such refusal into a
 * failed request, which is how every piece of cross-origin artwork ended up as a
 * broken image.
 * @param {string} cacheName
 * @param {Request} request
 * @param {Response} response
 * @returns {Promise<void>}
 */
async function putSafely(cacheName, request, response) {
  try {
    const cache = await caches.open(cacheName);
    await cache.put(request, response);
  } catch (error) {
    // Caching is an optimization; the page already has its response
  }
}

/**
 * Drops a cache's oldest entries beyond `maxEntries`. A put replaces an entry
 * at the end of the cache's list, so the first keys are the oldest writes.
 * @param {string} cacheName
 * @param {number} maxEntries
 * @returns {Promise<void>}
 */
async function trimCache(cacheName, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    const excess = keys.length - maxEntries;

    if (excess > 0) {
      await Promise.all(keys.slice(0, excess).map(request => cache.delete(request)));
    }
  } catch (error) {
    // Trimming is housekeeping; the next write tries again
  }
}

/**
 * Schedules background work on the event when possible, so the worker is not
 * terminated mid-write, while never blocking the response.
 * @param {FetchEvent | undefined} event
 * @param {Promise<unknown>} work
 */
function runInBackground(event, work) {
  const settled = Promise.resolve(work).catch(() => undefined);

  if (event && typeof event.waitUntil === 'function') {
    event.waitUntil(settled);
  }
}

/**
 * Serves from cache immediately and refreshes the entry in the background.
 * @param {Request} request
 * @param {string} cacheName
 * @returns {Promise<Response>}
 */
async function staleWhileRevalidate(request, cacheName, event) {
  const cache = await caches.open(cacheName);
  // The shell precache holds the first copy of /top-podcasts.json, so an
  // offline start before any network fetch still finds the chart
  const cached = (await cache.match(request)) || (await caches.match(request));

  const network = fetch(request)
    .then(response => {
      if (response && response.ok) {
        runInBackground(event, putSafely(cacheName, request, response.clone()));
      }
      return response;
    })
    .catch(() => undefined);

  if (cached) {
    runInBackground(event, network);
    return cached;
  }

  const response = await network;

  if (response) {
    return response;
  }

  return Response.error();
}

/**
 * Prefers the network so data stays fresh, but falls back to the last good
 * response so a flaky connection still renders something.
 * @param {Request} request
 * @param {string} cacheName
 * @returns {Promise<Response>}
 */
async function networkFirst(request, cacheName, event) {
  try {
    const response = await fetch(request);

    if (response && response.ok) {
      runInBackground(
        event,
        putSafely(cacheName, request, response.clone()).then(() =>
          trimCache(cacheName, DATA_CACHE_MAX_ENTRIES)
        )
      );
    }

    return response;
  } catch (error) {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(request);

    if (cached) {
      return cached;
    }

    throw error;
  }
}

/**
 * Trailing slashes do not make a different document. Kept in step with
 * resolvePage in src/ui/routes.ts.
 * @param {string} pathname
 * @returns {string}
 */
function normalizePath(pathname) {
  const trimmed = pathname.replace(/\/+$/, '');
  return trimmed || '/';
}

/**
 * The home document is the only offline shell. Caching /privacy or a 404
 * under /index.html would replace that shell with a different page.
 * @param {string} pathname
 * @returns {boolean}
 */
function isAppShellPath(pathname) {
  const path = normalizePath(pathname);
  return path === '/' || path === '/index.html';
}

/**
 * Documents the server actually has. Anything else is a 404, including when
 * the network is down and the cached body is the home shell.
 * @param {string} pathname
 * @returns {boolean}
 */
function isKnownPath(pathname) {
  return isAppShellPath(pathname) || normalizePath(pathname) === '/privacy';
}

/**
 * Network first. The response is returned as the server sent it, including a
 * 404. Only a successful load of the home document updates the offline shell.
 * @param {Request} request
 * @param {FetchEvent} [event]
 * @returns {Promise<Response>}
 */
async function handleNavigation(request, event) {
  const path = new URL(request.url).pathname;

  try {
    const response = await fetch(request);

    if (response && response.ok && isAppShellPath(path)) {
      runInBackground(event, putSafely(SHELL_CACHE, '/index.html', response.clone()));
    }

    return response;
  } catch (error) {
    const cache = await caches.open(SHELL_CACHE);
    const cached = (await cache.match('/index.html')) || (await cache.match('/'));

    if (!cached) {
      throw error;
    }

    if (isKnownPath(path)) {
      return cached;
    }

    const body = cached.clone();
    const headers = new Headers(body.headers);
    // `body.body` is already decoded, so forwarding the cached encoding or
    // compressed length corrupts the synthesized offline 404 response.
    headers.delete('content-encoding');
    headers.delete('content-length');
    return new Response(body.body, {
      status: 404,
      statusText: 'Not Found',
      headers,
    });
  }
}

self.addEventListener('fetch', event => {
  const { request } = event;

  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);

  // Crawler and ad-exchange files are real responses, not app routes. Leaving
  // them unhandled also keeps a visit from being stored as the offline shell.
  if (
    url.pathname === '/robots.txt' ||
    url.pathname === '/ads.txt' ||
    url.pathname === '/sitemap.xml' ||
    url.pathname === '/podr-sitemap.xml'
  ) {
    return;
  }

  // Range requests and audio streams are left to the browser
  if (request.headers.has('range') || AUDIO_PATTERN.test(url.pathname)) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request, event));
    return;
  }

  // Match same-origin app assets before DATA_HOSTS so self-hosted setups that
  // proxy the API on the app's own hostname still serve precached bundles,
  // /top-podcasts.json, and /site.webmanifest from their asset/shell caches
  // instead of routing them through networkFirst into DATA_CACHE.
  if (url.origin === self.location.origin) {
    if (url.pathname === '/top-podcasts.json') {
      event.respondWith(staleWhileRevalidate(request, DATA_CACHE, event));
      return;
    }

    if (url.pathname === '/site.webmanifest') {
      event.respondWith(staleWhileRevalidate(request, SHELL_CACHE, event));
      return;
    }

    if (ASSET_PATTERN.test(url.pathname)) {
      event.respondWith(staleWhileRevalidate(request, ASSET_CACHE, event));
      return;
    }
  }

  if (DATA_HOSTS.includes(url.hostname)) {
    event.respondWith(networkFirst(request, DATA_CACHE, event));
    return;
  }

  // Cross-origin artwork is not intercepted. A fetch() made here is checked
  // against this worker's connect-src, which lists the APIs and not the
  // arbitrary CDNs podcast art lives on, so every image failed once the worker
  // took control - that is, from the second visit on. The page's own request is
  // governed by img-src instead, and the artwork hosts send long max-age
  // headers, so the HTTP cache keeps it for offline use.
});

self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
