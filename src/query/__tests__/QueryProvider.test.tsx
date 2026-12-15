/**
 * The query provider with persistence switched on, as the app ships it. The
 * provider skips persistence under test, so these tests run it as production
 * and drive it through the whole app: what a reload restores from
 * localStorage, what a corrupt, old or hostile cache does, and what a cache
 * too big to write keeps.
 */
import { dehydrate, hashKey, QueryClient } from '@tanstack/preact-query';
import { render, screen, waitFor } from '@testing-library/preact';

import { App } from '../../ui/AppFunctional';
import { parsePersistedClient } from '../persister';
import { QUERY_CACHE_BUSTER, QUERY_CACHE_KEY, QUERY_GC_TIME } from '../queryClient';

const FEED_URL = 'https://example.com/show.rss';

const chartEntry = (name: string, extra: Record<string, unknown> = {}) => ({
  title: { label: `${name} - Artist` },
  'im:name': { label: name },
  id: { label: `https://podcasts.apple.com/us/podcast/x/id${name.length}` },
  'im:image': [{ label: `https://img.example/${name}.jpg` }],
  ...extra,
});

const episode = (title: string) => ({
  guid: title,
  title,
  description: `About ${title}`,
  pubDate: '2026-12-01T00:00:00Z',
  enclosure: { link: `https://example.com/${title}.mp3`, duration: 60 },
});

const feedData = (title: string, episodes: unknown = [episode(title)]) => ({
  episodes,
  details: { title: 'Saved show', author: '', description: '', image: '' },
  feedUrl: FEED_URL,
  requestedUrl: FEED_URL,
  resolved: { feedUrl: FEED_URL },
});

interface ISavedQuery {
  readonly key: readonly unknown[];
  readonly data: unknown;
  readonly updatedAt?: number;
}

/** A cache as a reload finds it, written the way the provider writes one. */
function savedCache(queries: readonly ISavedQuery[], envelope: Record<string, unknown> = {}) {
  const client = new QueryClient();
  for (const { key, data, updatedAt } of queries) {
    client.setQueryData(key, data, { updatedAt: updatedAt ?? Date.now() });
  }
  return {
    buster: QUERY_CACHE_BUSTER,
    timestamp: Date.now(),
    clientState: dehydrate(client),
    ...envelope,
  };
}

function save(cache: unknown): void {
  localStorage.setItem(QUERY_CACHE_KEY, typeof cache === 'string' ? cache : JSON.stringify(cache));
}

