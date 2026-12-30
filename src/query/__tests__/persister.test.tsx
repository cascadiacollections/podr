/**
 * The query cache on disk: what is trimmed before it is written, what a
 * full or corrupt localStorage does to a save or a restore, and the
 * build-time chart that seeds the first paint.
 */
import {
  persistQueryClientRestore,
  persistQueryClientSave,
  removeOldestQuery,
} from '@tanstack/preact-query-persist-client';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { PersistedClient, Persister } from '@tanstack/query-persist-client-core';
import { renderHook, waitFor } from '@testing-library/preact';
import { ComponentChildren } from 'preact';

import { IFeedItem } from '../../ui/Result';
import { isQuotaError } from '../../utils/storage';
import {
  createPodrQueryPersister,
  MAX_SAVE_ATTEMPTS,
  parsePersistedClient,
  serializePersistedClient,
  shrinkPersistedClient,
  trimPersistedQueryData,
} from '../persister';
import {
  createPodrQueryClient,
  QUERY_CACHE_BUSTER,
  QUERY_CACHE_KEY,
  QUERY_GC_TIME,
} from '../queryClient';
import { QueryTestProvider } from '../queryWrapper';
import { useTopPodcastsQuery } from '../useTopPodcastsQuery';

const episode = (i: number, description = `Episode ${i}`): IFeedItem => ({
  guid: String(i),
  title: `Episode ${i}`,
  description,
  pubDate: '2026-12-01T00:00:00Z',
  enclosure: { link: `https://example.com/${i}.mp3` } as IFeedItem['enclosure'],
});

const feedData = (episodes: readonly IFeedItem[]) => ({
  episodes,
  feedUrl: 'https://example.com/rss',
  requestedUrl: 'https://example.com/rss',
  details: { title: 'Show' },
});

describe('trimPersistedQueryData', () => {
  test('leaves anything that is not a feed alone', () => {
    const chart = [{ title: { label: 'Show' } }];
    expect(trimPersistedQueryData(chart)).toBe(chart);
    expect(trimPersistedQueryData(null)).toBeNull();
    expect(trimPersistedQueryData('text')).toBe('text');
    // A feed needs both an episode list and an address.
    const noUrl = { episodes: [] };
    expect(trimPersistedQueryData(noUrl)).toBe(noUrl);
  });

  test('writes a small feed as it is', () => {
    const data = feedData(Array.from({ length: 60 }, (_, i) => episode(i, 'x'.repeat(280))));
    expect(trimPersistedQueryData(data)).toBe(data);
  });

  test('trims a long feed to 60 episodes and keeps its other fields', () => {
    const data = feedData(Array.from({ length: 61 }, (_, i) => episode(i)));
    const trimmed = trimPersistedQueryData(data) as ReturnType<typeof feedData>;

    expect(trimmed.episodes).toHaveLength(60);
    expect(trimmed.details).toBe(data.details);
    expect(trimmed.feedUrl).toBe(data.feedUrl);
    // The in-memory copy keeps every episode.
    expect(data.episodes).toHaveLength(61);
  });

  test('shortens a long description without splitting a surrogate pair', () => {
    const long = `${'a'.repeat(279)}😀${'b'.repeat(10)}`;
    const data = feedData([episode(1, long)]);
    const [first] = (trimPersistedQueryData(data) as ReturnType<typeof feedData>).episodes;

    expect(first.description.endsWith('…')).toBe(true);
    expect(first.description.length).toBeLessThanOrEqual(281);
    expect(first.description).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
  });
});

