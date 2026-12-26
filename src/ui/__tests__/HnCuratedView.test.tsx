import { act, fireEvent, render, screen, waitFor } from '@testing-library/preact';

import { IHnCuratedCollection } from '../../data/hnPodcasts';
import * as opml from '../../utils/opml';
import { HnCuratedView } from '../HnCuratedView';

const SAMPLE_COLLECTION: IHnCuratedCollection = {
  slug: 'hn',
  threadId: 50876124,
  threadTitle: 'Ask HN: Best podcasts of 2026?',
  threadUrl: 'https://news.ycombinator.com/item?id=50876124',
  threadAuthor: 'adriancooney',
  threadDate: '2026-12-13',
  threadPoints: 479,
  threadComments: 532,
  theme: 'Community-voted favorite podcasts from Hacker News in 2026.',
  categories: ['History', 'Tech & AI'],
  podcasts: [
    {
      id: 'hardcore-history',
      collectionName: "Dan Carlin's Hardcore History",
      artistName: 'Dan Carlin',
      feedUrl: 'https://feeds.feedburner.com/dancarlin/history?format=xml',
      artworkUrl100: 'https://is1-ssl.mzstatic.com/hh-100.jpg',
      artworkUrl600: 'https://is1-ssl.mzstatic.com/hh-600.jpg',
      itunesId: '173001861',
      applePodcastsUrl: 'https://podcasts.apple.com/us/podcast/hardcore-history/id173001861',
      category: 'History',
      summary: 'Epic multi-hour historical narratives.',
      hnMentions: 12,
      hnQuote: 'This is my favorite piece of media.',
      hnQuoteAuthor: 'rpicard',
      hnCommentId: 50884325,
    },
    {
      id: 'dwarkesh-podcast',
      collectionName: 'Dwarkesh Podcast',
      artistName: 'Dwarkesh Patel',
      feedUrl: 'https://api.substack.com/feed/podcast/69345.rss',
      artworkUrl100: 'https://is1-ssl.mzstatic.com/dp-100.jpg',
      artworkUrl600: 'https://is1-ssl.mzstatic.com/dp-600.jpg',
      itunesId: '1516093381',
      applePodcastsUrl: 'https://podcasts.apple.com/us/podcast/dwarkesh-podcast/id1516093381',
      category: 'Tech & AI',
      summary: 'Deeply researched interviews with AI researchers and historians.',
      hnMentions: 8,
    },
  ],
};

const EMPTY_FAVORITES: ReadonlySet<string> = new Set();
const ONE_FAVORITE: ReadonlySet<string> = new Set([SAMPLE_COLLECTION.podcasts[0].feedUrl]);

