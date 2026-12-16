/**
 * A failed load is tried again on its own when the listener comes back to the
 * page or the connection returns, so an error is not stuck on screen until
 * they find a way to retry by hand. Data that loaded is left alone.
 */
import { signal } from '@preact/signals';
import { focusManager, onlineManager } from '@tanstack/preact-query';
import { act, render, screen, waitFor } from '@testing-library/preact';

import { IFeed } from '../../utils/AppContext';
import { QueryTestProvider } from '../queryWrapper';
import { usePodcastFeedQuery } from '../usePodcastFeedQuery';
import { usePodcastSearchQuery } from '../usePodcastSearchQuery';
import { useTopPodcastsQuery } from '../useTopPodcastsQuery';

const jsonResponse = (data: unknown) =>
  Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(data) });

const offline = () => Promise.reject(new TypeError('Failed to fetch'));

const SHOW: IFeed = {
  collectionName: 'Show',
  feedUrl: 'https://example.com/show.rss',
  artworkUrl100: '',
  artworkUrl600: '',
};

const FEED = {
  status: 'ok',
  items: [
    {
      guid: 'e1',
      title: 'Episode',
      pubDate: '2026-01-01T00:00:00Z',
      enclosure: { link: 'https://example.com/e1.mp3', duration: 60 },
    },
  ],
};

const CHART = {
  feed: {
    entry: [
      {
        title: { label: 'Chart Show - Host' },
        id: { label: 'https://podcasts.apple.com/us/podcast/chart/id1' },
        'im:image': [{ label: 'https://example.com/chart.png' }],
      },
    ],
  },
};

/** The page becomes visible again, as after unlocking a phone or switching tabs back. */
async function comeBackToPage(): Promise<void> {
  await act(async () => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function reconnect(): Promise<void> {
  await act(async () => {
    onlineManager.setOnline(false);
    onlineManager.setOnline(true);
    await Promise.resolve();
    await Promise.resolve();
  });
}

afterEach(() => {
  focusManager.setFocused(undefined);
  onlineManager.setOnline(true);
  localStorage.clear();
});

function FeedProbe() {
  const query = usePodcastFeedQuery(
    signal<IFeed | null>(SHOW),
    signal<ReadonlySet<IFeed>>(new Set()),
    signal('')
  );
  return <span data-testid="status">{query.status}</span>;
}

function SearchProbe() {
  const query = usePodcastSearchQuery('history');
  return <span data-testid="status">{query.status}</span>;
}

function ChartProbe({ constrained }: { readonly constrained: boolean }) {
  const query = useTopPodcastsQuery(constrained);
  return <span data-testid="status">{query.status}</span>;
}

describe('a failed load retries itself', () => {
  test('the podcast page retries a failed feed when the page is visible again', async () => {
    global.fetch = jest
      .fn()
      .mockImplementationOnce(offline)
      .mockImplementation(() => jsonResponse(FEED));

    render(<FeedProbe />, { wrapper: QueryTestProvider });
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('error'));

    await comeBackToPage();

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('success'));
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  test('the podcast page retries a failed feed when the connection returns', async () => {
    global.fetch = jest
      .fn()
      .mockImplementationOnce(offline)
      .mockImplementation(() => jsonResponse(FEED));

    render(<FeedProbe />, { wrapper: QueryTestProvider });
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('error'));

    await reconnect();

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('success'));
  });

  test('search retries a failed search when the page is visible again', async () => {
    global.fetch = jest
      .fn()
      .mockImplementationOnce(offline)
      .mockImplementation(() => jsonResponse({ results: [SHOW] }));

    render(<SearchProbe />, { wrapper: QueryTestProvider });
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('error'));

    await comeBackToPage();

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('success'));
  });

  test('a constrained connection still retries a failed chart, on return and on reconnect', async () => {
    global.fetch = jest
      .fn()
      // static file, then API fallback: both fail
      .mockImplementationOnce(offline)
      .mockImplementationOnce(offline)
      .mockImplementationOnce(offline)
      .mockImplementationOnce(offline)
      .mockImplementation(() => jsonResponse(CHART));

    render(<ChartProbe constrained />, { wrapper: QueryTestProvider });
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('error'));
    expect(global.fetch).toHaveBeenCalledTimes(2);

    await comeBackToPage();
    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(4));
    expect(screen.getByTestId('status')).toHaveTextContent('error');

    await reconnect();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('success'));
  });

  test('a feed that loaded is not fetched again on return', async () => {
    global.fetch = jest.fn().mockImplementation(() => jsonResponse(FEED));

    render(<FeedProbe />, { wrapper: QueryTestProvider });
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('success'));

    await comeBackToPage();

    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});
