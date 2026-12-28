import { fireEvent, render, screen, waitFor } from '@testing-library/preact';

import { App } from '../AppFunctional';
import { resetFeedMovesForTests } from '../feedMoves';

/**
 * A favorite that is restored from localStorage, giving the test something to click
 */
const STORED_FEED = {
  collectionName: 'My Show',
  feedUrl: 'https://example.com/feed.rss',
  artworkUrl100: 'https://example.com/artwork-100.jpg',
  artworkUrl600: 'https://example.com/artwork-600.jpg',
};

/**
 * An episode list persisted by an earlier successful fetch
 */
const STORED_EPISODE = {
  guid: 'cached-1',
  title: 'Cached Episode',
  description: 'Loaded before the app was reopened',
  pubDate: '2026-01-01 09:00:00',
  enclosure: {
    link: 'https://example.com/cached.mp3',
    duration: 600,
  },
};

const TOP_PODCASTS_RESPONSE = { feed: { entry: [] } };

/**
 * What the Podr worker returns for a request that carries no `q` parameter:
 * its OpenAPI schema, with a 200 status
 */
const OPENAPI_SCHEMA_RESPONSE = {
  openapi: '3.0.0',
  info: { title: 'Podr API', version: '1.0.0' },
  paths: { '/': {} },
};

const jsonResponse = (data: unknown) =>
  Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(data) });

/**
 * Routes the feed request to `feedResponse` and everything else to top podcasts
 */
const mockFetchWithFeed = (feedResponse: unknown): jest.Mock =>
  jest
    .fn()
    .mockImplementation((url: string) =>
      String(url).includes('rss_url')
        ? jsonResponse(feedResponse)
        : jsonResponse(TOP_PODCASTS_RESPONSE)
    );

/** Monday before the promo, so a banner never appears in these fixtures. */
const OUTSIDE_PROMO_MS = Date.parse('2026-11-23T20:00:00Z');

