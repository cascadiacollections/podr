/**
 * What the query client reports and retries, how the chart query treats a
 * chart baked into the page, and how the feed query follows a permanent move
 * through the history entry and the library.
 */
import { signal } from '@preact/signals';
import { act, render, renderHook, screen, waitFor } from '@testing-library/preact';
import { ComponentChildren } from 'preact';

import { FEED_MOVES_KEY, moveFeedState, resetFeedMovesForTests } from '../../ui/feedMoves';
import { trackEvent } from '../../utils/analytics';
import { IFeed, ITopPodcast } from '../../utils/AppContext';
import {
  createPodrQueryClient,
  describeQueryFailure,
  shouldRetry,
  StatusError,
} from '../queryClient';
import { QueryTestProvider } from '../queryWrapper';
import { usePodcastFeedQuery } from '../usePodcastFeedQuery';
import { useTopPodcastsQuery } from '../useTopPodcastsQuery';

jest.mock('../../utils/analytics', () => ({
  ...jest.requireActual<typeof import('../../utils/analytics')>('../../utils/analytics'),
  trackEvent: jest.fn(),
}));

const trackEventMock = trackEvent as jest.MockedFunction<typeof trackEvent>;

const jsonResponse = (data: unknown) =>
  Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(data) });

const wrapper = ({ children }: { readonly children?: ComponentChildren }) => (
  <QueryTestProvider>{children}</QueryTestProvider>
);

const mockFetch = (impl: (url: string) => unknown): void => {
  global.fetch = jest.fn(impl) as unknown as typeof fetch;
};

const fetchUrls = (): string[] =>
  (global.fetch as jest.Mock).mock.calls.map((call: unknown[]) => String(call[0]));

afterEach(() => {
  trackEventMock.mockReset();
});

describe('query failures', () => {
  test('are named by the kind of query, without search text or object dumps', () => {
    expect(describeQueryFailure(['episodes'])).toBe('episodes');
    expect(describeQueryFailure([{ kind: 'feed' }])).toBe('query');
    expect(describeQueryFailure([])).toBe('query');
    expect(describeQueryFailure(['feed', 42])).toBe('feed_fetch_42');
    expect(describeQueryFailure(['feed', true])).toBe('feed_fetch_true');
    expect(describeQueryFailure(['feed', BigInt(7)])).toBe('feed_fetch_7');
    expect(describeQueryFailure(['feed', { url: 'x' }])).toBe('feed_fetch_');
    expect(describeQueryFailure(['search', 'private words', { size: 5 }])).toBe('search_fetch_');
  });

  test('are reported once, with the status', async () => {
    const client = createPodrQueryClient({ retry: false });

    await expect(
      client.fetchQuery({
        queryKey: ['feed', 'https://example.com/a.rss'],
        queryFn: () => Promise.reject(new StatusError(503)),
      })
    ).rejects.toThrow('503');

    expect(trackEventMock).toHaveBeenCalledTimes(1);
    expect(trackEventMock).toHaveBeenCalledWith('exception', {
      description: 'feed_fetch_https://example.com/a.rss_HTTP error! Status: 503',
      fatal: false,
    });
  });

  test('are not reported when the request was cancelled', async () => {
    const client = createPodrQueryClient({ retry: false });

    await expect(
      client.fetchQuery({
        queryKey: ['search', 'x', 50],
        queryFn: () => Promise.reject(new DOMException('gone', 'AbortError')),
      })
    ).rejects.toThrow('gone');

    expect(trackEventMock).not.toHaveBeenCalled();
  });
});

