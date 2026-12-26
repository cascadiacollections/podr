import { signal } from '@preact/signals';
import { act, renderHook, waitFor } from '@testing-library/preact';

import { IFeed } from '../../utils/AppContext';
import { HN_COLLECTION_SLUG, ICollectionSlug } from '../appModel';
import { usePodcastNavigation } from '../usePodcastNavigation';

const FEED: IFeed = {
  collectionName: 'Example Show',
  feedUrl: 'https://example.com/feed.rss',
  artworkUrl100: 'https://example.com/100.jpg',
  artworkUrl600: 'https://example.com/600.jpg',
};

describe('usePodcastNavigation', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('does not push a duplicate history entry when reopening the active collection', async () => {
    const feeds = signal<ReadonlyArray<IFeed>>([]);
    const selectedFeed = signal<IFeed | null>(null);
    const selectedCollection = signal<ICollectionSlug | null>(null);
    const browseScrollRef = { current: 0 };
    const pushStateSpy = jest.spyOn(window.history, 'pushState');

    const { result } = renderHook(() =>
      usePodcastNavigation(feeds, selectedFeed, selectedCollection, browseScrollRef)
    );

    await act(() => {
      result.current.openCollection(HN_COLLECTION_SLUG);
    });
    expect(selectedCollection.value).toBe(HN_COLLECTION_SLUG);
    expect(pushStateSpy).toHaveBeenCalledTimes(1);

    // Clicking the footer link while already on the collection must not stack
    // a duplicate history entry that traps the Back button on the collection.
    await act(() => {
      result.current.openCollection(HN_COLLECTION_SLUG);
    });
    expect(pushStateSpy).toHaveBeenCalledTimes(1);

    await act(() => {
      result.current.closeCollection();
    });

    await waitFor(() => {
      expect(selectedCollection.value).toBeNull();
    });
    expect(window.location.search).toBe('');
  });

  it('keeps a direct-linked collection closable after reopening the same collection', async () => {
    window.history.replaceState(null, '', '/?collection=hn');
    const feeds = signal<ReadonlyArray<IFeed>>([]);
    const selectedFeed = signal<IFeed | null>(null);
    const selectedCollection = signal<ICollectionSlug | null>(null);
    const browseScrollRef = { current: 0 };
    const pushStateSpy = jest.spyOn(window.history, 'pushState');

    const { result } = renderHook(() =>
      usePodcastNavigation(feeds, selectedFeed, selectedCollection, browseScrollRef)
    );

    expect(selectedCollection.value).toBe(HN_COLLECTION_SLUG);

    await act(() => {
      result.current.openCollection(HN_COLLECTION_SLUG);
    });
    expect(pushStateSpy).not.toHaveBeenCalled();

    await act(() => {
      result.current.closeCollection();
    });
    expect(selectedCollection.value).toBeNull();
    expect(window.location.search).toBe('');
  });

  it('keeps the open podcast on a stateless popstate when ?feed= is still in the URL', async () => {
    const feeds = signal<ReadonlyArray<IFeed>>([FEED]);
    const selectedFeed = signal<IFeed | null>(null);
    const selectedCollection = signal<ICollectionSlug | null>(null);
    const browseScrollRef = { current: 0 };

    const { result } = renderHook(() =>
      usePodcastNavigation(feeds, selectedFeed, selectedCollection, browseScrollRef)
    );

    await act(() => {
      result.current.openPodcast(FEED);
    });
    expect(selectedFeed.value).toEqual(FEED);

    // A fragment navigation or stateless history entry keeps ?feed= in the URL
    // while dispatching popstate with state === null.
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${window.location.search}#top`
    );
    await act(() => {
      window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
    });

    expect(selectedFeed.value).toEqual(FEED);

    // Returning to a URL without ?feed= still closes the podcast back to browse.
    window.history.replaceState(null, '', '/');
    await act(() => {
      window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
    });

    expect(selectedFeed.value).toBeNull();
  });

  it('scrolls to the top when leaving a podcast to browse for search results', async () => {
    const feeds = signal<ReadonlyArray<IFeed>>([FEED]);
    const selectedFeed = signal<IFeed | null>(null);
    const selectedCollection = signal<ICollectionSlug | null>(null);
    const browseScrollRef = { current: 0 };
    const scrollToSpy = jest.spyOn(window, 'scrollTo').mockImplementation(() => undefined);

    Object.defineProperty(window, 'scrollY', { value: 900, configurable: true });

    try {
      const { result } = renderHook(() =>
        usePodcastNavigation(feeds, selectedFeed, selectedCollection, browseScrollRef)
      );

      await act(() => {
        result.current.openPodcast(FEED);
      });
      expect(browseScrollRef.current).toBe(900);
      scrollToSpy.mockClear();

      await act(() => {
        result.current.leaveToBrowse();
      });

      await waitFor(() => {
        expect(selectedFeed.value).toBeNull();
      });
      expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, behavior: 'auto' });
    } finally {
      Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
    }
  });
});