describe('App episode fetching', () => {
  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
    jest.useFakeTimers({
      now: OUTSIDE_PROMO_MS,
      doNotFake: [
        'setTimeout',
        'clearTimeout',
        'setInterval',
        'clearInterval',
        'setImmediate',
        'clearImmediate',
        'nextTick',
        'queueMicrotask',
        'performance',
      ],
    });
    jest.spyOn(console, 'error').mockImplementation(() => {});

    localStorage.setItem('podr_feeds', JSON.stringify([STORED_FEED]));
    localStorage.setItem('podr_results', JSON.stringify([STORED_EPISODE]));
    localStorage.setItem('podr_results_feed', JSON.stringify({ feedUrl: STORED_FEED.feedUrl }));
  });

  afterEach(() => {
    jest.useRealTimers();
    resetFeedMovesForTests();
  });

  test('renders episodes returned by the feed service', async () => {
    global.fetch = mockFetchWithFeed({
      status: 'ok',
      items: [
        {
          guid: 'fresh-1',
          title: 'Fresh Episode',
          description: 'Just fetched',
          pubDate: '2026-02-02 09:00:00',
          enclosure: { link: 'https://example.com/fresh.mp3', duration: '42:15' },
        },
      ],
    });

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: STORED_FEED.collectionName }));

    await waitFor(() => {
      expect(screen.getByText('Fresh Episode')).toBeInTheDocument();
    });

    // Clock-notation durations are understood rather than dropped
    expect(screen.getByText('42 min')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('reports an error and keeps existing episodes when the response is not a feed', async () => {
    global.fetch = mockFetchWithFeed(OPENAPI_SCHEMA_RESPONSE);

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: STORED_FEED.collectionName }));

    // The episodes saved for this podcast show at once, before the fetch settles
    expect(screen.getByText(STORED_EPISODE.title)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/could not load episodes/i);
    });

    // The previously loaded episodes survive a failed refresh
    expect(screen.getByText(STORED_EPISODE.title)).toBeInTheDocument();
  });

  test('reports an error when the feed service returns a failure status', async () => {
    global.fetch = jest
      .fn()
      .mockImplementation((url: string) =>
        String(url).includes('rss_url')
          ? Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({}) })
          : jsonResponse(TOP_PODCASTS_RESPONSE)
      );

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: STORED_FEED.collectionName }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });
  });

  test('adds a podcast to the library once, and removes it again', async () => {
    const topPodcast = {
      title: { label: 'Top Show' },
      id: {
        label: 'https://podcasts.apple.com/us/podcast/top-show/id123',
        attributes: { 'im:id': '123' },
      },
      'im:image': [
        { label: 'https://example.com/small.jpg' },
        { label: 'https://example.com/medium.jpg' },
        { label: 'https://example.com/large.jpg' },
      ],
    };

    localStorage.removeItem('podr_feeds');
    global.fetch = jest
      .fn()
      .mockImplementation(() => jsonResponse({ feed: { entry: [topPodcast] } }));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Top Show' })).toBeInTheDocument();
    });

    // Only the Top podcasts grid lists it so far
    expect(screen.getAllByRole('button', { name: 'Top Show' })).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Add Top Show to your library' }));

    // Now in both the library and the Top podcasts grid, and only once in each
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'Top Show' })).toHaveLength(2);
    });

    // The library entry carries the podcast's real artwork rather than an empty src
    const libraryCard = screen.getAllByRole('button', { name: 'Top Show' })[0];
    expect(libraryCard.querySelector('img')).toHaveAttribute(
      'src',
      'https://example.com/large.jpg'
    );

    // The toggle is symmetric: pressing it again empties the library
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Remove Top Show from your library' })[0]
    );

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'Top Show' })).toHaveLength(1);
    });
  });

  test('repairs a favorite saved by an older build once its feed resolves', async () => {
    // How builds before the card redesign stored a favorited top podcast: the
    // Apple Podcasts URL as the name, and no artwork at all
    const legacyFeed = {
      collectionName: 'https://podcasts.apple.com/us/podcast/the-daily/id1200361736',
      feedUrl: 'https://podcasts.apple.com/us/podcast/the-daily/id1200361736',
      artworkUrl100: '',
      artworkUrl600: '',
    };

    localStorage.setItem('podr_feeds', JSON.stringify([legacyFeed]));

    global.fetch = jest.fn().mockImplementation((url: string) => {
      const target = String(url);

      if (target.includes('/podcast/1200361736')) {
        return jsonResponse({
          podcast: {
            trackName: 'The Daily',
            feedUrl: 'https://feeds.simplecast.com/the-daily',
            artworkUrl600: 'https://example.com/the-daily-600.jpg',
          },
        });
      }

      if (target.includes('rss_url')) {
        return jsonResponse({ status: 'ok', items: [] });
      }

      return jsonResponse(TOP_PODCASTS_RESPONSE);
    });

    render(<App />);

    // Before opening it, the library shows the raw URL
    expect(screen.getByRole('button', { name: legacyFeed.collectionName })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: legacyFeed.collectionName }));

    // Resolution supplies the real name and artwork...
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'The Daily' })).toBeInTheDocument();
    });

    // ...and back in the library, the entry keeps its place
    fireEvent.click(screen.getByRole('button', { name: /podcasts/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'The Daily' })).toBeInTheDocument();
    });

    expect(screen.getByRole('button', { name: 'The Daily' }).querySelector('img')).toHaveAttribute(
      'src',
      'https://example.com/the-daily-600.jpg'
    );
    expect(screen.queryByRole('button', { name: legacyFeed.collectionName })).toBeNull();

    // And the repair is persisted, so it survives a reload
    const stored = JSON.parse(localStorage.getItem('podr_feeds') || '[]');
    expect(stored).toHaveLength(1);
    expect(stored[0].collectionName).toBe('The Daily');
    expect(stored[0].feedUrl).toBe(legacyFeed.feedUrl);
  });

  test('keeps a podcast whose feed permanently moved under its new address', async () => {
    const movedUrl = 'https://new.example.com/feed.rss';

    global.fetch = mockFetchWithFeed({
      status: 'ok',
      feed: { url: STORED_FEED.feedUrl, redirectedUrl: movedUrl, title: 'My Show' },
      items: [{ guid: 'm1', title: 'Moved Episode' }],
    });

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: STORED_FEED.collectionName }));

    await waitFor(() => {
      expect(new URLSearchParams(window.location.search).get('feed')).toBe(movedUrl);
    });

    expect(window.history.state.podrFeed.feedUrl).toBe(movedUrl);
    expect(window.history.state.podrPushed).toBe(true);
    expect(screen.getByText('Moved Episode')).toBeInTheDocument();

    // The library keeps one entry, under the new address, and still counts it a favorite
    const stored = JSON.parse(localStorage.getItem('podr_feeds') || '[]');
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      collectionName: STORED_FEED.collectionName,
      feedUrl: movedUrl,
    });
    expect(JSON.parse(localStorage.getItem('podr_results_feed') || '{}').feedUrl).toBe(movedUrl);
    expect(
      screen.getByRole('button', { name: /^In your library\s?, press to remove$/ })
    ).toBeInTheDocument();

    // The next open asks for the new address
    fireEvent.click(screen.getByRole('button', { name: /podcasts/i }));
    await waitFor(() => {
      expect(window.location.search).toBe('');
    });
    fireEvent.click(screen.getByRole('button', { name: STORED_FEED.collectionName }));
    await waitFor(() => {
      expect(global.fetch).toHaveBeenLastCalledWith(
        expect.stringContaining(`rss_url=${encodeURIComponent(movedUrl)}`),
        expect.anything()
      );
    });
  });

  test('takes played marks, resume positions and queued episodes to a moved feed', async () => {
    const movedUrl = 'https://new.example.com/feed.rss';
    const oldKey = (guid: string): string => `${STORED_FEED.feedUrl} ${guid}`;
    const newKey = (guid: string): string => `${movedUrl} ${guid}`;
    const episode = (guid: string) => ({
      guid,
      title: `Episode ${guid}`,
      enclosure: { link: `https://example.com/${guid}.mp3`, duration: 3600 },
    });

    localStorage.setItem('podr_played_episodes', JSON.stringify([oldKey('done')]));
    localStorage.setItem('podr_resume_positions', JSON.stringify([[oldKey('half'), 1800]]));
    localStorage.setItem(
      'podr_up_next',
      JSON.stringify([
        {
          key: oldKey('later'),
          feedUrl: STORED_FEED.feedUrl,
          guid: 'later',
          title: 'Episode later',
          podcastName: STORED_FEED.collectionName,
          artworkUrl: '',
          audioUrl: 'https://example.com/later.mp3',
        },
      ])
    );
    global.fetch = mockFetchWithFeed({
      status: 'ok',
      feed: { url: STORED_FEED.feedUrl, redirectedUrl: movedUrl, title: 'My Show' },
      items: [episode('done'), episode('half'), episode('later')],
    });

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: STORED_FEED.collectionName }));

    await waitFor(() => {
      expect(new URLSearchParams(window.location.search).get('feed')).toBe(movedUrl);
    });

    // Storage holds them under the new address only
    expect(JSON.parse(localStorage.getItem('podr_played_episodes') || '[]')).toEqual([
      newKey('done'),
    ]);
    expect(JSON.parse(localStorage.getItem('podr_resume_positions') || '[]')).toEqual([
      [newKey('half'), 1800],
    ]);
    expect(JSON.parse(localStorage.getItem('podr_up_next') || '[]')).toMatchObject([
      { key: newKey('later'), feedUrl: movedUrl, guid: 'later' },
    ]);

    // And the moved feed's rows still show them
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Mark Episode done as unplayed' })
      ).toBeInTheDocument();
    });
    expect(screen.getByText(/Resume at 30:00/)).toBeInTheDocument();
    expect(screen.getByText(/In queue/)).toBeInTheDocument();
  });

  test('keeps the saved address when the feed reports no move', async () => {
    global.fetch = mockFetchWithFeed({
      status: 'ok',
      feed: { url: STORED_FEED.feedUrl, title: 'My Show' },
      items: [{ guid: 'f1', title: 'Fresh Episode' }],
    });

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: STORED_FEED.collectionName }));

    await waitFor(() => {
      expect(screen.getByText('Fresh Episode')).toBeInTheDocument();
    });

    expect(new URLSearchParams(window.location.search).get('feed')).toBe(STORED_FEED.feedUrl);
    expect(window.history.state.podrFeed.feedUrl).toBe(STORED_FEED.feedUrl);
    expect(JSON.parse(localStorage.getItem('podr_feeds') || '[]')[0].feedUrl).toBe(
      STORED_FEED.feedUrl
    );
  });

  test('reports the underlying cause of a feed failure', async () => {
    global.fetch = mockFetchWithFeed(OPENAPI_SCHEMA_RESPONSE);

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: STORED_FEED.collectionName }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        /Feed response did not contain an episode list/i
      );
    });
  });

  test('requests episodes from the Podr service feed route', async () => {
    global.fetch = mockFetchWithFeed({ status: 'ok', items: [] });

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: STORED_FEED.collectionName }));

    await waitFor(() => {
      const feedCall = (global.fetch as jest.Mock).mock.calls
        .map(([url]) => String(url))
        .find(url => url.includes('rss_url'));

      expect(feedCall).toContain('https://podr-service.cascadiacollections.workers.dev/feed?');
      expect(feedCall).not.toContain('api_key');
      expect(feedCall).toContain(encodeURIComponent(STORED_FEED.feedUrl));
    });
  });

  test('opens a podcast on its own page with what its feed says about it', async () => {
    global.fetch = mockFetchWithFeed({
      status: 'ok',
      feed: {
        title: 'My Show',
        author: 'Show Maker',
        description: '<p>A show about <b>things</b> &amp; stuff.</p>',
      },
      items: [{ guid: 'e1', title: 'Episode One', description: '<p>First &amp; best</p>' }],
    });

    render(<App />);
    expect(screen.getByRole('heading', { name: 'Your library' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: STORED_FEED.collectionName }));

    await waitFor(() => {
      expect(screen.getByText('Show Maker')).toBeInTheDocument();
    });

    // The browse grids give way to the podcast, so its episodes stand alone
    expect(screen.getByRole('heading', { name: 'My Show' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Your library' })).toBeNull();

    // Descriptions are shown as text, without the feed's markup
    expect(screen.getByText('A show about things & stuff.')).toBeInTheDocument();
    expect(screen.getByText('First & best')).toBeInTheDocument();
  });

  test('returns to browsing with the back button and with browser history', async () => {
    global.fetch = mockFetchWithFeed({ status: 'ok', items: [] });

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: STORED_FEED.collectionName }));
    expect(screen.getByRole('heading', { name: STORED_FEED.collectionName })).toBeInTheDocument();

    // The in-page button goes through history, as the browser's Back would
    fireEvent.click(screen.getByRole('button', { name: /podcasts/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Your library' })).toBeInTheDocument();
    });

    // Forward reopens the podcast from the state in the history entry
    window.dispatchEvent(new PopStateEvent('popstate', { state: { podrFeed: STORED_FEED } }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: STORED_FEED.collectionName })).toBeInTheDocument();
    });
  });

  test("never lists one podcast's saved episodes under another", async () => {
    localStorage.setItem(
      'podr_results_feed',
      JSON.stringify({ feedUrl: 'https://example.com/other.rss' })
    );
    global.fetch = mockFetchWithFeed(OPENAPI_SCHEMA_RESPONSE);

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: STORED_FEED.collectionName }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    expect(screen.queryByText(STORED_EPISODE.title)).toBeNull();
  });

  test('gives an open podcast its own address, and clears it on the way back', async () => {
    global.fetch = mockFetchWithFeed({ status: 'ok', items: [] });

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: STORED_FEED.collectionName }));

    expect(new URLSearchParams(window.location.search).get('feed')).toBe(STORED_FEED.feedUrl);
    expect(document.title).toBe(`${STORED_FEED.collectionName} · Podr`);

    fireEvent.click(screen.getByRole('button', { name: /podcasts/i }));
    await waitFor(() => {
      expect(window.location.search).toBe('');
    });
  });

  test('opens a shared link to a podcast it has never seen, from the feed alone', async () => {
    localStorage.removeItem('podr_feeds');
    window.history.replaceState(
      null,
      '',
      '/?feed=' + encodeURIComponent('https://example.com/shared.rss')
    );
    const back = jest.spyOn(window.history, 'back');

    global.fetch = mockFetchWithFeed({
      status: 'ok',
      feed: { title: 'Shared Show', author: 'Sharer', image: 'https://example.com/shared.jpg' },
      items: [{ guid: 's1', title: 'Shared Episode' }],
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Shared Show' })).toBeInTheDocument();
    });

    expect(screen.getByText('Shared Episode')).toBeInTheDocument();
    expect(document.querySelector('.podcast-hero__artwork')).toHaveAttribute(
      'src',
      'https://example.com/shared.jpg'
    );

    // Saving it keeps the name and artwork the feed supplied
    fireEvent.click(screen.getByRole('button', { name: 'Add to library' }));
    const stored = JSON.parse(localStorage.getItem('podr_feeds') || '[]');
    expect(stored[0]).toMatchObject({
      collectionName: 'Shared Show',
      artworkUrl100: 'https://example.com/shared.jpg',
    });

    // There is no browse entry behind a shared link; going back must not leave the site
    fireEvent.click(screen.getByRole('button', { name: /podcasts/i }));
    expect(back).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Your library' })).toBeInTheDocument();
    expect(window.location.search).toBe('');

    back.mockRestore();
  });

  test('opens a shared link to a library podcast under its saved name', () => {
    window.history.replaceState(null, '', '/?feed=' + encodeURIComponent(STORED_FEED.feedUrl));
    global.fetch = mockFetchWithFeed({ status: 'ok', items: [] });

    render(<App />);

    expect(screen.getByRole('heading', { name: STORED_FEED.collectionName })).toBeInTheDocument();
  });

  test('ignores a shared link that is not a web address', () => {
    window.history.replaceState(null, '', '/?feed=' + encodeURIComponent('javascript:alert(1)'));
    global.fetch = mockFetchWithFeed({ status: 'ok', items: [] });

    render(<App />);

    expect(screen.getByRole('heading', { name: 'Your library' })).toBeInTheDocument();
  });

  test('copies the podcast link where there is no share sheet', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    global.fetch = mockFetchWithFeed({ status: 'ok', items: [] });

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: STORED_FEED.collectionName }));
    fireEvent.click(screen.getByRole('button', { name: /share/i }));

    await waitFor(() => {
      expect(screen.getByText('Link copied')).toHaveAttribute('role', 'status');
    });

    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining('?feed=' + encodeURIComponent(STORED_FEED.feedUrl))
    );
  });

  test('does not offer playback for a non-web enclosure', async () => {
    global.fetch = mockFetchWithFeed({
      status: 'ok',
      items: [
        {
          guid: 'bad-1',
          title: 'Hostile Episode',
          description: '<script>alert(1)</script>Shown as text',
          pubDate: '2026-02-02',
          enclosure: { link: 'javascript:alert(1)', duration: 30 },
        },
      ],
    });

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: STORED_FEED.collectionName }));

    const play = await screen.findByRole('button', {
      name: 'Play Hostile Episode (no audio available)',
    });

    expect(play).toBeDisabled();
    expect(document.querySelector('audio')).not.toHaveAttribute('src');
    expect(screen.getByText(/Shown as text/)).toBeInTheDocument();
    expect(document.body.innerHTML).not.toContain('<script>alert(1)</script>');
  });

  test('plays an HTTP enclosure over HTTPS', async () => {
    global.fetch = mockFetchWithFeed({
      status: 'ok',
      items: [
        {
          guid: 'http-1',
          title: 'HTTP Episode',
          description: 'plain',
          pubDate: '2026-02-02',
          enclosure: { link: 'http://cdn.example.com/ep.mp3', duration: 60 },
        },
      ],
    });

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: STORED_FEED.collectionName }));
    fireEvent.click(await screen.findByRole('button', { name: 'Play HTTP Episode' }));

    expect(document.querySelector('audio')?.src).toContain('https://cdn.example.com/ep.mp3');
  });

  test('pauses and resumes the episode that is already playing', async () => {
    let paused = true;
    const play = jest.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => {
      paused = false;
      return Promise.resolve();
    });
    const pause = jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {
      paused = true;
    });
    jest.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(() => paused);

    global.fetch = mockFetchWithFeed({
      status: 'ok',
      items: [
        {
          guid: 'toggle-1',
          title: 'Toggle Episode',
          description: 'plain',
          pubDate: '2026-02-02',
          enclosure: { link: 'https://cdn.example.com/toggle.mp3', duration: 60 },
        },
      ],
    });

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: STORED_FEED.collectionName }));

    const episode = await screen.findByRole('button', { name: 'Play Toggle Episode' });
    fireEvent.click(episode);
    expect(play).toHaveBeenCalledTimes(1);
    expect(document.querySelector('audio')?.src).toContain('https://cdn.example.com/toggle.mp3');

    fireEvent.click(
      screen.getByRole('button', { name: 'Pause or resume Toggle Episode (now playing)' })
    );
    expect(pause).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledTimes(1);

    fireEvent.click(
      screen.getByRole('button', { name: 'Pause or resume Toggle Episode (now playing)' })
    );
    expect(play).toHaveBeenCalledTimes(2);
    expect(pause).toHaveBeenCalledTimes(1);

    play.mockRestore();
    pause.mockRestore();
    jest.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockRestore();
  });

  test('hands the episode to the lock screen and the keyboard once it plays', async () => {
    let paused = true;
    const play = jest.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => {
      paused = false;
      return Promise.resolve();
    });
    const pause = jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {
      paused = true;
    });
    const pausedGetter = jest
      .spyOn(HTMLMediaElement.prototype, 'paused', 'get')
      .mockImplementation(() => paused);
    const setActionHandler = jest.fn();
    Object.defineProperty(navigator, 'mediaSession', {
      value: { metadata: null, playbackState: 'none', setActionHandler },
      configurable: true,
    });
    Object.defineProperty(window, 'MediaMetadata', {
      value: class {
        public constructor(public readonly init: MediaMetadataInit) {}
      },
      configurable: true,
      writable: true,
    });

    global.fetch = mockFetchWithFeed({
      status: 'ok',
      items: [
        {
          guid: 'keys-1',
          title: 'Keyboard Episode',
          description: 'plain',
          pubDate: '2026-02-02',
          enclosure: { link: 'https://cdn.example.com/keys.mp3', duration: 60 },
        },
      ],
    });

    try {
      render(<App />);
      fireEvent.click(screen.getByRole('button', { name: STORED_FEED.collectionName }));

      // Nothing is loaded yet, so Space still scrolls the page
      expect(fireEvent.keyDown(document.body, { key: ' ', cancelable: true })).toBe(true);

      fireEvent.click(await screen.findByRole('button', { name: 'Play Keyboard Episode' }));
      expect(play).toHaveBeenCalledTimes(1);

      const session = navigator.mediaSession as unknown as {
        metadata: { init: MediaMetadataInit } | null;
      };
      expect(session.metadata?.init).toEqual({
        title: 'Keyboard Episode',
        artist: STORED_FEED.collectionName,
        album: STORED_FEED.collectionName,
        artwork: [
          { src: STORED_FEED.artworkUrl100, sizes: '100x100' },
          { src: STORED_FEED.artworkUrl600, sizes: '600x600' },
        ],
      });
      expect(setActionHandler.mock.calls.map(([action]) => action)).toEqual([
        'play',
        'pause',
        'seekbackward',
        'seekforward',
        'seekto',
      ]);

      // Space from the page (not the focused episode button) pauses and resumes
      expect(fireEvent.keyDown(document.body, { key: ' ', cancelable: true })).toBe(false);
      expect(pause).toHaveBeenCalledTimes(1);
      fireEvent.keyDown(document.body, { key: ' ' });
      expect(play).toHaveBeenCalledTimes(2);

      // Typing a search does neither
      fireEvent.keyDown(screen.getByRole('searchbox'), { key: ' ' });
      expect(pause).toHaveBeenCalledTimes(1);
      // The player bar's disclosures (details are groups): the sleep timer, up next, then the shortcuts
      const disclosures = screen.getAllByRole('group').filter(group => group.tagName === 'DETAILS');
      expect(disclosures.map(group => group.querySelector('summary')?.textContent)).toEqual([
        'Sleep timer, off',
        'Up next, 0 episodes',
        'Shortcuts for the keyboard',
      ]);
    } finally {
      play.mockRestore();
      pause.mockRestore();
      pausedGetter.mockRestore();
      delete (navigator as { mediaSession?: unknown }).mediaSession;
      delete (window as { MediaMetadata?: unknown }).MediaMetadata;
    }
  });

  test('plays at the chosen speed, and picks an episode up where it was left', async () => {
    let paused = true;
    const play = jest.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (
      this: HTMLMediaElement
    ) {
      paused = false;
      this.dispatchEvent(new Event('play'));
      return Promise.resolve();
    });
    const pause = jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (
      this: HTMLMediaElement
    ) {
      paused = true;
      this.dispatchEvent(new Event('pause'));
    });
    const pausedGetter = jest
      .spyOn(HTMLMediaElement.prototype, 'paused', 'get')
      .mockImplementation(() => paused);

    localStorage.setItem('podr_playback_speed', '1.5');
    localStorage.setItem(
      'podr_resume_positions',
      JSON.stringify([[`${STORED_FEED.feedUrl} resume-1`, 754]])
    );
    global.fetch = mockFetchWithFeed({
      status: 'ok',
      items: [
        {
          guid: 'resume-1',
          title: 'Resumed Episode',
          description: 'plain',
          pubDate: '2026-02-02',
          enclosure: { link: 'https://cdn.example.com/resume.mp3', duration: 3600 },
        },
        {
          guid: 'fresh-1',
          title: 'Fresh Episode',
          description: 'plain',
          pubDate: '2026-02-01',
          enclosure: { link: 'https://cdn.example.com/fresh.mp3', duration: 3600 },
        },
      ],
    });

    try {
      render(<App />);
      fireEvent.click(screen.getByRole('button', { name: STORED_FEED.collectionName }));

      // The row says where the episode resumes, as part of its description
      const resumed = await screen.findByRole('button', { name: 'Play Resumed Episode' });
      expect(resumed).toHaveAccessibleDescription(/Resume at 12:34$/);
      expect(
        screen.getByRole('button', { name: 'Play Fresh Episode' })
      ).not.toHaveAccessibleDescription(/Resume/);

      fireEvent.click(resumed);
      const audio = document.querySelector('audio') as HTMLAudioElement;
      // The saved speed, from the first episode on
      expect(audio.playbackRate).toBe(1.5);
      expect(audio.defaultPlaybackRate).toBe(1.5);

      // The metadata arrives and playback moves to where it was left
      fireEvent(audio, new Event('loadedmetadata'));
      expect(audio.currentTime).toBe(754);

      // The speed button cycles and says so, kept for this podcast and as the shared speed
      fireEvent.click(screen.getByRole('button', { name: 'Playback speed 1.5 times' }));
      expect(audio.playbackRate).toBe(1.75);
      expect(localStorage.getItem('podr_playback_speed')).toBe('1.75');
      expect(JSON.parse(localStorage.getItem('podr_podcast_speeds') ?? '[]')).toEqual([
        [STORED_FEED.feedUrl, 1.75],
      ]);
      expect(screen.getByText('Playback speed 1.75 times for My Show')).toHaveAttribute(
        'role',
        'status'
      );

      // > from the page steps up, and stops at 2×
      fireEvent.keyDown(document.body, { key: '>', shiftKey: true });
      fireEvent.keyDown(document.body, { key: '>', shiftKey: true });
      expect(audio.playbackRate).toBe(2);
      expect(screen.getByRole('button', { name: 'Playback speed 2 times' })).toBeInTheDocument();
      expect(
        screen.getByText('Playback speed 2 times for My Show, the fastest')
      ).toBeInTheDocument();
      fireEvent.keyDown(document.body, { key: '<', shiftKey: true });
      expect(audio.playbackRate).toBe(1.75);

      // Listening on, then pausing, keeps the new place
      audio.currentTime = 1000;
      fireEvent(audio, new Event('timeupdate'));
      fireEvent.click(
        screen.getByRole('button', { name: 'Pause or resume Resumed Episode (now playing)' })
      );
      expect(JSON.parse(localStorage.getItem('podr_resume_positions') ?? '[]')).toEqual([
        [`${STORED_FEED.feedUrl} resume-1`, 1000],
      ]);

      // Another episode plays from its start, and the first one's row shows its new place
      fireEvent.click(screen.getByRole('button', { name: 'Play Fresh Episode' }));
      expect(audio.playbackRate).toBe(1.75);
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: 'Play Resumed Episode' })
        ).toHaveAccessibleDescription(/Resume at 16:40$/)
      );

      // Marking it played forgets its place, and says so
      expect(screen.queryByRole('button', { name: /^Mark Fresh Episode/ })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Mark Resumed Episode as played' }));
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: 'Play Resumed Episode' })
        ).toHaveAccessibleDescription(/Played$/)
      );
      expect(screen.getByText('Marked Resumed Episode as played')).toHaveAttribute(
        'role',
        'status'
      );
      expect(JSON.parse(localStorage.getItem('podr_played_episodes') ?? '[]')).toEqual([
        `${STORED_FEED.feedUrl} resume-1`,
      ]);
      expect(JSON.parse(localStorage.getItem('podr_resume_positions') ?? '[]')).toEqual([]);

      // And back
      fireEvent.click(screen.getByRole('button', { name: 'Mark Resumed Episode as unplayed' }));
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: 'Play Resumed Episode' })
        ).not.toHaveAccessibleDescription(/Played/)
      );
    } finally {
      play.mockRestore();
      pause.mockRestore();
      pausedGetter.mockRestore();
    }
  });

  test("plays another podcast's episode that shares a guid with the one playing", async () => {
    let paused = true;
    const play = jest.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => {
      paused = false;
      return Promise.resolve();
    });
    const pause = jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {
      paused = true;
    });
    jest.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(() => paused);

    const otherFeed = {
      ...STORED_FEED,
      collectionName: 'Other Show',
      feedUrl: 'https://example.org/other.rss',
    };
    localStorage.setItem('podr_feeds', JSON.stringify([STORED_FEED, otherFeed]));

    // Both feeds number their episodes from 1, so the guids collide
    const episodeFor = (url: string) => {
      const other = url.includes(encodeURIComponent(otherFeed.feedUrl));
      return {
        status: 'ok',
        items: [
          {
            guid: '1',
            title: other ? 'Other Episode' : 'Mine Episode',
            pubDate: '2026-02-02',
            enclosure: {
              link: other ? 'https://cdn.example.org/1.mp3' : 'https://cdn.example.com/1.mp3',
              duration: 60,
            },
          },
        ],
      };
    };
    global.fetch = jest
      .fn()
      .mockImplementation((url: string) =>
        String(url).includes('rss_url')
          ? jsonResponse(episodeFor(String(url)))
          : jsonResponse(TOP_PODCASTS_RESPONSE)
      );

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: STORED_FEED.collectionName }));
    fireEvent.click(await screen.findByRole('button', { name: 'Play Mine Episode' }));
    expect(document.querySelector('audio')?.src).toBe('https://cdn.example.com/1.mp3');

    fireEvent.click(screen.getByRole('button', { name: /podcasts/i }));
    fireEvent.click(await screen.findByRole('button', { name: otherFeed.collectionName }));

    // Not highlighted as playing: it is a different show's episode "1"
    const other = await screen.findByRole('button', { name: 'Play Other Episode' });
    fireEvent.click(other);

    expect(pause).not.toHaveBeenCalled();
    expect(document.querySelector('audio')?.src).toBe('https://cdn.example.org/1.mp3');
    expect(
      screen.getByRole('button', { name: 'Pause or resume Other Episode (now playing)' })
    ).toBeInTheDocument();

    play.mockRestore();
    pause.mockRestore();
    jest.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockRestore();
  });
  test('queues episodes from their rows, keeps them across a reload and plays on', async () => {
    let paused = true;
    const play = jest.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => {
      paused = false;
      return Promise.resolve();
    });
    const pausedGetter = jest
      .spyOn(HTMLMediaElement.prototype, 'paused', 'get')
      .mockImplementation(() => paused);

    global.fetch = mockFetchWithFeed({
      status: 'ok',
      items: [
        {
          guid: 'q-1',
          title: 'First Episode',
          pubDate: '2026-02-03 09:00:00',
          enclosure: { link: 'https://example.com/q1.mp3', duration: 600 },
        },
        {
          guid: 'q-2',
          title: 'Second Episode',
          pubDate: '2026-02-02 09:00:00',
          enclosure: { link: 'https://example.com/q2.mp3', duration: 600 },
        },
      ],
    });

    try {
      const first = render(<App />);
      fireEvent.click(screen.getByRole('button', { name: STORED_FEED.collectionName }));
      await screen.findByText('Second Episode');

      fireEvent.click(screen.getByRole('button', { name: 'Queue options for Second Episode' }));
      fireEvent.click(screen.getByRole('button', { name: 'Add to queue: Second Episode' }));

      await waitFor(() => {
        expect(
          screen
            .getAllByRole('status')
            .some(region => region.textContent === 'Added Second Episode to the queue')
        ).toBe(true);
      });
      expect(
        screen.getByRole('button', { name: 'Play Second Episode' })
      ).toHaveAccessibleDescription(/In queue/);
      // Nothing is loaded, so the bar offers the queue
      expect(screen.getByRole('region', { name: 'Episode player' })).toHaveTextContent(
        'Up next: Second Episode'
      );

      // Kept across a reload, and played from the bar
      first.unmount();
      render(<App />);
      fireEvent.click(screen.getByRole('button', { name: 'Play up next: Second Episode' }));
      const audio = document.querySelector('audio') as HTMLAudioElement;
      expect(audio.getAttribute('src')).toBe('https://example.com/q2.mp3');
      expect(JSON.parse(localStorage.getItem('podr_up_next') ?? '[]')).toEqual([]);

      // Queued behind the episode playing, it starts when that one ends. The
      // reload reopened the podcast, which history.state carries.
      await screen.findByText('First Episode');
      fireEvent.click(screen.getByRole('button', { name: 'Queue options for First Episode' }));
      fireEvent.click(screen.getByRole('button', { name: 'Play next: First Episode' }));
      await waitFor(() => {
        expect(
          screen.getByRole('button', { name: 'Play First Episode' })
        ).toHaveAccessibleDescription(/In queue/);
      });

      paused = true;
      Object.defineProperty(audio, 'ended', { value: true, configurable: true });
      fireEvent(audio, new Event('ended'));
      Reflect.deleteProperty(audio, 'ended');
      await waitFor(() => {
        expect(audio.getAttribute('src')).toBe('https://example.com/q1.mp3');
      });
      expect(play).toHaveBeenCalledTimes(2);
      await waitFor(() => {
        expect(document.querySelector('.player-bar__queue summary')).toHaveTextContent(
          'Up next, 0 episodes'
        );
      });
    } finally {
      play.mockRestore();
      pausedGetter.mockRestore();
    }
  });
});
