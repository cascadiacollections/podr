/**
 * The network layer behind the queries: what reaches the UI when the chart,
 * search or feed endpoint answers with something other than the happy path.
 */
import { APP_CONFIG, ITopPodcast } from '../../utils/AppContext';
import { fetchPodcastFeed, fetchPodcastSearch, fetchTopPodcasts } from '../fetchPodcasts';
import { StatusError } from '../queryClient';

type FetchMock = jest.Mock<Promise<unknown>, [RequestInfo | URL, RequestInit?]>;

const okJson = (data: unknown) =>
  Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(data) });

const status = (code: number) =>
  Promise.resolve({ ok: false, status: code, json: () => Promise.reject(new Error('no body')) });

// Cloudflare Pages answers a missing file with the app shell: 200, HTML.
const htmlShell = () =>
  Promise.resolve({
    ok: true,
    status: 200,
    json: () => Promise.reject(new SyntaxError("Unexpected token '<'")),
  });

const abortError = () =>
  Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' });

const ENTRY: ITopPodcast = {
  title: { label: 'Alpha - Artist' },
  'im:name': { label: 'Alpha' },
  id: { label: 'https://podcasts.apple.com/us/podcast/alpha/id1', attributes: { 'im:id': '1' } },
  'im:image': [{ label: 'https://example.com/a.jpg' }],
};

let fetchMock: FetchMock;
let consoleError: jest.SpyInstance;

beforeEach(() => {
  fetchMock = jest.fn();
  global.fetch = fetchMock as unknown as typeof fetch;
  consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  consoleError.mockRestore();
});

const signal = () => new AbortController().signal;

/** The URL of the nth fetch; every call here passes a string. */
const calledUrl = (n: number): string => fetchMock.mock.calls[n][0] as string;

