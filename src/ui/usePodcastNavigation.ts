import { Signal } from '@preact/signals';
import { useCallback, useEffect, useRef } from 'preact/hooks';

import { IFeed } from '../utils/AppContext';
import {
  getCollectionUrl,
  getHistoryCollection,
  getHistoryFeed,
  getLinkedCollection,
  getLinkedFeedUrl,
  getPageUrl,
  ICollectionSlug,
  IPodcastHistoryState,
  scrollToPosition,
} from './appModel';

export interface IPodcastNavigation {
  readonly openPodcast: (feed: IFeed) => void;
  readonly closePodcast: () => void;
  readonly openCollection: (slug: ICollectionSlug) => void;
  readonly closeCollection: () => void;
  readonly leaveToBrowse: () => void;
  readonly showBrowse: () => void;
}

/**
 * Moves between the browse grid, curated collections (`?collection=`), and one
 * podcast (`?feed=`), using the browser history so Back, Forward, reload, and
 * shared links all land in the same place. Opening a podcast from a collection
 * keeps `?collection=` in the URL so Back returns to the collection.
 */
export const usePodcastNavigation = (
  feeds: Signal<ReadonlyArray<IFeed>>,
  selectedFeed: Signal<IFeed | null>,
  selectedCollection: Signal<ICollectionSlug | null>,
  browseScrollRef: { current: number }
): IPodcastNavigation => {
  // Back, Forward, and `?feed=`/`?collection=` links assign signal `.value`s.
  // The compiler treats hook arguments as immutable.
  'use no memo';

  const collectionScrollRef = useRef(0);

  const showBrowse = useCallback(() => {
    selectedFeed.value = null;
    selectedCollection.value = null;
    scrollToPosition(browseScrollRef.current);
  }, [browseScrollRef, selectedCollection, selectedFeed]);

  const openCollection = useCallback(
    (slug: ICollectionSlug) => {
      if (!selectedFeed.value && selectedCollection.value === slug) {
        scrollToPosition(0);
        return;
      }

      if (!selectedFeed.value && !selectedCollection.value) {
        browseScrollRef.current = window.scrollY;
      }

      window.history.pushState(
        { podrCollection: slug, podrPushed: true } satisfies IPodcastHistoryState,
        '',
        getCollectionUrl(slug)
      );

      selectedFeed.value = null;
      selectedCollection.value = slug;
      scrollToPosition(0);
    },
    [browseScrollRef, selectedCollection, selectedFeed]
  );

  const closeCollection = useCallback(() => {
    const state = window.history.state as IPodcastHistoryState | null;

    if (state?.podrPushed && getHistoryCollection(state) && !getHistoryFeed(state)) {
      // popstate below finishes the job, exactly as the browser's Back would
      window.history.back();
    } else {
      window.history.replaceState(null, '', getCollectionUrl(null));
      showBrowse();
    }
  }, [showBrowse]);

  const openPodcast = useCallback(
    (feed: IFeed) => {
      const collection = selectedCollection.value;

      if (collection) {
        collectionScrollRef.current = window.scrollY;
      } else {
        browseScrollRef.current = window.scrollY;
      }

      const nextState: IPodcastHistoryState = collection
        ? { podrFeed: feed, podrCollection: collection, podrPushed: true }
        : { podrFeed: feed, podrPushed: true };

      window.history.pushState(nextState, '', getPageUrl(feed.feedUrl));

      selectedFeed.value = feed;
      scrollToPosition(0);
    },
    [browseScrollRef, selectedCollection, selectedFeed]
  );

  const closePodcast = useCallback(() => {
    const state = window.history.state as IPodcastHistoryState | null;

    if (state?.podrPushed) {
      // popstate below finishes the job, exactly as the browser's Back would
      window.history.back();
    } else {
      const collection = selectedCollection.value;
      const nextState: IPodcastHistoryState | null = collection
        ? { podrCollection: collection }
        : null;

      window.history.replaceState(nextState, '', getPageUrl());
      selectedFeed.value = null;
      scrollToPosition(collection ? collectionScrollRef.current : browseScrollRef.current);
    }
  }, [browseScrollRef, selectedCollection, selectedFeed]);

  const leaveToBrowse = useCallback(() => {
    if (selectedFeed.value && !selectedCollection.value) {
      browseScrollRef.current = 0;
      closePodcast();
      return;
    }

    if (selectedCollection.value || selectedFeed.value) {
      window.history.replaceState(null, '', getCollectionUrl(null));
      selectedFeed.value = null;
      selectedCollection.value = null;
      scrollToPosition(0);
    }
  }, [browseScrollRef, closePodcast, selectedCollection, selectedFeed]);

  useEffect(() => {
    const resolveLinkedFeed = (feedUrl: string): IFeed =>
      selectedFeed.value?.feedUrl === feedUrl
        ? selectedFeed.value
        : (feeds.value.find((feed: IFeed) => feed.feedUrl === feedUrl) ?? {
            collectionName: '',
            feedUrl,
            artworkUrl100: '',
            artworkUrl600: '',
          });

    const restoredFeed = getHistoryFeed(window.history.state);
    const restoredCollection = getHistoryCollection(window.history.state);
    const linkedFeedUrl = restoredFeed ? null : getLinkedFeedUrl();
    const linkedCollection = restoredCollection ?? getLinkedCollection();

    if (restoredFeed) {
      selectedCollection.value = linkedCollection;
      selectedFeed.value = restoredFeed;
    } else if (linkedFeedUrl) {
      const linked = resolveLinkedFeed(linkedFeedUrl);

      const initialState: IPodcastHistoryState = linkedCollection
        ? { podrFeed: linked, podrCollection: linkedCollection }
        : { podrFeed: linked };

      window.history.replaceState(initialState, '');
      selectedCollection.value = linkedCollection;
      selectedFeed.value = linked;
    } else if (linkedCollection) {
      window.history.replaceState(
        { podrCollection: linkedCollection } satisfies IPodcastHistoryState,
        ''
      );
      selectedCollection.value = linkedCollection;
    }

    const onPopState = (event: PopStateEvent): void => {
      const stateFeed = getHistoryFeed(event.state);
      const urlFeed = stateFeed ? null : getLinkedFeedUrl();
      const feed = stateFeed ?? (urlFeed ? resolveLinkedFeed(urlFeed) : null);
      const collection = getHistoryCollection(event.state) ?? getLinkedCollection();

      if (feed) {
        const sameView = selectedFeed.value === feed && selectedCollection.value === collection;
        selectedCollection.value = collection;
        selectedFeed.value = feed;
        if (!sameView) {
          scrollToPosition(0);
        }
      } else if (collection) {
        selectedFeed.value = null;
        selectedCollection.value = collection;
        scrollToPosition(collectionScrollRef.current);
      } else {
        showBrowse();
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [feeds, selectedCollection, selectedFeed, showBrowse]);

  return { openPodcast, closePodcast, openCollection, closeCollection, leaveToBrowse, showBrowse };
};