describe('the persisted query cache', () => {
  // The localStorage stand-in in config/jest.setup.js is built of jest.fn,
  // so jest.spyOn would hand back that same mock and mockRestore would strip
  // its implementation for every later test. Swap the method and put the
  // original back instead.
  const restores: Array<() => void> = [];
  const replaceStorageMethod = (
    name: 'getItem' | 'setItem',
    impl: (...args: string[]) => unknown
  ) => {
    const original = Object.getOwnPropertyDescriptor(localStorage, name) as PropertyDescriptor;
    Object.defineProperty(localStorage, name, { ...original, value: impl });
    restores.push(() => Object.defineProperty(localStorage, name, original));
  };

  afterEach(() => {
    restores.splice(0).forEach((restore: () => void) => restore());
    localStorage.clear();
  });

  test('a full disk drops the oldest query and keeps the newest', async () => {
    const client = createPodrQueryClient({ retry: false });
    client.setQueryData(['feed', 'old'], 'x'.repeat(2000), { updatedAt: 1 });
    client.setQueryData(['feed', 'new'], 'Newest show', { updatedAt: 2 });

    const written = new Map<string, string>();
    replaceStorageMethod('setItem', (key: string, value: string) => {
      if (value.length > 1500) {
        throw new DOMException('quota', 'QuotaExceededError');
      }
      written.set(key, value);
    });

    await persistQueryClientSave({
      queryClient: client,
      persister: createPodrQueryPersister(),
      buster: QUERY_CACHE_BUSTER,
    });

    const saved = written.get(QUERY_CACHE_KEY) ?? '';
    expect(saved).toContain('Newest show');
    expect(saved).not.toContain('xxxx');
  });

  test('a corrupt cache restores nothing and is cleared', async () => {
    localStorage.setItem(QUERY_CACHE_KEY, '{"clientState":');
    const client = createPodrQueryClient({ retry: false });
    const quiet = [
      jest.spyOn(console, 'error').mockImplementation(() => undefined),
      jest.spyOn(console, 'warn').mockImplementation(() => undefined),
    ];
    restores.push(() => quiet.forEach((spy: jest.SpyInstance) => spy.mockRestore()));

    await expect(
      persistQueryClientRestore({
        queryClient: client,
        persister: createPodrQueryPersister(),
        maxAge: QUERY_GC_TIME,
        buster: QUERY_CACHE_BUSTER,
      })
    ).rejects.toThrow(SyntaxError);

    expect(client.getQueryCache().getAll()).toHaveLength(0);
    expect(localStorage.getItem(QUERY_CACHE_KEY)).toBeNull();
  });

  test('a cache from an older build is discarded', async () => {
    const saved = createPodrQueryClient({ retry: false });
    saved.setQueryData(['top-podcasts'], ['old shape']);
    await persistQueryClientSave({
      queryClient: saved,
      persister: createPodrQueryPersister(),
      buster: 'older',
    });

    const restored = createPodrQueryClient({ retry: false });
    await persistQueryClientRestore({
      queryClient: restored,
      persister: createPodrQueryPersister(),
      maxAge: QUERY_GC_TIME,
      buster: QUERY_CACHE_BUSTER,
    });

    expect(restored.getQueryData(['top-podcasts'])).toBeUndefined();
  });

  /** Saves one feed query whose resolved podcast is `resolved`, and restores it. */
  const restoreFeedResolvedAs = async (resolved: Record<string, unknown>) => {
    const key = ['feed', 'https://example.com/rss'];
    const saved = createPodrQueryClient({ retry: false });
    saved.setQueryData(key, { ...feedData([episode(1)]), resolved });
    await persistQueryClientSave({
      queryClient: saved,
      persister: createPodrQueryPersister(),
      buster: QUERY_CACHE_BUSTER,
    });

    const restored = createPodrQueryClient({ retry: false });
    await persistQueryClientRestore({
      queryClient: restored,
      persister: createPodrQueryPersister(),
      maxAge: QUERY_GC_TIME,
      buster: QUERY_CACHE_BUSTER,
    });
    return restored.getQueryData(key) as { resolved: Record<string, unknown> } | undefined;
  };

  test('clamps future timestamps and drops non-finite timestamps when restoring', () => {
    const now = 1_700_000_000_000;
    const clientWith = (timestamp: unknown) =>
      parsePersistedClient(
        { buster: QUERY_CACHE_BUSTER, timestamp, clientState: { queries: [] } },
        now
      );

    expect(clientWith(now - 5_000).timestamp).toBe(now - 5_000);
    expect(clientWith(now + QUERY_GC_TIME * 10).timestamp).toBe(now);
    expect(clientWith(Infinity).timestamp).toBe(0);
    expect(clientWith(-Infinity).timestamp).toBe(0);
    expect(clientWith(NaN).timestamp).toBe(0);
    expect(clientWith('later').timestamp).toBe(0);
  });

  test('a restored feed keeps the podcast name and artwork it was saved with', async () => {
    const data = await restoreFeedResolvedAs({
      feedUrl: 'https://example.com/moved.rss',
      collectionName: 'Show',
      artworkUrl: '//example.com/art.jpg',
    });

    // The artwork is restored over HTTPS, as it is drawn
    expect(data?.resolved).toEqual({
      feedUrl: 'https://example.com/moved.rss',
      collectionName: 'Show',
      artworkUrl: 'https://example.com/art.jpg',
    });
  });

  test('a restored feed leaves out a name or artwork it cannot show', async () => {
    for (const [collectionName, artworkUrl] of [
      ['', 'javascript:alert(1)'],
      ['', '/relative/art.jpg'],
      ['', 'not-a-url'],
      [42, ''],
      [undefined, { href: 'https://example.com/art.jpg' }],
    ]) {
      localStorage.clear();
      const data = await restoreFeedResolvedAs({ collectionName, artworkUrl, feedUrl: 'ftp://x' });

      // Nothing to show is no field, so the open podcast keeps its own
      // name and artwork; an address that is not the web falls back too
      expect(data?.resolved).toEqual({ feedUrl: 'https://example.com/rss' });
    }
  });

  test('drops persisted feeds with hostless, malformed, control-character, or oversized web URLs and falls back for resolved.feedUrl', () => {
    const now = 1_700_000_000_000;
    for (const badUrl of [
      'http://',
      'https://',
      'https://:80/a',
      'https://[oops/feed.xml',
      'https://example.com/feed\n.rss',
      'https://example.com/feed\t.rss',
      'https://example.com/feed\r.rss',
      'https://example.com/feed\u0000.rss',
      'https://example.com/feed\u007f.rss',
      `https://example.com/${'a'.repeat(2048)}`,
    ]) {
      const restored = parsePersistedClient(
        {
          buster: QUERY_CACHE_BUSTER,
          timestamp: now,
          clientState: {
            queries: [
              {
                queryKey: ['feed', badUrl],
                state: {
                  status: 'success',
                  dataUpdatedAt: now,
                  data: { episodes: [], feedUrl: badUrl, requestedUrl: 'https://example.com/rss' },
                },
              },
              {
                queryKey: ['feed', 'https://example.com/rss'],
                state: {
                  status: 'success',
                  dataUpdatedAt: now,
                  data: {
                    episodes: [],
                    feedUrl: 'https://example.com/rss',
                    requestedUrl: badUrl,
                  },
                },
              },
              {
                queryKey: ['feed', 'https://example.com/valid'],
                state: {
                  status: 'success',
                  dataUpdatedAt: now,
                  data: {
                    episodes: [],
                    feedUrl: 'https://example.com/valid',
                    requestedUrl: 'https://example.com/valid',
                    resolved: { feedUrl: badUrl },
                  },
                },
              },
            ],
          },
        },
        now
      );

      expect(restored.clientState.queries).toHaveLength(1);
      expect(
        (restored.clientState.queries[0].state.data as { resolved: { feedUrl: string } }).resolved
          .feedUrl
      ).toBe('https://example.com/valid');
    }
  });
});