describe('HnCuratedView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('renders thread metadata, focused heading, curated shows, and HN quote links', () => {
    render(
      <HnCuratedView
        collection={SAMPLE_COLLECTION}
        favoriteUrls={EMPTY_FAVORITES}
        lastOpenedUrl=""
        onBack={jest.fn()}
        onOpen={jest.fn()}
        onToggleFavorite={jest.fn()}
      />
    );

    const heading = screen.getByRole('heading', { level: 1, name: 'Best Podcasts of 2026' });
    expect(heading).toBeInTheDocument();
    expect(heading).toHaveFocus();

    const threadLink = screen.getByRole('link', { name: SAMPLE_COLLECTION.threadTitle });
    expect(threadLink).toHaveAttribute('href', SAMPLE_COLLECTION.threadUrl);
    expect(threadLink).toHaveAttribute('rel', 'noopener noreferrer');

    expect(screen.getByText("Dan Carlin's Hardcore History")).toBeInTheDocument();
    expect(screen.getByText('Dwarkesh Podcast')).toBeInTheDocument();
    expect(screen.getByText('12 HN recs')).toBeInTheDocument();

    const quoteLink = screen.getByRole('link', { name: 'rpicard on HN' });
    expect(quoteLink).toHaveAttribute('href', 'https://news.ycombinator.com/item?id=50884325');
  });

  test('filters shows by category and preserves overall HN rank', () => {
    render(
      <HnCuratedView
        collection={SAMPLE_COLLECTION}
        favoriteUrls={EMPTY_FAVORITES}
        lastOpenedUrl=""
        onBack={jest.fn()}
        onOpen={jest.fn()}
        onToggleFavorite={jest.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Tech & AI/i }));

    expect(screen.queryByText("Dan Carlin's Hardcore History")).not.toBeInTheDocument();
    expect(screen.getByText('Dwarkesh Podcast')).toBeInTheDocument();
    expect(screen.getByLabelText('Rank 2')).toHaveTextContent('#2');

    fireEvent.click(screen.getByRole('button', { name: /^All/i }));
    expect(screen.getByText("Dan Carlin's Hardcore History")).toBeInTheDocument();
  });

  test('opens a show, toggles favorites, and navigates back', () => {
    const onBack = jest.fn();
    const onOpen = jest.fn();
    const onToggleFavorite = jest.fn();

    render(
      <HnCuratedView
        collection={SAMPLE_COLLECTION}
        favoriteUrls={ONE_FAVORITE}
        lastOpenedUrl={SAMPLE_COLLECTION.podcasts[0].feedUrl}
        onBack={onBack}
        onOpen={onOpen}
        onToggleFavorite={onToggleFavorite}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Listen to Dwarkesh Podcast' }));
    expect(onOpen).toHaveBeenCalledWith(SAMPLE_COLLECTION.podcasts[1]);

    const favButton = screen.getByRole('button', {
      name: /In library: Dan Carlin's Hardcore History/i,
    });
    expect(favButton).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(favButton);
    expect(onToggleFavorite).toHaveBeenCalledWith(SAMPLE_COLLECTION.podcasts[0]);

    fireEvent.click(screen.getByRole('button', { name: /Podcasts/i }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  test('exports OPML for the visible shows and announces confirmation', () => {
    const downloadSpy = jest.spyOn(opml, 'downloadOpml').mockImplementation(() => undefined);

    render(
      <HnCuratedView
        collection={SAMPLE_COLLECTION}
        favoriteUrls={EMPTY_FAVORITES}
        lastOpenedUrl=""
        onBack={jest.fn()}
        onOpen={jest.fn()}
        onToggleFavorite={jest.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Export OPML \(2\)/i }));
    expect(downloadSpy).toHaveBeenCalledWith(
      'podr-hn-best-podcasts-2026.opml',
      'Hacker News Best Podcasts of 2026',
      SAMPLE_COLLECTION.podcasts
    );
    expect(screen.getByRole('status')).toHaveTextContent('Exported 2 shows to OPML');

    fireEvent.click(screen.getByRole('button', { name: /Tech & AI/i }));
    fireEvent.click(screen.getByRole('button', { name: /Export OPML \(1\)/i }));
    expect(downloadSpy).toHaveBeenLastCalledWith(
      'podr-hn-2026-tech-ai.opml',
      'Hacker News Best Podcasts of 2026 — Tech & AI',
      [SAMPLE_COLLECTION.podcasts[1]]
    );

    downloadSpy.mockRestore();
  });

  test('copies the collection link via clipboard when share sheet is unavailable', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    render(
      <HnCuratedView
        collection={SAMPLE_COLLECTION}
        favoriteUrls={EMPTY_FAVORITES}
        lastOpenedUrl=""
        onBack={jest.fn()}
        onOpen={jest.fn()}
        onToggleFavorite={jest.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Share list/i }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Link copied');
    });
    expect(writeText).toHaveBeenCalledWith(window.location.href);
  });

  test('reports a failure status cleanly when clipboard write rejects', async () => {
    const writeText = jest.fn().mockRejectedValue(new Error('Clipboard blocked'));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    render(
      <HnCuratedView
        collection={SAMPLE_COLLECTION}
        favoriteUrls={EMPTY_FAVORITES}
        lastOpenedUrl=""
        onBack={jest.fn()}
        onOpen={jest.fn()}
        onToggleFavorite={jest.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Share list/i }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Could not copy the link');
    });
  });

  test('falls back to clipboard when navigator.share throws synchronously', async () => {
    const originalShare = navigator.share;
    const originalClipboard = navigator.clipboard;
    const writeText = jest.fn().mockResolvedValue(undefined);

    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: jest.fn(() => {
        throw new Error('Share blocked');
      }),
    });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    try {
      render(
        <HnCuratedView
          collection={SAMPLE_COLLECTION}
          favoriteUrls={EMPTY_FAVORITES}
          lastOpenedUrl=""
          onBack={jest.fn()}
          onOpen={jest.fn()}
          onToggleFavorite={jest.fn()}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: /Share list/i }));

      await waitFor(() => {
        expect(writeText).toHaveBeenCalledWith(window.location.href);
        expect(screen.getByRole('status')).toHaveTextContent('Link copied');
      });
    } finally {
      Object.defineProperty(navigator, 'share', { configurable: true, value: originalShare });
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: originalClipboard,
      });
    }
  });

  test('ignores a stale share completion after exporting OPML', async () => {
    const originalShare = navigator.share;
    const originalClipboard = navigator.clipboard;
    const downloadSpy = jest.spyOn(opml, 'downloadOpml').mockImplementation(() => undefined);
    let resolveCopy!: () => void;
    const writeText = jest.fn(
      () =>
        new Promise<void>(resolve => {
          resolveCopy = resolve;
        })
    );

    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    try {
      render(
        <HnCuratedView
          collection={SAMPLE_COLLECTION}
          favoriteUrls={EMPTY_FAVORITES}
          lastOpenedUrl=""
          onBack={jest.fn()}
          onOpen={jest.fn()}
          onToggleFavorite={jest.fn()}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: /Share list/i }));
      fireEvent.click(screen.getByRole('button', { name: /Export OPML \(2\)/i }));

      expect(screen.getByRole('status')).toHaveTextContent('Exported 2 shows to OPML');

      await act(async () => {
        resolveCopy();
        await Promise.resolve();
      });

      expect(screen.getByRole('status')).toHaveTextContent('Exported 2 shows to OPML');
    } finally {
      downloadSpy.mockRestore();
      Object.defineProperty(navigator, 'share', { configurable: true, value: originalShare });
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: originalClipboard,
      });
    }
  });

  test('ignores a stale share rejection when a newer share succeeds first', async () => {
    const originalShare = navigator.share;
    const originalClipboard = navigator.clipboard;
    let rejectFirst!: (reason: Error) => void;
    let resolveSecond!: () => void;
    const writeText = jest
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((_resolve, reject) => {
            rejectFirst = reject;
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise<void>(resolve => {
            resolveSecond = resolve;
          })
      );

    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    try {
      render(
        <HnCuratedView
          collection={SAMPLE_COLLECTION}
          favoriteUrls={EMPTY_FAVORITES}
          lastOpenedUrl=""
          onBack={jest.fn()}
          onOpen={jest.fn()}
          onToggleFavorite={jest.fn()}
        />
      );

      const shareButton = screen.getByRole('button', { name: /Share list/i });
      fireEvent.click(shareButton);
      fireEvent.click(shareButton);

      await act(async () => {
        resolveSecond();
        await Promise.resolve();
      });

      expect(screen.getByRole('status')).toHaveTextContent('Link copied');

      await act(async () => {
        rejectFirst(new Error('Stale failure'));
        await Promise.resolve();
      });

      expect(screen.getByRole('status')).toHaveTextContent('Link copied');
    } finally {
      Object.defineProperty(navigator, 'share', { configurable: true, value: originalShare });
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: originalClipboard,
      });
    }
  });
});
