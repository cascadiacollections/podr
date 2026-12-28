import { render, screen, fireEvent, waitFor } from '@testing-library/preact';

import { App } from '../AppFunctional';
import { HOME_HEADING } from '../homeCopy';

// Mock fetch for testing
global.fetch = jest.fn() as jest.Mock;

// Helper to mock fetch responses
const mockFetch = (data: any, status = 200) => {
  return jest.fn().mockImplementation(() =>
    Promise.resolve({
      ok: status >= 200 && status < 300,
      status,
      json: () => Promise.resolve(data),
    })
  );
};

/** Monday before the promo, so the banner stays out of these snapshots all year. */
const OUTSIDE_PROMO_MS = Date.parse('2026-11-23T20:00:00Z');

describe('App component', () => {
  beforeEach(() => {
    // Clear localStorage, URL state, and mocks before each test
    localStorage.clear();
    window.history.replaceState(null, '', '/');
    jest.clearAllMocks();

    // Date is frozen outside the promo window. Timers stay real so waitFor works.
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

    // Mock console.error to prevent test output noise
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('renders without crashing', async () => {
    // Set up default fetch mock for top podcasts
    global.fetch = mockFetch({
      feed: {
        entry: [
          {
            title: { label: 'Test Podcast' },
            id: {
              label: 'test-id',
              attributes: { 'im:id': '123' },
            },
            'im:image': [
              { label: 'https://example.com/test-image-url-small' },
              { label: 'https://example.com/test-image-url-medium' },
              { label: 'https://example.com/test-image-url-large' },
            ],
          },
        ],
      },
    });

    const { container } = render(<App />);

    // Verify the app title is rendered
    const title = screen.getByText('Podr');
    expect(title).toBeInTheDocument();
    // Outside the window the promo is absent, so the layout matches today
    expect(
      screen.queryByRole('region', { name: 'Black Friday and Cyber Monday' })
    ).not.toBeInTheDocument();

    // Create snapshot of initial app state
    expect(container).toMatchSnapshot();
  });

  test('loads top podcasts on mount', async () => {
    // Set up default fetch mock for top podcasts
    global.fetch = mockFetch({
      feed: {
        entry: [
          {
            title: { label: 'Test Podcast' },
            id: {
              label: 'test-id',
              attributes: { 'im:id': '123' },
            },
            'im:image': [
              { label: 'https://example.com/test-image-url-small' },
              { label: 'https://example.com/test-image-url-medium' },
              { label: 'https://example.com/test-image-url-large' },
            ],
          },
        ],
      },
    });

    const { container } = render(<App />);

    // The chart request carries the query abort signal
    expect(fetch).toHaveBeenCalledWith(
      '/top-podcasts.json',
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      })
    );

    // The section heading is present while the chart is still loading.
    // Wait for the podcast itself so the snapshot is the loaded chart.
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Test Podcast' })).toBeInTheDocument();
    });

    // Create snapshot after top podcasts have loaded
    expect(container).toMatchSnapshot();
  });

  test('handles search functionality', async () => {
    // First set up mock for initial page load
    global.fetch = mockFetch({
      feed: {
        entry: [
          {
            title: { label: 'Test Podcast' },
            id: {
              label: 'test-id',
              attributes: { 'im:id': '123' },
            },
            'im:image': [
              { label: 'https://example.com/test-image-url-small' },
              { label: 'https://example.com/test-image-url-medium' },
              { label: 'https://example.com/test-image-url-large' },
            ],
          },
        ],
      },
    });

    render(<App />);

    // Now override fetch for search results
    global.fetch = mockFetch({
      results: [
        {
          collectionName: 'Test Search Result',
          feedUrl: 'https://example.com/feed',
          artworkUrl100: 'https://example.com/artwork.jpg',
          artworkUrl600: 'https://example.com/artwork-large.jpg',
        },
      ],
    });

    // Find search input and submit button
    const searchInput = screen.getByPlaceholderText(/search podcasts/i);
    const searchButton = screen.getByRole('button', { name: /search/i });

    // Perform search
    fireEvent.input(searchInput, { target: { value: 'test query' } });
    fireEvent.click(searchButton);

    // Verify search API was called with correct parameters
    await waitFor(() => {
      expect(fetch).toHaveBeenCalled();
      // The actual URL will be structured differently, so we just check that fetch was called
    });

    // Set up mock for search results display
    global.fetch = mockFetch({
      results: [
        {
          collectionName: 'Test Search Result',
          feedUrl: 'https://example.com/feed',
          artworkUrl100: 'https://example.com/artwork.jpg',
          artworkUrl600: 'https://example.com/artwork-large.jpg',
        },
      ],
    });

    // Wait for search results to appear
    await waitFor(() => {
      expect(screen.getByText(/Results for.*test query/i)).toBeInTheDocument();
    });

    // The results replace the grids without a focus move, so they are announced
    await waitFor(() => {
      expect(screen.getByText('1 podcast found for “test query”')).toHaveAttribute(
        'role',
        'status'
      );
    });
  });

  test('shows the promo from ?promo=bf2026 and dismisses it without tracking', async () => {
    global.fetch = mockFetch({ feed: { entry: [] } });
    window.history.replaceState(null, '', '/?promo=bf2026');
    const gtag = window.gtag as jest.Mock;
    const callsBefore = gtag.mock.calls.length;

    render(<App />);

    expect(screen.getByRole('region', { name: 'Black Friday and Cyber Monday' })).toHaveTextContent(
      'no account and no ads'
    );

    fireEvent.keyDown(screen.getByRole('button', { name: 'Dismiss promotion' }), { key: 'Escape' });

    expect(
      screen.queryByRole('region', { name: 'Black Friday and Cyber Monday' })
    ).not.toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toHaveFocus();
    // The clock is outside the window, so preview dismissal is not stored.
    expect(localStorage.getItem('podr_promo_bf2026_dismissed')).toBeNull();
    expect(document.cookie).toBe('');
    expect(gtag.mock.calls.length).toBe(callsBefore);
  });

  test('starts when saved podcasts are not a list', async () => {
    localStorage.setItem('podr_feeds', JSON.stringify({ feedUrl: 'https://example.com/feed.rss' }));
    global.fetch = mockFetch({ feed: { entry: [] } });

    render(<App />);

    expect(await screen.findByText('Nothing saved yet.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: HOME_HEADING })).toBeInTheDocument();
  });

  test('navigates between the HN promo banner, curated list, and a podcast via history', async () => {
    window.history.replaceState(null, '', '/');
    global.fetch = jest.fn().mockImplementation((url: string) =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve(
            String(url).includes('rss_url')
              ? { status: 'ok', items: [{ guid: 'ep-1', title: 'Curated Episode' }] }
              : { feed: { entry: [] } }
          ),
      })
    );

    render(<App />);

    const promoLink = screen.getByRole('link', { name: /Browse list/i });
    expect(promoLink).toHaveAttribute('href', '/?collection=hn');
    fireEvent.click(promoLink);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Best Podcasts of 2026' })
    ).toBeInTheDocument();
    expect(new URLSearchParams(window.location.search).get('collection')).toBe('hn');
    expect(document.title).toBe('Best Podcasts of 2026 (Hacker News) · Podr');

    // Opening a curated show keeps ?collection=hn alongside ?feed=
    const listenButtons = screen.getAllByRole('button', { name: /^Listen to /i });
    fireEvent.click(listenButtons[0]);

    await waitFor(() => {
      expect(screen.getByText('Curated Episode')).toBeInTheDocument();
    });
    expect(new URLSearchParams(window.location.search).get('collection')).toBe('hn');
    expect(new URLSearchParams(window.location.search).get('feed')).toBeTruthy();

    // Going back from the podcast returns to the HN curated list
    fireEvent.click(screen.getByRole('button', { name: /HN 2026 list/i }));
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: 'Best Podcasts of 2026' })
      ).toBeInTheDocument();
    });
    expect(new URLSearchParams(window.location.search).get('collection')).toBe('hn');
    expect(new URLSearchParams(window.location.search).get('feed')).toBeNull();

    // Going back from the curated list returns to the browse view
    fireEvent.click(screen.getByRole('button', { name: /Podcasts/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: HOME_HEADING })).toBeInTheDocument();
    });
    expect(window.location.search).toBe('');
  });

  test('opens the HN curated list directly from /?collection=hn and closes it on search', async () => {
    window.history.replaceState(null, '', '/?collection=hn');
    global.fetch = mockFetch({
      results: [
        {
          collectionName: 'Search Hit',
          feedUrl: 'https://example.com/hit.rss',
          artworkUrl100: 'https://example.com/hit-100.jpg',
          artworkUrl600: 'https://example.com/hit-600.jpg',
        },
      ],
    });

    render(<App />);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Best Podcasts of 2026' })
    ).toBeInTheDocument();

    fireEvent.input(screen.getByPlaceholderText(/search podcasts/i), { target: { value: 'rust' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() => {
      expect(screen.getByText(/Results for.*rust/i)).toBeInTheDocument();
    });
    expect(window.location.search).toBe('');
  });
});
