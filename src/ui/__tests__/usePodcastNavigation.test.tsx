import { signal } from '@preact/signals';
import { act, render } from '@testing-library/preact';

import { IFeed } from '../../utils/AppContext';
import { HN_COLLECTION_SLUG, ICollectionSlug } from '../appModel';
import { IPodcastNavigation, usePodcastNavigation } from '../usePodcastNavigation';

describe('usePodcastNavigation', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
  });

  function setup(initialFeeds: ReadonlyArray<IFeed> = []) {
    const feeds = signal<ReadonlyArray<IFeed>>(initialFeeds);
    const selectedFeed = signal<IFeed | null>(null);
    const selectedCollection = signal<ICollectionSlug | null>(null);
    const browseScrollRef = { current: 0 };
    let nav!: IPodcastNavigation;

    function Harness() {
      nav = usePodcastNavigation(feeds, selectedFeed, selectedCollection, browseScrollRef);
      return null;
    }

    render(<Harness />);
    return { feeds, selectedFeed, selectedCollection, nav };
  }

  test('does not push duplicate history entries when opening the already-active collection', () => {
    const pushStateSpy = jest.spyOn(window.history, 'pushState');
    const { selectedCollection, nav } = setup();

    act(() => {
      nav.openCollection(HN_COLLECTION_SLUG);
    });
    expect(selectedCollection.value).toBe(HN_COLLECTION_SLUG);
    expect(pushStateSpy).toHaveBeenCalledTimes(1);

    // Re-opening the same collection (e.g. clicking the footer link while already on it)
    // must not stack a duplicate entry that would trap the back button on the collection.
    act(() => {
      nav.openCollection(HN_COLLECTION_SLUG);
    });
    expect(pushStateSpy).toHaveBeenCalledTimes(1);
    expect(selectedCollection.value).toBe(HN_COLLECTION_SLUG);

    pushStateSpy.mockRestore();
  });

  test('restores ?feed= on popstate when history state has no podrFeed', () => {
    const feed: IFeed = {
      collectionName: 'Example Show',
      feedUrl: 'https://example.com/feed.rss',
      artworkUrl100: 'https://example.com/100.jpg',
      artworkUrl600: 'https://example.com/600.jpg',
    };
    const { selectedFeed } = setup([feed]);

    window.history.replaceState(null, '', '/?feed=https%3A%2F%2Fexample.com%2Ffeed.rss');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
    });

    expect(selectedFeed.value).toEqual(feed);
  });
});