describe('a full disk', () => {
  // Swapped by descriptor, as above: the stand-in is built of jest.fn.
  let restoreSetItem: (() => void) | undefined;
  afterEach(() => {
    restoreSetItem?.();
    restoreSetItem = undefined;
    jest.restoreAllMocks();
    localStorage.clear();
  });

  /** Every write attempt; writes longer than `maxLength`, or all, throw `error`. */
  const failWrites = (maxLength: number, error: () => Error) => {
    const original = Object.getOwnPropertyDescriptor(localStorage, 'setItem') as PropertyDescriptor;
    const setItem = original.value as (key: string, value: string) => void;
    const attempts: string[] = [];
    Object.defineProperty(localStorage, 'setItem', {
      ...original,
      value: (key: string, value: string) => {
        attempts.push(value);
        if (value.length > maxLength) {
          throw error();
        }
        setItem(key, value);
      },
    });
    restoreSetItem = () => Object.defineProperty(localStorage, 'setItem', original);
    return attempts;
  };

  const quota = () => new DOMException('quota', 'QuotaExceededError');

  /** `count` feed queries of about 2 kB each, the last one the newest. */
  const manyFeeds = (count: number) => {
    const client = createPodrQueryClient({ retry: false });
    for (let i = 0; i < count; i++) {
      client.setQueryData(['feed', `https://x.test/${i}`], `feed ${i} ${'x'.repeat(2000)}`, {
        updatedAt: 1000 + i,
      });
    }
    return client;
  };

  /** Characters `JSON.stringify` produced while saving: the serialization work. */
  async function measureSave(client: ReturnType<typeof manyFeeds>, persister: Persister) {
    const stringify = JSON.stringify.bind(JSON);
    let serialized = 0;
    jest.spyOn(JSON, 'stringify').mockImplementation(((...args: Parameters<typeof stringify>) => {
      const out = stringify(...args);
      serialized += out?.length ?? 0;
      return out;
    }) as typeof JSON.stringify);
    await persistQueryClientSave({ queryClient: client, persister, buster: QUERY_CACHE_BUSTER });
    jest.restoreAllMocks();
    return serialized;
  }

  test('serializes each query once and settles in a few writes', async () => {
    // 50 feeds of about 2.4 kB each, under a disk that holds about nine of them
    const limit = 22_000;

    // One save that fits: the JSON a single serialization costs
    const once = await measureSave(manyFeeds(50), createPodrQueryPersister());
    localStorage.clear();

    const libraryAttempts = failWrites(limit, quota);
    const librarySerialized = await measureSave(
      manyFeeds(50),
      createAsyncStoragePersister({
        storage: localStorage,
        key: QUERY_CACHE_KEY,
        throttleTime: 0,
        serialize: (client: PersistedClient) => JSON.stringify(client),
        retry: removeOldestQuery,
      })
    );
    restoreSetItem?.();
    localStorage.clear();

    const podrAttempts = failWrites(limit, quota);
    const podrSerialized = await measureSave(manyFeeds(50), createPodrQueryPersister());

    // The library's own strategy drops one query and writes everything again
    // per attempt: 42 attempts and 22 times the JSON of one save.
    expect(libraryAttempts).toHaveLength(42);
    expect(librarySerialized).toBeGreaterThan(20 * once);
    // podr halves what is left, twice, then saves; each query is serialized once
    expect(podrAttempts).toHaveLength(4);
    expect(podrSerialized).toBeLessThanOrEqual(once + 100);

    const saved = localStorage.getItem(QUERY_CACHE_KEY) ?? '';
    expect(saved.length).toBeLessThanOrEqual(limit);
    // The newest feeds are the ones kept
    expect(saved).toContain('feed 49 ');
    expect(saved).not.toContain('feed 0 ');
  });

  test('a write refused for any other reason is not retried', async () => {
    const attempts = failWrites(0, () => new DOMException('denied', 'SecurityError'));
    await persistQueryClientSave({
      queryClient: manyFeeds(20),
      persister: createPodrQueryPersister(),
      buster: QUERY_CACHE_BUSTER,
    });
    expect(attempts).toHaveLength(1);
  });

  test('a disk that takes nothing is given up on, after trying an empty cache', async () => {
    localStorage.setItem(QUERY_CACHE_KEY, 'stale');
    const attempts = failWrites(0, quota);
    await persistQueryClientSave({
      queryClient: manyFeeds(300),
      persister: createPodrQueryPersister(),
      buster: QUERY_CACHE_BUSTER,
    });
    expect(attempts).toHaveLength(MAX_SAVE_ATTEMPTS);
    expect(attempts[attempts.length - 1]).toContain('"queries":[]');
  });

  test('an empty cache that still does not fit stops the retries', () => {
    const empty: PersistedClient = {
      buster: '',
      timestamp: 0,
      clientState: { mutations: [], queries: [] },
    };
    expect(
      shrinkPersistedClient({ persistedClient: empty, error: quota(), errorCount: 1 })
    ).toBeUndefined();
  });

  test('a query that cannot be written is left out, and the rest are saved', async () => {
    const client = createPodrQueryClient({ retry: false });
    client.setQueryData(['feed', 'https://x.test/big'], { count: BigInt(1) });
    client.setQueryData(['top-podcasts'], 'Saved chart');
    const attempts = failWrites(Infinity, quota);

    await persistQueryClientSave({
      queryClient: client,
      persister: createPodrQueryPersister(),
      buster: QUERY_CACHE_BUSTER,
    });

    expect(attempts).toHaveLength(1);
    const saved = JSON.parse(localStorage.getItem(QUERY_CACHE_KEY) ?? '{}') as PersistedClient;
    expect(saved.clientState.queries.map(query => query.queryKey)).toEqual([['top-podcasts']]);
  });

  test('a full disk with a query that cannot be written drops the oldest of the rest', async () => {
    const client = createPodrQueryClient({ retry: false });
    // The oldest query, which costs nothing to drop: it is never written
    client.setQueryData(['feed', 'https://x.test/big'], { count: BigInt(1) }, { updatedAt: 1 });
    client.setQueryData(['feed', 'https://x.test/old'], `old ${'x'.repeat(2000)}`, {
      updatedAt: 2,
    });
    client.setQueryData(['feed', 'https://x.test/new'], 'Newest show', { updatedAt: 3 });
    const attempts = failWrites(1500, quota);

    await persistQueryClientSave({
      queryClient: client,
      persister: createPodrQueryPersister(),
      buster: QUERY_CACHE_BUSTER,
    });

    // The first attempt fails; dropping the unwritable query frees nothing,
    // so the old feed goes too and the second attempt fits.
    expect(attempts).toHaveLength(2);
    const saved = JSON.parse(localStorage.getItem(QUERY_CACHE_KEY) ?? '{}') as PersistedClient;
    expect(saved.clientState.queries.map(query => query.queryKey)).toEqual([
      ['feed', 'https://x.test/new'],
    ]);
  });

  test('a query that serializes to nothing is left out rather than written as a hole', () => {
    // JSON.stringify returns undefined, not a string, for a value whose toJSON
    // returns undefined. Joined into the list, it would leave "[,…]", which
    // no reload could parse.
    const nothing = { toJSON: () => undefined };
    const client = {
      buster: '',
      timestamp: 1,
      clientState: {
        mutations: [],
        queries: [
          nothing,
          { queryKey: ['top-podcasts'], queryHash: 'h', state: { data: [], dataUpdatedAt: 1 } },
        ],
      },
    } as unknown as PersistedClient;

    const json = serializePersistedClient(client);

    expect(JSON.parse(json)).toEqual({
      buster: '',
      timestamp: 1,
      clientState: {
        mutations: [],
        queries: [
          { queryKey: ['top-podcasts'], queryHash: 'h', state: { data: [], dataUpdatedAt: 1 } },
        ],
      },
    });
  });

  test('writes the same JSON as JSON.stringify for a client it can write', () => {
    const client: PersistedClient = {
      buster: 'b"\\',
      timestamp: 12,
      clientState: {
        mutations: [],
        queries: [
          {
            queryKey: ['search', 'a "quoted" term', 50],
            queryHash: 'h',
            state: { data: { term: '\u2028', feeds: [] }, dataUpdatedAt: 3 },
          },
          {
            queryKey: ['feed', 'https://x.test/a'],
            queryHash: 'h2',
            state: { data: undefined, dataUpdatedAt: 4, error: null },
          },
        ] as unknown as PersistedClient['clientState']['queries'],
      },
    };
    expect(serializePersistedClient(client)).toBe(JSON.stringify(client));
  });

  test('recognizes a full disk as each engine reports it', () => {
    expect(isQuotaError(new DOMException('', 'QuotaExceededError'))).toBe(true);
    expect(isQuotaError({ name: 'NS_ERROR_DOM_QUOTA_REACHED' })).toBe(true);
    expect(isQuotaError({ name: 'Error', code: 22 })).toBe(true);
    expect(isQuotaError({ name: 'Error', code: 1014 })).toBe(true);
    expect(isQuotaError(new TypeError('Do not know how to serialize a BigInt'))).toBe(false);
    expect(isQuotaError(new DOMException('', 'SecurityError'))).toBe(false);
    expect(isQuotaError('QuotaExceededError')).toBe(false);
    expect(isQuotaError(null)).toBe(false);
  });
});