/** The fresh chart and feed the network has, so a fallback to fetching shows. */
function mockNetwork(): jest.Mock {
  const fetchMock = jest.fn((url: string) => {
    const body = String(url).includes('rss_url')
      ? { status: 'ok', feed: { title: 'Fetched show' }, items: [episode('Fetched episode')] }
      : { feed: { entry: [chartEntry('Fetched')] } };
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

const chartRequests = (fetchMock: jest.Mock) =>
  fetchMock.mock.calls.filter(([url]: [string]) => !String(url).includes('rss_url')).length;
const feedRequests = (fetchMock: jest.Mock) =>
  fetchMock.mock.calls.filter(([url]: [string]) => String(url).includes('rss_url')).length;

const nodeEnv = process.env.NODE_ENV;

beforeEach(() => {
  // Persistence is on everywhere but under test
  process.env.NODE_ENV = 'production';
  localStorage.clear();
});

afterEach(() => {
  process.env.NODE_ENV = nodeEnv;
  localStorage.clear();
});

describe('restoring the persisted cache', () => {
  test('a reload shows the saved chart without asking for it again', async () => {
    save(savedCache([{ key: ['top-podcasts'], data: [chartEntry('Saved')] }]));
    const fetchMock = mockNetwork();

    render(<App />);

    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(chartRequests(fetchMock)).toBe(0);
  });

  test('a saved chart past its stale time is shown, then refreshed', async () => {
    save(
      savedCache([
        { key: ['top-podcasts'], data: [chartEntry('Saved')], updatedAt: Date.now() - 3_600_000 },
      ])
    );
    const fetchMock = mockNetwork();

    render(<App />);

    expect(await screen.findByText('Fetched')).toBeInTheDocument();
    expect(chartRequests(fetchMock)).toBeGreaterThan(0);
  });

  test('a podcast opened from a link shows its saved episodes without fetching them', async () => {
    save(
      savedCache([
        { key: ['top-podcasts'], data: [chartEntry('Saved')] },
        { key: ['feed', FEED_URL], data: feedData('Saved episode') },
      ])
    );
    window.history.replaceState(null, '', `/?feed=${encodeURIComponent(FEED_URL)}`);
    const fetchMock = mockNetwork();

    render(<App />);

    expect(await screen.findByText('Saved episode')).toBeInTheDocument();
    expect(feedRequests(fetchMock)).toBe(0);
  });

  test('what is fetched is written back for the next reload', async () => {
    mockNetwork();

    render(<App />);

    expect(await screen.findByText('Fetched')).toBeInTheDocument();
    // Saves are throttled to one a second
    await waitFor(() => expect(localStorage.getItem(QUERY_CACHE_KEY)).toContain('Fetched'), {
      timeout: 3000,
    });
  });
});

describe('a cache that cannot be restored is dropped and fetched again', () => {
  test.each([
    ['cut off mid-write', '{"clientState":'],
    ['not a cache', '"podr"'],
    ['a bare list', '[]'],
    [
      'no query list',
      JSON.stringify({ buster: QUERY_CACHE_BUSTER, timestamp: 1, clientState: {} }),
    ],
  ])('%s', async (_name: string, stored: string) => {
    save(stored);
    const fetchMock = mockNetwork();

    render(<App />);

    expect(await screen.findByText('Fetched')).toBeInTheDocument();
    expect(chartRequests(fetchMock)).toBeGreaterThan(0);
  });

  test.each([
    ['from an older build', { buster: '0' }],
    ['older than a day', { timestamp: Date.now() - QUERY_GC_TIME - 1 }],
    ['with no save time', { timestamp: undefined }],
  ])('%s', async (_name: string, envelope: Record<string, unknown>) => {
    save(savedCache([{ key: ['top-podcasts'], data: [chartEntry('Saved')] }], envelope));
    const fetchMock = mockNetwork();

    render(<App />);

    expect(await screen.findByText('Fetched')).toBeInTheDocument();
    expect(screen.queryByText('Saved')).not.toBeInTheDocument();
    expect(chartRequests(fetchMock)).toBeGreaterThan(0);
  });
});

describe('saved data the page cannot draw is fetched instead of shown', () => {
  // Each of these took the page down on every load until the cache expired
  test.each([
    ['a chart saved as an object', { feed: { entry: [chartEntry('Saved')] } }],
    ['a chart saved as text', 'Saved'],
    ['a chart with nothing drawable in it', [{ title: { label: 'Saved' } }, null, 3]],
  ])('%s', async (_name: string, data: unknown) => {
    save(savedCache([{ key: ['top-podcasts'], data }]));
    const fetchMock = mockNetwork();

    render(<App />);

    expect(await screen.findByText('Fetched')).toBeInTheDocument();
    expect(chartRequests(fetchMock)).toBeGreaterThan(0);
  });

  test('a chart keeps the entries it can draw', async () => {
    save(
      savedCache([
        {
          key: ['top-podcasts'],
          data: [chartEntry('Saved'), { title: { label: 'No address' } }],
        },
      ])
    );
    const fetchMock = mockNetwork();

    render(<App />);

    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(screen.queryByText(/No address/)).not.toBeInTheDocument();
    expect(chartRequests(fetchMock)).toBe(0);
  });

  test('a lone chart image saved as an object is still drawn', async () => {
    save(
      savedCache([
        {
          key: ['top-podcasts'],
          data: [chartEntry('Saved', { 'im:image': { label: 'https://img.example/one.jpg' } })],
        },
      ])
    );
    mockNetwork();

    const { container } = render(<App />);

    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(container.querySelector('img[src="https://img.example/one.jpg"]')).not.toBeNull();
  });

  test.each([
    ['episodes saved as text', feedData('x', 'Saved episode')],
    ['a feed with no address', { ...feedData('Saved episode'), feedUrl: undefined }],
    [
      'a feed at a script address',
      { ...feedData('Saved episode'), feedUrl: 'javascript:alert(1)' },
    ],
  ])('%s', async (_name: string, data: unknown) => {
    save(savedCache([{ key: ['feed', FEED_URL], data }]));
    window.history.replaceState(null, '', `/?feed=${encodeURIComponent(FEED_URL)}`);
    const fetchMock = mockNetwork();

    render(<App />);

    expect(await screen.findByText('Fetched episode')).toBeInTheDocument();
    expect(feedRequests(fetchMock)).toBeGreaterThan(0);
    // The saved copy cannot move the open podcast to another address
    expect(new URL(window.location.href).searchParams.get('feed')).toBe(FEED_URL);
  });

  test('a saved episode that is not an episode is left out of the list', async () => {
    save(
      savedCache([
        { key: ['feed', FEED_URL], data: feedData('x', [null, 7, episode('Saved episode')]) },
      ])
    );
    window.history.replaceState(null, '', `/?feed=${encodeURIComponent(FEED_URL)}`);
    const fetchMock = mockNetwork();

    render(<App />);

    expect(await screen.findByText('Saved episode')).toBeInTheDocument();
    expect(feedRequests(fetchMock)).toBe(0);
  });
});

describe('a cache too big for the disk', () => {
  // The stand-in localStorage in config/jest.setup.js is built of jest.fn, so
  // the method is swapped by descriptor and put back (see persister.test.tsx).
  let restore: (() => void) | undefined;
  afterEach(() => {
    restore?.();
    restore = undefined;
  });

  const limitWrites = (maxLength: number) => {
    const original = Object.getOwnPropertyDescriptor(localStorage, 'setItem') as PropertyDescriptor;
    const setItem = original.value as (key: string, value: string) => void;
    Object.defineProperty(localStorage, 'setItem', {
      ...original,
      value: (key: string, value: string) => {
        if (value.length > maxLength) {
          throw new DOMException('quota', 'QuotaExceededError');
        }
        setItem(key, value);
      },
    });
    restore = () => Object.defineProperty(localStorage, 'setItem', original);
  };

  test('drops the oldest queries and keeps the chart it just fetched', async () => {
    const bigFeed = feedData(
      'Old',
      Array.from({ length: 60 }, (_, i) => ({
        ...episode(`Old ${i}`),
        description: 'x'.repeat(280),
      }))
    );
    save(
      savedCache([
        { key: ['feed', FEED_URL], data: bigFeed, updatedAt: Date.now() - 60_000 },
        { key: ['top-podcasts'], data: [chartEntry('Saved')], updatedAt: Date.now() - 3_600_000 },
      ])
    );
    limitWrites(4000);
    mockNetwork();

    render(<App />);

    expect(await screen.findByText('Fetched')).toBeInTheDocument();
    await waitFor(() => expect(localStorage.getItem(QUERY_CACHE_KEY)).toContain('Fetched'), {
      timeout: 3000,
    });
    expect(localStorage.getItem(QUERY_CACHE_KEY)).not.toContain('Old 0');
  });

  test('restores a cache of many large feeds', async () => {
    const feeds = Array.from({ length: 150 }, (_, n) => ({
      key: ['feed', `https://example.com/${n}.rss`],
      data: {
        ...feedData('x'),
        feedUrl: `https://example.com/${n}.rss`,
        requestedUrl: `https://example.com/${n}.rss`,
        episodes: Array.from({ length: 60 }, (_, i) => ({
          ...episode(`Show ${n} episode ${i}`),
          description: 'x'.repeat(280),
        })),
      },
    }));
    const cache = savedCache([{ key: ['top-podcasts'], data: [chartEntry('Saved')] }, ...feeds]);
    save(cache);
    expect(JSON.stringify(cache).length).toBeGreaterThan(3_000_000);
    const fetchMock = mockNetwork();

    render(<App />);

    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(chartRequests(fetchMock)).toBe(0);
  });
});

/* -------------------------------------------------------------------------- */
/* Seeded property tests: the persisted cache is untrusted input.             */
/* -------------------------------------------------------------------------- */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ODD_VALUES: readonly unknown[] = [
  null,
  true,
  0,
  -1,
  1e308,
  '',
  'javascript:alert(1)',
  'https://x.test/a',
  '😀'.repeat(50),
  [],
  {},
  [null],
  { label: 5 },
  { label: 'https://x.test/i.jpg' },
  'success',
  ['feed', 'https://x.test/a'],
];

/** Replaces one value somewhere in `root` with an odd one, or deletes it. */
function mutate(root: unknown, rand: () => number): unknown {
  const copy: unknown = JSON.parse(JSON.stringify(root));
  const holders: Array<Record<string, unknown> | unknown[]> = [];
  const walk = (node: unknown) => {
    if (typeof node === 'object' && node !== null) {
      holders.push(node as Record<string, unknown>);
      Object.values(node).forEach(walk);
    }
  };
  walk(copy);
  const holder = holders[Math.floor(rand() * holders.length)];
  const keys = Object.keys(holder);
  if (keys.length === 0) {
    return copy;
  }
  const key = keys[Math.floor(rand() * keys.length)];
  if (rand() < 0.2) {
    delete (holder as Record<string, unknown>)[key];
  } else {
    (holder as Record<string, unknown>)[key] = ODD_VALUES[Math.floor(rand() * ODD_VALUES.length)];
  }
  return copy;
}

const baseCache = () =>
  savedCache([
    { key: ['top-podcasts'], data: [chartEntry('Saved'), chartEntry('Second')] },
    { key: ['feed', FEED_URL], data: feedData('Saved episode') },
    {
      key: ['search', 'saved', 50],
      data: {
        term: 'saved',
        feeds: [
          {
            collectionName: 'Hit',
            feedUrl: 'https://x.test/hit.rss',
            artworkUrl100: '',
            artworkUrl600: '',
          },
        ],
      },
    },
  ]);

describe('parsePersistedClient (seeded)', () => {
  test('every restored query is one the app can read, over 5000 mutated caches', () => {
    const rand = mulberry32(2026);
    const now = Date.now();

    for (let i = 0; i < 5000; i++) {
      let cache: unknown = baseCache();
      const edits = 1 + Math.floor(rand() * 4);
      for (let e = 0; e < edits; e++) {
        cache = mutate(cache, rand);
      }

      let restored;
      try {
        restored = parsePersistedClient(cache, now);
      } catch (error) {
        // Only a value that is not a cache at all is refused outright
        expect(error).toBeInstanceOf(TypeError);
        continue;
      }

      expect(restored.clientState.mutations).toEqual([]);
      for (const query of restored.clientState.queries) {
        expect(query.queryHash).toBe(hashKey(query.queryKey));
        expect(query.state.status).toBe('success');
        expect(query.state.dataUpdatedAt).toBeLessThanOrEqual(now);
        const data = query.state.data as Record<string, unknown> | unknown[];

        switch (query.queryKey[0]) {
          case 'top-podcasts':
            for (const entry of data as Array<Record<string, { label: unknown }>>) {
              expect(typeof entry.title.label).toBe('string');
              expect(typeof entry.id.label).toBe('string');
            }
            break;
          case 'feed': {
            const feed = data as ReturnType<typeof feedData> & { episodes: unknown[] };
            expect(feed.feedUrl).toMatch(/^https?:\/\//);
            expect(feed.requestedUrl).toMatch(/^https?:\/\//);
            expect(feed.resolved.feedUrl).toMatch(/^https?:\/\//);
            for (const item of feed.episodes as Array<Record<string, unknown>>) {
              expect(typeof item.guid).toBe('string');
              expect(typeof item.title).toBe('string');
              expect(typeof item.description).toBe('string');
            }
            break;
          }
          case 'search': {
            const search = data as { term: unknown; feeds: Array<{ feedUrl: string }> };
            expect(typeof search.term).toBe('string');
            search.feeds.forEach((hit: { feedUrl: string }) =>
              expect(hit.feedUrl).toMatch(/^https?:\/\//)
            );
            break;
          }
          default:
            throw new Error(`restored an unknown query: ${JSON.stringify(query.queryKey)}`);
        }
      }
    }
  });

  test('a stored hash cannot file a query under another key', () => {
    const cache = baseCache();
    const [chart] = cache.clientState.queries;
    chart.queryHash = hashKey(['feed', FEED_URL]);

    const restored = parsePersistedClient(JSON.parse(JSON.stringify(cache)));

    expect(
      restored.clientState.queries.map((query: { queryHash: string }) => query.queryHash)
    ).toEqual([
      hashKey(['top-podcasts']),
      hashKey(['feed', FEED_URL]),
      hashKey(['search', 'saved', 50]),
    ]);
  });

  test('a save time in the future does not keep data fresh forever', () => {
    const now = Date.now();
    const cache = savedCache([
      { key: ['top-podcasts'], data: [chartEntry('Saved')], updatedAt: now + 365 * 86_400_000 },
    ]);

    const [chart] = parsePersistedClient(JSON.parse(JSON.stringify(cache)), now).clientState
      .queries;

    expect(chart.state.dataUpdatedAt).toBe(now);
  });
});

describe('the app over mutated caches (seeded)', () => {
  test('never crashes on a reload, over 60 mutated caches', async () => {
    const rand = mulberry32(7);

    for (let i = 0; i < 60; i++) {
      let cache: unknown = baseCache();
      for (let e = 0; e < 3; e++) {
        cache = mutate(cache, rand);
      }
      localStorage.clear();
      save(cache);
      window.history.replaceState(null, '', i % 2 ? `/?feed=${encodeURIComponent(FEED_URL)}` : '/');
      mockNetwork();

      const { unmount } = render(<App />);
      // Either the saved or the fetched copy is drawn; a crash throws here
      await screen.findAllByText(i % 2 ? /episode/i : /Saved|Second|Fetched/);
      unmount();
    }
  }, 60_000);
});
