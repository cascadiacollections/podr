import { act, fireEvent, render, screen, waitFor } from '@testing-library/preact';

import { IFeed } from '../../utils/AppContext';
import { EMPTY_FEED_DETAILS } from '../../utils/feed';
import { PodcastView } from '../PodcastView';
import { IFeedItem } from '../Result';

const FEED: IFeed = {
  collectionName: 'Test Show',
  feedUrl: 'https://example.com/feed.xml',
  artworkUrl100: '',
  artworkUrl600: '',
};

const EPISODE: IFeedItem = {
  guid: 'one',
  title: 'Episode One',
  description: '',
  pubDate: '',
  enclosure: { link: 'https://example.com/one.mp3', duration: 60 },
};

const ONE_EPISODE: ReadonlyArray<IFeedItem> = [EPISODE];

const renderView = (props: {
  isLoading: boolean;
  episodes: ReadonlyArray<IFeedItem>;
  isFavorite?: boolean;
}) =>
  render(
    <PodcastView
      feed={FEED}
      details={EMPTY_FEED_DETAILS}
      episodes={props.episodes}
      isLoading={props.isLoading}
      isFavorite={props.isFavorite ?? false}
      onBack={jest.fn()}
      onToggleFavorite={jest.fn()}
      onPlay={jest.fn()}
    />
  );

const episodeStatus = (): HTMLElement | undefined =>
  screen.getAllByRole('status').find((region: HTMLElement) => region.closest('section'));

describe('PodcastView', () => {
  test('announces loading in a live region outside the busy list', () => {
    renderView({ isLoading: true, episodes: [] });

    const status = episodeStatus();
    expect(status).toHaveTextContent('Loading episodes…');
    expect(status?.closest('[aria-busy="true"]')).toBeNull();
  });

  test('keeps the region mounted and quiet once the episodes are in', () => {
    const { rerender } = renderView({ isLoading: true, episodes: [] });
    const status = episodeStatus();

    rerender(
      <PodcastView
        feed={FEED}
        details={EMPTY_FEED_DETAILS}
        episodes={ONE_EPISODE}
        isLoading={false}
        isFavorite={false}
        onBack={jest.fn()}
        onToggleFavorite={jest.fn()}
        onPlay={jest.fn()}
      />
    );

    expect(episodeStatus()).toBe(status);
    expect(status).toHaveTextContent('');
  });

  test('names the library toggle with its visible words', () => {
    const { unmount } = renderView({ isLoading: false, episodes: [EPISODE] });
    expect(screen.getByRole('button', { name: 'Add to library' })).toBeInTheDocument();
    unmount();

    renderView({ isLoading: false, episodes: [EPISODE], isFavorite: true });
    expect(
      screen.getByRole('button', { name: /^In your library\s?, press to remove$/ })
    ).toBeInTheDocument();
  });

  test('marks episodes played and unplayed, and says so in a live region', () => {
    const onSetPlayed = jest.fn();
    const view = (played: ReadonlySet<string>) => (
      <PodcastView
        feed={FEED}
        details={EMPTY_FEED_DETAILS}
        episodes={ONE_EPISODE}
        isLoading={false}
        isFavorite={false}
        played={played}
        onSetPlayed={onSetPlayed}
        onBack={jest.fn()}
        onToggleFavorite={jest.fn()}
        onPlay={jest.fn()}
      />
    );
    const announcement = (): HTMLElement | undefined =>
      screen
        .getAllByRole('status')
        .find((region: HTMLElement) => (region.textContent ?? '').startsWith('Marked '));
    const { rerender } = render(view(new Set()));

    fireEvent.click(screen.getByRole('button', { name: 'Mark Episode One as played' }));
    expect(onSetPlayed).toHaveBeenLastCalledWith('one', true);
    expect(announcement()).toHaveTextContent('Marked Episode One as played');
    // Outside the busy list, so it is heard while the list refreshes
    expect(announcement()?.closest('[aria-busy]')).toBeNull();

    rerender(view(new Set(['one'])));
    fireEvent.click(screen.getByRole('button', { name: 'Mark Episode One as unplayed' }));
    expect(onSetPlayed).toHaveBeenLastCalledWith('one', false);
    expect(announcement()).toHaveTextContent('Marked Episode One as unplayed');
  });

  test('offers no mark button when played state cannot be kept', () => {
    renderView({ isLoading: false, episodes: ONE_EPISODE });
    expect(screen.queryByRole('button', { name: /^Mark / })).toBeNull();
  });

  test('falls back to clipboard when navigator.share rejects with null', async () => {
    const originalShare = navigator.share;
    const originalClipboard = navigator.clipboard;
    const writeText = jest.fn().mockResolvedValue(undefined);
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown): void => {
      unhandled.push(reason);
    };

    process.on('unhandledRejection', onUnhandled);
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: jest.fn().mockRejectedValue(null),
    });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    try {
      renderView({ isLoading: false, episodes: ONE_EPISODE });
      fireEvent.click(screen.getByRole('button', { name: /Share/ }));

      await waitFor(() => {
        expect(writeText).toHaveBeenCalledWith(window.location.href);
        expect(screen.getByText('Link copied')).toBeInTheDocument();
      });
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(unhandled).toEqual([]);
    } finally {
      process.off('unhandledRejection', onUnhandled);
      Object.defineProperty(navigator, 'share', { configurable: true, value: originalShare });
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: originalClipboard,
      });
    }
  });

  test('ignores a stale share completion after switching to another podcast', async () => {
    const originalShare = navigator.share;
    const originalClipboard = navigator.clipboard;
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
      const { rerender } = render(
        <PodcastView
          feed={FEED}
          details={EMPTY_FEED_DETAILS}
          episodes={ONE_EPISODE}
          isLoading={false}
          isFavorite={false}
          onBack={jest.fn()}
          onToggleFavorite={jest.fn()}
          onPlay={jest.fn()}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: /Share/ }));

      rerender(
        <PodcastView
          feed={{ ...FEED, collectionName: 'Second Show', feedUrl: 'https://example.com/two.xml' }}
          details={EMPTY_FEED_DETAILS}
          episodes={ONE_EPISODE}
          isLoading={false}
          isFavorite={false}
          onBack={jest.fn()}
          onToggleFavorite={jest.fn()}
          onPlay={jest.fn()}
        />
      );

      await act(async () => {
        resolveCopy();
        await Promise.resolve();
      });

      expect(screen.queryByText('Link copied')).toBeNull();
    } finally {
      Object.defineProperty(navigator, 'share', { configurable: true, value: originalShare });
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: originalClipboard,
      });
    }
  });
});
