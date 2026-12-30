/**
 * Runs assets/sw.js in a VM with in-memory caches and a stubbed fetch. No
 * network: every fetch is answered by the stub.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// Minimal Fetch API stand-ins (the jsdom test environment has none)
class FakeHeaders {
  constructor(init = {}) {
    if (init instanceof FakeHeaders) {
      this.map = new Map(init.map);
    } else {
      this.map = new Map(Object.entries(init).map(([k, v]) => [k.toLowerCase(), v]));
    }
  }
  has(name) {
    return this.map.has(name.toLowerCase());
  }
  get(name) {
    return this.map.get(name.toLowerCase()) ?? null;
  }
  delete(name) {
    this.map.delete(name.toLowerCase());
  }
}
class Request {
  constructor(url, init = {}) {
    this.url = new URL(url, 'https://podr.test').href;
    this.method = 'GET';
    this.mode = init.mode || 'cors';
    this.headers = new FakeHeaders(init.headers);
  }
}
class Response {
  constructor(body, init = {}) {
    this.body = body;
    this.status = init.status ?? 200;
    this.ok = this.status >= 200 && this.status < 300;
    this.type = init.type || 'default';
    this.headers = new FakeHeaders(init.headers);
  }
  clone() {
    return new Response(this.body, {
      status: this.status,
      type: this.type,
      headers: new FakeHeaders(this.headers),
    });
  }
  static error() {
    return new Response(null, { status: 0, type: 'error' });
  }
}

function keyOf(request) {
  const url = typeof request === 'string' ? request : request.url;
  return new URL(url, 'https://podr.test').href;
}

function makeCaches() {
  const stores = new Map();
  const open = async name => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name);
    return {
      add: async request => {
        const response = await globalThis.__swFetch(request);
        store.set(keyOf(request), response);
      },
      // As in a browser, a replaced entry moves to the end of keys()
      put: async (request, response) => {
        store.delete(keyOf(request));
        store.set(keyOf(request), response);
      },
      keys: async () => [...store.keys()].map(url => new Request(url)),
      delete: async request => store.delete(keyOf(request)),
      match: async request => {
        const hit = store.get(keyOf(request));
        return hit ? hit.clone() : undefined;
      },
    };
  };
  // CacheStorage.match searches every cache, in creation order
  const match = async request => {
    for (const store of stores.values()) {
      const hit = store.get(keyOf(request));
      if (hit) return hit.clone();
    }
    return undefined;
  };
  return {
    stores,
    api: { open, match, keys: async () => [...stores.keys()], delete: async n => stores.delete(n) },
  };
}

function loadWorker({ apiHost = 'api.podr.test', precache = [] } = {}) {
  const listeners = {};
  const { stores, api } = makeCaches();
  let online = true;
  globalThis.__swFetch = async request => {
    if (!online) throw new TypeError('Failed to fetch');
    const url = keyOf(request);
    return new Response(JSON.stringify({ url }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  const self = {
    addEventListener: (type, fn) => {
      listeners[type] = fn;
    },
    skipWaiting: async () => undefined,
    clients: { claim: async () => undefined },
    location: { origin: 'https://podr.test' },
    __PODR_API_HOST__: apiHost,
    __PODR_PRECACHE__: precache,
  };
  const context = vm.createContext({
    self,
    caches: api,
    URL,
    Headers: FakeHeaders,
    Request,
    Response,
    Promise,
    console,
    fetch: r => globalThis.__swFetch(r),
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../assets/sw.js'), 'utf8'), context);

  async function dispatch(type, extra) {
    const pending = [];
    let responded;
    const event = {
      ...extra,
      waitUntil: p => pending.push(p),
      respondWith: p => {
        responded = p;
      },
    };
    listeners[type](event);
    const response = await Promise.resolve(responded);
    await Promise.all(pending);
    return response;
  }

  return {
    dispatch,
    stores,
    setOnline: v => {
      online = v;
    },
  };
}

function get(url, mode = 'cors') {
  return new Request(url, { mode });
}

describe('service worker offline behavior', () => {
  it('serves the precached /top-podcasts.json on a cold offline start', async () => {
    const sw = loadWorker();
    await sw.dispatch('install', {});
    await sw.dispatch('activate', {});

    // The shell precache holds the chart...
    const shell = [...sw.stores.entries()].find(([name]) => name.startsWith('podr-shell-'))[1];
    expect(shell.has('https://podr.test/top-podcasts.json')).toBe(true);

    // ...and the fetch handler, which keeps fresh copies in the data cache,
    // must still find it there when offline
    sw.setOnline(false);
    const response = await sw.dispatch('fetch', {
      request: get('https://podr.test/top-podcasts.json'),
    });

    expect(response.type).not.toBe('error');
    expect(response.ok).toBe(true);
  });

  it('keeps serving the chart offline after an online refresh', async () => {
    const sw = loadWorker();
    await sw.dispatch('install', {});
    await sw.dispatch('activate', {});

    await sw.dispatch('fetch', { request: get('https://podr.test/top-podcasts.json') });
    const data = [...sw.stores.entries()].find(([name]) => name.startsWith('podr-data-'))[1];
    expect(data.has('https://podr.test/top-podcasts.json')).toBe(true);

    sw.setOnline(false);
    const response = await sw.dispatch('fetch', {
      request: get('https://podr.test/top-podcasts.json'),
    });
    expect(response.ok).toBe(true);
  });
});

describe('service worker data cache', () => {
  it('keeps at most 100 podcast responses, dropping the longest unrefreshed', async () => {
    const sw = loadWorker();
    await sw.dispatch('install', {});
    await sw.dispatch('activate', {});

    const feed = 'https://api.podr.test/feed?rss_url=https%3A%2F%2Fshow.example%2Frss&count=300';
    await sw.dispatch('fetch', { request: get(feed) });

    // A long session of searches: each term is a URL of its own
    for (let i = 0; i < 150; i++) {
      await sw.dispatch('fetch', { request: get(`https://api.podr.test/?q=term${i}&limit=10`) });

      // The open podcast is refreshed now and then
      if (i % 50 === 49) {
        await sw.dispatch('fetch', { request: get(feed) });
      }
    }

    const data = [...sw.stores.entries()].find(([name]) => name.startsWith('podr-data-'))[1];
    expect(data.size).toBe(100);
    expect(data.has(feed)).toBe(true);
    expect(data.has('https://api.podr.test/?q=term149&limit=10')).toBe(true);
    expect(data.has('https://api.podr.test/?q=term0&limit=10')).toBe(false);

    // The feed is still there for an offline read
    sw.setOnline(false);
    const offline = await sw.dispatch('fetch', { request: get(feed) });
    expect(offline.ok).toBe(true);
  });

  it('serves precached assets offline and keeps them out of data cache when API shares the app host', async () => {
    const sw = loadWorker({
      apiHost: 'podr.test',
      precache: ['/main.abc123.js', '/main.abc123.css'],
    });
    await sw.dispatch('install', {});
    await sw.dispatch('activate', {});

    // Cold offline start: precached bundle, chart, and manifest must resolve
    // from their precaches rather than missing in the empty data cache.
    sw.setOnline(false);
    const bundle = await sw.dispatch('fetch', { request: get('https://podr.test/main.abc123.js') });
    const chart = await sw.dispatch('fetch', {
      request: get('https://podr.test/top-podcasts.json'),
    });
    const manifest = await sw.dispatch('fetch', {
      request: get('https://podr.test/site.webmanifest'),
    });

    expect(bundle.ok).toBe(true);
    expect(chart.ok).toBe(true);
    expect(manifest.ok).toBe(true);

    // Online: static assets stay out of the data cache while same-origin API
    // requests still use networkFirst and populate it for offline reads.
    sw.setOnline(true);
    await sw.dispatch('fetch', { request: get('https://podr.test/main.abc123.js') });
    const apiFeed = 'https://podr.test/api/feed?rss_url=https%3A%2F%2Fshow.example%2Frss';
    await sw.dispatch('fetch', { request: get(apiFeed) });

    const data = [...sw.stores.entries()].find(([name]) => name.startsWith('podr-data-'))[1];
    expect(data.has('https://podr.test/main.abc123.js')).toBe(false);
    expect(data.has(apiFeed)).toBe(true);

    sw.setOnline(false);
    const offlineApi = await sw.dispatch('fetch', { request: get(apiFeed) });
    expect(offlineApi.ok).toBe(true);
  });

  it('leaves .webm video enclosures to the browser instead of caching them in DATA_CACHE', async () => {
    const sw = loadWorker({ apiHost: 'podr.test' });
    await sw.dispatch('install', {});
    await sw.dispatch('activate', {});

    const webmUrl = 'https://podr.test/episodes/video-1.webm';
    const response = await sw.dispatch('fetch', { request: get(webmUrl) });

    // Unhandled fetch requests resolve to undefined (browser handles them directly)
    expect(response).toBeUndefined();
    const data = [...sw.stores.entries()].find(([name]) => name.startsWith('podr-data-'))?.[1];
    expect(data?.has(webmUrl) ?? false).toBe(false);
  });

  it('strips content-encoding and content-length from offline 404 responses built from the cached shell', async () => {
    const sw = loadWorker();
    const origFetch = globalThis.__swFetch;
    globalThis.__swFetch = async request => {
      if (keyOf(request) === 'https://podr.test/index.html') {
        return new Response('<html><body>Podr</body></html>', {
          status: 200,
          headers: {
            'content-type': 'text/html; charset=utf-8',
            'content-encoding': 'gzip',
            'content-length': '12',
          },
        });
      }
      return origFetch(request);
    };

    await sw.dispatch('install', {});
    await sw.dispatch('activate', {});

    globalThis.__swFetch = async () => {
      throw new TypeError('Failed to fetch');
    };

    const response = await sw.dispatch('fetch', {
      request: get('https://podr.test/missing-page', 'navigate'),
    });

    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(response.headers.has('content-encoding')).toBe(false);
    expect(response.headers.has('content-length')).toBe(false);
    expect(response.body).toBe('<html><body>Podr</body></html>');
  });
});