describe('fetchTopPodcasts', () => {
  test('reads the static chart on first load', async () => {
    fetchMock.mockReturnValueOnce(okJson({ feed: { entry: [ENTRY] } }));

    await expect(fetchTopPodcasts(signal(), false)).resolves.toEqual([ENTRY]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(calledUrl(0)).toBe('/top-podcasts.json');
  });

  test.each([
    ['a 404', () => status(404)],
    ['the HTML app shell', htmlShell],
    ['a network failure', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('falls back to the API when the static file is %s', async (_label, staticResponse) => {
    fetchMock
      .mockImplementationOnce(staticResponse)
      .mockReturnValueOnce(okJson({ feed: { entry: [ENTRY] } }));

    await expect(fetchTopPodcasts(signal(), false)).resolves.toEqual([ENTRY]);
    expect(calledUrl(1)).toBe(`${APP_CONFIG.API_BASE_URL}/?q=toppodcasts&limit=10`);
  });

  test('a cancelled first load does not fall through to the API', async () => {
    fetchMock.mockReturnValueOnce(Promise.reject(abortError()));

    await expect(fetchTopPodcasts(signal(), false)).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('a first load aborted with a custom reason does not fall through to the API', async () => {
    const controller = new AbortController();
    const timeoutError = Object.assign(new Error('timed out'), { name: 'TimeoutError' });
    fetchMock.mockImplementationOnce(() => {
      controller.abort(timeoutError);
      return Promise.reject(timeoutError);
    });

    await expect(fetchTopPodcasts(controller.signal, false)).rejects.toBe(timeoutError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(consoleError).not.toHaveBeenCalled();
  });

  test('a refresh with a cached chart goes straight to the API and reports its status', async () => {
    fetchMock.mockReturnValueOnce(status(503));

    const error = await fetchTopPodcasts(signal(), true).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StatusError);
    expect((error as StatusError).status).toBe(503);
    expect(calledUrl(0)).toContain('q=toppodcasts');
  });

  test('an empty or missing chart is an empty list', async () => {
    fetchMock.mockReturnValueOnce(okJson({ feed: {} })).mockReturnValueOnce(okJson(null));

    await expect(fetchTopPodcasts(signal(), true)).resolves.toEqual([]);
    await expect(fetchTopPodcasts(signal(), true)).resolves.toEqual([]);
  });

  // The chart is iTunes RSS JSON passed through unchanged. Each entry is
  // rendered with `id.label` and `title.label`, so one malformed entry, or a
  // single entry that the format writes as an object rather than a list,
  // took the whole browse page down.
  test('a single entry written as an object is a one-item chart', async () => {
    fetchMock.mockReturnValueOnce(okJson({ feed: { entry: ENTRY } }));

    await expect(fetchTopPodcasts(signal(), true)).resolves.toEqual([ENTRY]);
  });

  test('entries without a title or id are dropped', async () => {
    const chart = {
      feed: {
        entry: [
          null,
          'Alpha',
          { title: { label: 'No id' } },
          { id: { label: 'https://podcasts.apple.com/us/podcast/x/id2' } },
          { title: { label: 7 }, id: { label: 'https://podcasts.apple.com/us/podcast/x/id3' } },
          ENTRY,
        ],
      },
    };
    fetchMock.mockReturnValueOnce(okJson(chart));

    await expect(fetchTopPodcasts(signal(), true)).resolves.toEqual([ENTRY]);
  });

  test('a chart that is not a list is an empty list', async () => {
    fetchMock.mockReturnValueOnce(okJson({ feed: { entry: 'nope' } }));

    await expect(fetchTopPodcasts(signal(), true)).resolves.toEqual([]);
  });
});

describe('fetchPodcastSearch', () => {
  test('sends the term and limit, and keeps only hits with a web feed', async () => {
    fetchMock.mockReturnValueOnce(
      okJson({
        results: [
          {
            collectionName: 'Alpha',
            feedUrl: 'http://example.com/alpha.xml',
            artworkUrl100: '//example.com/a100.jpg',
            artworkUrl600: 'javascript:alert(1)',
            artistName: '  Someone  ',
          },
          {
            collectionName: 'Beta',
            feedUrl: 'https://example.com/beta.xml',
            artworkUrl100: '/relative/100.jpg',
            artworkUrl600: 'not-a-url',
          },
          { collectionName: 'No feed' },
          { collectionName: 'Bad scheme', feedUrl: 'ftp://example.com/x' },
          { collectionName: 'Not a string', feedUrl: 42 },
          null,
          ['array'],
        ],
      })
    );

    const feeds = await fetchPodcastSearch('a&b c', 5, signal());

    const url = new URL(calledUrl(0));
    expect(url.searchParams.get('q')).toBe('a&b c');
    expect(url.searchParams.get('limit')).toBe('5');
    expect(feeds).toEqual([
      {
        collectionName: 'Alpha',
        feedUrl: 'https://example.com/alpha.xml',
        artworkUrl100: 'https://example.com/a100.jpg',
        artworkUrl600: '',
        artistName: 'Someone',
      },
      {
        collectionName: 'Beta',
        feedUrl: 'https://example.com/beta.xml',
        artworkUrl100: '',
        artworkUrl600: '',
      },
    ]);
  });

  test('drops search hits with control-character or oversized feed URLs', async () => {
    const oversized = `https://example.com/${'a'.repeat(2048)}`;
    const expandsPastLimit = `http://example.com/${'a'.repeat(2048 - 'http://example.com/'.length)}`;
    fetchMock.mockReturnValueOnce(
      okJson({
        results: [
          { collectionName: 'Tab', feedUrl: 'https://example.com/a\t.xml' },
          { collectionName: 'Newline', feedUrl: 'https://example.com/a\n.xml' },
          { collectionName: 'CR', feedUrl: 'https://example.com/a\r.xml' },
          { collectionName: 'NUL', feedUrl: 'https://example.com/a\u0000.xml' },
          { collectionName: 'DEL', feedUrl: 'https://example.com/a\u007f.xml' },
          { collectionName: 'Oversized', feedUrl: oversized },
          { collectionName: 'Expands on HTTPS upgrade', feedUrl: expandsPastLimit },
          { collectionName: 'Valid', feedUrl: 'https://example.com/valid.xml' },
        ],
      })
    );

    await expect(fetchPodcastSearch('abc', 10, signal())).resolves.toEqual([
      {
        collectionName: 'Valid',
        feedUrl: 'https://example.com/valid.xml',
        artworkUrl100: '',
        artworkUrl600: '',
      },
    ]);
  });

  test('a blank artist is left off and a missing name is empty', async () => {
    fetchMock.mockReturnValueOnce(
      okJson({ results: [{ feedUrl: 'https://example.com/f', artistName: '   ' }] })
    );

    const [feed] = await fetchPodcastSearch('abc', 1, signal());
    expect(feed).toEqual({
      collectionName: '',
      feedUrl: 'https://example.com/f',
      artworkUrl100: '',
      artworkUrl600: '',
    });
  });

  test('a failed search is a StatusError and a missing results list is empty', async () => {
    fetchMock.mockReturnValueOnce(status(429)).mockReturnValueOnce(okJson({}));

    await expect(fetchPodcastSearch('abc', 5, signal())).rejects.toMatchObject({ status: 429 });
    await expect(fetchPodcastSearch('abc', 5, signal())).resolves.toEqual([]);
  });

  test.each([
    ['null', null],
    ['an object', { results: {} }],
    ['a number', { results: 42 }],
    ['a string', { results: 'nope' }],
    ['a boolean', { results: true }],
  ])('a search response with non-array results (%s) is an empty list', async (_label, body) => {
    fetchMock.mockReturnValueOnce(okJson(body));

    await expect(fetchPodcastSearch('abc', 5, signal())).resolves.toEqual([]);
  });
});

describe('fetchPodcastFeed', () => {
  const FEED = {
    collectionName: 'Alpha',
    feedUrl: 'https://example.com/alpha.xml',
    artworkUrl100: '',
    artworkUrl600: '',
  };

  const payload = (redirectedUrl?: string) => ({
    status: 'ok',
    feed: { title: 'Alpha', ...(redirectedUrl === undefined ? {} : { redirectedUrl }) },
    items: [{ guid: '1', title: 'One', enclosure: { link: 'https://example.com/1.mp3' } }],
  });

  test('follows a permanent move of an RSS feed', async () => {
    fetchMock.mockReturnValueOnce(okJson(payload('https://new.example.com/alpha.xml')));

    const data = await fetchPodcastFeed(FEED, signal());

    expect(calledUrl(0)).toContain(encodeURIComponent(FEED.feedUrl));
    expect(data.feedUrl).toBe('https://new.example.com/alpha.xml');
    expect(data.requestedUrl).toBe(FEED.feedUrl);
    expect(data.episodes).toHaveLength(1);
    expect(data.details.title).toBe('Alpha');
  });

  test('ignores a redirect that is not a web URL', async () => {
    fetchMock.mockReturnValueOnce(okJson(payload('javascript:alert(1)')));

    await expect(fetchPodcastFeed(FEED, signal())).resolves.toMatchObject({
      feedUrl: FEED.feedUrl,
    });
  });

  test('an Apple Podcasts page keeps its saved address even if its feed moved', async () => {
    const apple = { ...FEED, feedUrl: 'https://podcasts.apple.com/us/podcast/alpha/id123' };
    fetchMock
      .mockReturnValueOnce(okJson({ podcast: { feedUrl: 'https://example.com/alpha.xml' } }))
      .mockReturnValueOnce(okJson(payload('https://new.example.com/alpha.xml')));

    const data = await fetchPodcastFeed(apple, signal());

    expect(calledUrl(0)).toContain('/podcast/123');
    expect(data.feedUrl).toBe(apple.feedUrl);
    expect(data.resolved.feedUrl).toBe('https://example.com/alpha.xml');
  });

  test('a failed feed request is a StatusError', async () => {
    fetchMock.mockReturnValueOnce(status(502));

    await expect(fetchPodcastFeed(FEED, signal())).rejects.toBeInstanceOf(StatusError);
  });
});
