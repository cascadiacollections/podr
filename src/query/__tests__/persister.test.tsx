/**
 * The query cache on disk: what is trimmed before it is written, what a
 * full or corrupt localStorage does to a save or a restore, and the
 * build-time chart that seeds the first paint.
 */
import {
  persistQueryClientRestore,
  persistQueryClientSave,
} from '@tanstack/preact-query-persist-client';
import { renderHook, waitFor } from '@testing-library/preact';
import { ComponentChildren } from 'preact';

import { IFeedItem } from '../../ui/Result';
import { createPodrQueryPersister, trimPersistedQueryData } from '../persister';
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