describe('the query client', () => {
  const env = process.env.NODE_ENV;
  afterEach(() => {
    process.env.NODE_ENV = env;
  });

  test('retries outside tests unless told not to', () => {
    expect(createPodrQueryClient().getDefaultOptions().queries?.retry).toBe(false);
    expect(createPodrQueryClient({ retry: true }).getDefaultOptions().queries?.retry).toBe(
      shouldRetry
    );

    process.env.NODE_ENV = 'production';
    expect(createPodrQueryClient().getDefaultOptions().queries?.retry).toBe(shouldRetry);
    expect(createPodrQueryClient({ retry: false }).getDefaultOptions().queries?.retry).toBe(false);
  });

  test('tries a server error again and a missing feed once', async () => {
    jest.useFakeTimers();
    try {
      const client = createPodrQueryClient({ retry: true });
      const flaky = jest
        .fn()
        .mockRejectedValueOnce(new StatusError(502))
        .mockResolvedValueOnce('episodes');
      const pending = client.fetchQuery({ queryKey: ['feed', 'flaky'], queryFn: flaky });
      await jest.advanceTimersByTimeAsync(5000);
      await expect(pending).resolves.toBe('episodes');
      expect(flaky).toHaveBeenCalledTimes(2);

      const missing = jest.fn().mockRejectedValue(new StatusError(404));
      const failed = client.fetchQuery({ queryKey: ['feed', 'missing'], queryFn: missing });
      const settled = expect(failed).rejects.toThrow('404');
      await jest.advanceTimersByTimeAsync(5000);
      await settled;
      expect(missing).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });
});

const CHART_ENTRY = (name: string): ITopPodcast => ({
  title: { label: name },
  id: {
    label: `https://podcasts.apple.com/us/podcast/x/id${name.length}`,
    attributes: { 'im:id': String(name.length) },
  },
  'im:image': [{ label: 'https://example.com/chart.png' }],
});

describe('the chart baked into the page', () => {
  afterEach(() => {
    delete (window as { PODR_TOP_PODCASTS?: unknown }).PODR_TOP_PODCASTS;
  });

  test('is shown at once and then refreshed from the API on a fast link', async () => {
    (window as { PODR_TOP_PODCASTS?: unknown }).PODR_TOP_PODCASTS = {
      feed: { entry: [CHART_ENTRY('Baked')] },
    };
    mockFetch(() => jsonResponse({ feed: { entry: [CHART_ENTRY('Fresh')] } }));

    const { result } = renderHook(() => useTopPodcastsQuery(false), { wrapper });

    expect(result.current.data?.[0].title.label).toBe('Baked');
    await waitFor(() => expect(result.current.data?.[0].title.label).toBe('Fresh'));
    // With a chart already on screen the static copy is skipped: it is no newer
    expect(fetchUrls()).toHaveLength(1);
    expect(fetchUrls()[0]).toContain('q=toppodcasts');
  });

  test('is kept without a request on a slow link', async () => {
    (window as { PODR_TOP_PODCASTS?: unknown }).PODR_TOP_PODCASTS = {
      feed: { entry: [CHART_ENTRY('Baked')] },
    };
    mockFetch(() => jsonResponse({ feed: { entry: [CHART_ENTRY('Fresh')] } }));

    const { result } = renderHook(() => useTopPodcastsQuery(true), { wrapper });
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.data?.[0].title.label).toBe('Baked');
    expect(result.current.isStale).toBe(false);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('without one, the static file is asked for first', async () => {
    mockFetch(() => jsonResponse({ feed: { entry: [CHART_ENTRY('Static')] } }));

    const { result } = renderHook(() => useTopPodcastsQuery(false), { wrapper });

    expect(result.current.data).toBeUndefined();
    await waitFor(() => expect(result.current.data?.[0].title.label).toBe('Static'));
    expect(fetchUrls()).toEqual(['/top-podcasts.json']);
  });
});

describe('a feed that moved', () => {
  const OLD = 'https://old.example.com/feed.rss';
  const NEW = 'https://new.example.com/feed.rss';
  const SHOW: IFeed = {
    collectionName: 'Moving Show',
    feedUrl: OLD,
    artworkUrl100: 'https://example.com/a.jpg',
    artworkUrl600: 'https://example.com/a-600.jpg',
  };
  const OTHER: IFeed = { ...SHOW, collectionName: 'Other', feedUrl: 'https://x.test/other' };

  const mockMovedFeed = () =>
    mockFetch(() =>
      jsonResponse({
        status: 'ok',
        feed: { title: 'Moving Show', redirectedUrl: NEW },
        items: [{ guid: 'e1', title: 'Episode' }],
      })
    );

  function mount(favorites: readonly IFeed[]) {
    const selected = signal<IFeed | null>(SHOW);
    const favorited = signal<ReadonlySet<IFeed>>(new Set(favorites));
    const lastOpened = signal('');

    function Probe() {
      const query = usePodcastFeedQuery(selected, favorited, lastOpened);
      return <span data-testid="status">{query.status}</span>;
    }

    render(<Probe />, { wrapper: QueryTestProvider });
    return { selected, favorited, lastOpened };
  }

  afterEach(() => {
    window.history.replaceState(null, '', '/');
    localStorage.clear();
    resetFeedMovesForTests();
  });

  test('keeps one library entry when the library already holds both addresses', async () => {
    mockMovedFeed();
    const { selected, favorited, lastOpened } = mount([
      SHOW,
      OTHER,
      { ...SHOW, collectionName: 'Saved again', feedUrl: NEW },
    ]);

    await waitFor(() => expect(selected.value?.feedUrl).toBe(NEW));
    const feeds = Array.from(favorited.value);
    expect(feeds.map((feed: IFeed) => feed.feedUrl)).toEqual([NEW, OTHER.feedUrl]);
    expect(feeds[0].collectionName).toBe('Moving Show');
    expect(lastOpened.value).toBe(NEW);
  });

  test('leaves a library without the podcast as it was', async () => {
    mockMovedFeed();
    const { selected, favorited } = mount([OTHER]);
    const before = favorited.value;

    await waitFor(() => expect(selected.value?.feedUrl).toBe(NEW));
    expect(favorited.value).toBe(before);
  });

  test('rewrites only the history entry that shows this podcast', async () => {
    mockMovedFeed();
    window.history.replaceState({ podrFeed: OTHER }, '', '/?feed=other');
    const { selected } = mount([]);

    await waitFor(() => expect(selected.value?.feedUrl).toBe(NEW));
    expect(window.history.state.podrFeed.feedUrl).toBe(OTHER.feedUrl);
    expect(window.location.search).toBe('?feed=other');
  });

  test('follows the move in the history entry that shows it', async () => {
    mockMovedFeed();
    window.history.replaceState({ podrFeed: SHOW, podrPushed: true }, '', '/?feed=old');
    const { selected } = mount([]);

    await waitFor(() => expect(selected.value?.feedUrl).toBe(NEW));
    expect(window.history.state).toMatchObject({ podrFeed: { feedUrl: NEW }, podrPushed: true });
    expect(new URLSearchParams(window.location.search).get('feed')).toBe(NEW);
  });

  test('lands on the resolved destination when the redirect target already moved', async () => {
    const FINAL = 'https://final.example.com/feed.rss';
    moveFeedState(NEW, FINAL);
    mockFetch((url: string) =>
      jsonResponse({
        status: 'ok',
        feed: url.includes(encodeURIComponent(OLD))
          ? { title: 'Moving Show', redirectedUrl: NEW }
          : { title: 'Moving Show' },
        items: [{ guid: 'e1', title: 'Episode' }],
      })
    );
    window.history.replaceState({ podrFeed: SHOW, podrPushed: true }, '', '/?feed=old');
    const { selected, favorited, lastOpened } = mount([SHOW]);

    await waitFor(() => expect(selected.value?.feedUrl).not.toBe(OLD));
    expect(selected.value?.feedUrl).toBe(FINAL);
    expect(Array.from(favorited.value).map((feed: IFeed) => feed.feedUrl)).toEqual([FINAL]);
    expect(window.history.state).toMatchObject({ podrFeed: { feedUrl: FINAL }, podrPushed: true });
    expect(new URLSearchParams(window.location.search).get('feed')).toBe(FINAL);
    expect(lastOpened.value).toBe(FINAL);
    expect(JSON.parse(localStorage.getItem('podr_results_feed') ?? 'null')?.feedUrl).toBe(FINAL);
    expect(fetchUrls().some((url: string) => url.includes(encodeURIComponent(NEW)))).toBe(false);
  });

  test('lands on the resolved destination when the redirect target has a pending move', async () => {
    const FINAL = 'https://final.example.com/feed.rss';
    localStorage.setItem(FEED_MOVES_KEY, JSON.stringify([[NEW, FINAL]]));
    mockFetch((url: string) =>
      jsonResponse({
        status: 'ok',
        feed: url.includes(encodeURIComponent(OLD))
          ? { title: 'Moving Show', redirectedUrl: NEW }
          : { title: 'Moving Show' },
        items: [{ guid: 'e1', title: 'Episode' }],
      })
    );
    window.history.replaceState({ podrFeed: SHOW, podrPushed: true }, '', '/?feed=old');
    const { selected, favorited, lastOpened } = mount([SHOW]);

    await waitFor(() => expect(selected.value?.feedUrl).not.toBe(OLD));
    expect(selected.value?.feedUrl).toBe(FINAL);
    expect(Array.from(favorited.value).map((feed: IFeed) => feed.feedUrl)).toEqual([FINAL]);
    expect(window.history.state).toMatchObject({ podrFeed: { feedUrl: FINAL }, podrPushed: true });
    expect(new URLSearchParams(window.location.search).get('feed')).toBe(FINAL);
    expect(lastOpened.value).toBe(FINAL);
    expect(JSON.parse(localStorage.getItem('podr_results_feed') ?? 'null')?.feedUrl).toBe(FINAL);
    expect(fetchUrls().some((url: string) => url.includes(encodeURIComponent(NEW)))).toBe(false);
  });
});

describe('the feed query with nothing open', () => {
  test('fetches nothing, and a forced refetch fails instead of asking for no address', async () => {
    mockFetch(() => undefined);
    const selected = signal<IFeed | null>(null);
    const favorited = signal<ReadonlySet<IFeed>>(new Set());
    const lastOpened = signal('');

    const { result } = renderHook(() => usePodcastFeedQuery(selected, favorited, lastOpened), {
      wrapper,
    });

    expect(result.current.fetchStatus).toBe('idle');
    let outcome: Awaited<ReturnType<typeof result.current.refetch>> | undefined;
    await act(async () => {
      outcome = await result.current.refetch();
    });

    expect(outcome?.error?.message).toBe('No podcast selected');
    expect(global.fetch).not.toHaveBeenCalled();
    expect(lastOpened.value).toBe('');
  });
});

describe('the last-opened feed', () => {
  test('shows its saved notes as saved, then refreshes them', async () => {
    const feedUrl = 'https://example.com/saved.rss';
    localStorage.setItem(
      'podr_results',
      JSON.stringify([{ guid: 's1', title: 'Saved', description: 'a <b> tag &amp; more' }])
    );
    localStorage.setItem(
      'podr_results_feed',
      JSON.stringify({ feedUrl, title: 'Saved Show', description: '<i> is italic' })
    );
    mockFetch(() =>
      jsonResponse({
        status: 'ok',
        feed: { title: 'Saved Show', description: '&lt;i&gt; is italic' },
        items: [{ guid: 's1', title: 'Saved', description: 'a &lt;b&gt; tag &amp;amp; more' }],
      })
    );
    const selected = signal<IFeed | null>({
      collectionName: 'Saved Show',
      feedUrl,
      artworkUrl100: '',
      artworkUrl600: '',
    });

    function Probe() {
      const query = usePodcastFeedQuery(selected, signal(new Set()), signal(''));
      return (
        <p>
          <span data-testid="notes">{query.data?.episodes[0]?.description}</span>
          <span data-testid="about">{query.data?.details.description}</span>
          <span data-testid="fetching">{query.fetchStatus}</span>
        </p>
      );
    }

    render(<Probe />, { wrapper: QueryTestProvider });

    // Shown at once, exactly as saved: the saved text is not decoded again
    expect(screen.getByTestId('notes').textContent).toBe('a <b> tag &amp; more');
    expect(screen.getByTestId('about').textContent).toBe('<i> is italic');
    // The refresh decodes the feed once and reads the same
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByTestId('fetching').textContent).toBe('idle'));
    expect(screen.getByTestId('notes').textContent).toBe('a <b> tag &amp; more');
    expect(screen.getByTestId('about').textContent).toBe('<i> is italic');
    expect(JSON.parse(localStorage.getItem('podr_results') ?? '[]')[0].description).toBe(
      'a <b> tag &amp; more'
    );
  });
});