describe('the build-time chart', () => {
  const wrapper = ({ children }: { readonly children?: ComponentChildren }) => (
    <QueryTestProvider>{children}</QueryTestProvider>
  );
  const ENTRY = {
    title: { label: 'Alpha - Artist' },
    id: { label: 'https://podcasts.apple.com/us/podcast/alpha/id1', attributes: { 'im:id': '1' } },
    'im:image': [],
  };

  afterEach(() => {
    delete (window as { PODR_TOP_PODCASTS?: unknown }).PODR_TOP_PODCASTS;
  });

  test('is shown at once, without entries that cannot be rendered', () => {
    (window as { PODR_TOP_PODCASTS?: unknown }).PODR_TOP_PODCASTS = {
      feed: { entry: [ENTRY, { title: { label: 'no id' } }] },
    };
    // A slow link keeps the inlined chart instead of refreshing it.
    const { result } = renderHook(() => useTopPodcastsQuery(true), { wrapper });

    expect(result.current.data).toEqual([ENTRY]);
  });

  test('with nothing usable in it, the chart is fetched', async () => {
    (window as { PODR_TOP_PODCASTS?: unknown }).PODR_TOP_PODCASTS = { feed: { entry: [{}] } };
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ feed: { entry: [ENTRY] } }),
      })
    ) as unknown as typeof fetch;

    const { result } = renderHook(() => useTopPodcastsQuery(true), { wrapper });

    expect(result.current.data).toBeUndefined();
    await waitFor(() => expect(result.current.data).toEqual([ENTRY]));
  });
});
