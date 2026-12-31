import { signal } from '@preact/signals';
import { JSX } from 'preact';
import { lazy, Suspense } from 'preact/compat';
import { useCallback, useEffect, useMemo, useRef } from 'preact/hooks';

import { PodrQueryProvider } from '../query/QueryProvider';
import {
  FEED_ERROR_MESSAGE,
  feedDataMatches,
  presentFeed,
  usePodcastFeedQuery,
} from '../query/usePodcastFeedQuery';
import { usePodcastSearchQuery, useSearchTerm } from '../query/usePodcastSearchQuery';
import { useTopPodcastsQuery } from '../query/useTopPodcastsQuery';
import { APP_CONFIG, createAppState, EMPTY_ARRAY, IFeed, ITopPodcast } from '../utils/AppContext';
import { EMPTY_FEED_DETAILS } from '../utils/feed';
import { parseStoredFeeds, readErrorMessage } from '../utils/helpers';
import { isConstrainedConnection, useOnlineStatus } from '../utils/network';
import { readStoredJson } from '../utils/storage';
import {
  describeSearchStatus,
  HN_COLLECTION_SLUG,
  ICollectionSlug,
  OFFLINE_MESSAGE,
  parseResultsFeed,
  toFeed,
} from './appModel';
import { BrowseView } from './BrowseView';
import { currentFeedUrl } from './feedMoves';
import { HN_CURATED_SHOW_COUNT, HnPromoBanner } from './HnPromoBanner';
import { INowPlaying, PlayerBar } from './PlayerBar';
import { PodcastView } from './PodcastView';
import { PromoBanner } from './PromoBanner';
import { IFeedItem, QueueAction } from './Result';
import { Search } from './Search';
import { SiteFooter } from './SiteFooter';
import { IQueuedEpisode } from './upNext';
import { useAudioHealth } from './useAudioHealth';
import { toPlayableEpisode, useEpisodePlayer } from './useEpisodePlayer';
import { useMediaSession } from './useMediaSession';
import { usePlaybackSpeed } from './usePlaybackSpeed';
import { usePlayerShortcuts } from './usePlayerShortcuts';
import { usePodcastLibrary } from './usePodcastLibrary';
import { usePodcastNavigation } from './usePodcastNavigation';
import { useResumePosition } from './useResumePosition';
import { useSleepTimer } from './useSleepTimer';
import { useStoredSignal } from './useStoredSignal';
import { useUpNext } from './useUpNext';

const NO_EPISODES = EMPTY_ARRAY;
const HnCuratedPage = lazy(() => import('./HnCuratedPage'));

const HN_COLLECTION_FALLBACK = (
  <div className="loading-container">
    <span className="loading-spinner" aria-hidden="true" />
    <span>Loading Hacker News list…</span>
  </div>
);

export const App = (): JSX.Element => (
  <PodrQueryProvider>
    <AppShell />
  </PodrQueryProvider>
);

const AppShell = (): JSX.Element => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const browseScrollRef = useRef(0);
  const documentTitleRef = useRef(document.title);
  const isOnline = useOnlineStatus();

  const { query, favorited, feeds } = useMemo(
    () =>
      createAppState({
        favorited: signal(
          new Set(parseStoredFeeds(readStoredJson(APP_CONFIG.LOCAL_STORAGE.FEEDS_KEY, [])))
        ),
      }),
    []
  );

  const { selectedFeed, selectedCollection, nowPlaying, lastOpenedUrl } = useMemo(
    () => ({
      selectedFeed: signal<IFeed | null>(null),
      selectedCollection: signal<ICollectionSlug | null>(null),
      nowPlaying: signal<INowPlaying | undefined>(undefined),
      lastOpenedUrl: signal(
        parseResultsFeed(readStoredJson(APP_CONFIG.LOCAL_STORAGE.RESULTS_FEED_KEY, null)).feedUrl
      ),
    }),
    []
  );

  // Asking for less data is the cheapest optimization available on a metered link
  const preferSmallArtwork = useMemo(() => isConstrainedConnection(), []);

  useStoredSignal(APP_CONFIG.LOCAL_STORAGE.FEEDS_KEY, feeds);

  const topQuery = useTopPodcastsQuery(preferSmallArtwork);
  const { openPodcast, closePodcast, openCollection, closeCollection, leaveToBrowse } =
    usePodcastNavigation(feeds, selectedFeed, selectedCollection, browseScrollRef);
  const { term: searchTerm, submit: submitSearch } = useSearchTerm(query);
  const searchQuery = usePodcastSearchQuery(searchTerm);
  const feedQuery = usePodcastFeedQuery(selectedFeed, favorited, lastOpenedUrl);
  const onPlayEpisode = useEpisodePlayer(audioRef, selectedFeed, nowPlaying, videoRef);
  const toggleFavorite = usePodcastLibrary(favorited);

  const openHnCollection = useCallback(() => openCollection(HN_COLLECTION_SLUG), [openCollection]);

  // Results are listed on the browse view, so a search leaves the podcast or collection
  const onSearchFromAnyView = useCallback(
    (searchQueryText: string) => {
      if (searchQueryText && (selectedFeed.value || selectedCollection.value)) {
        leaveToBrowse();
      }

      submitSearch(searchQueryText);
    },
    [leaveToBrowse, selectedCollection, selectedFeed, submitSearch]
  );

  const toggleSelectedFavorite = useCallback(() => {
    const feed = selectedFeed.value;

    if (feed) {
      toggleFavorite(feed);
    }
  }, [selectedFeed, toggleFavorite]);

  const favoriteUrls = useMemo(
    () => new Set(feeds.value.map((feed: IFeed) => feed.feedUrl)),
    [feeds.value]
  );

  const selected = selectedFeed.value;
  const activeCollection = selectedCollection.value;
  const feedData = feedQuery.data;
  const feedReady = Boolean(selected && feedData && feedDataMatches(selected, feedData));
  const viewFeed = feedReady && selected && feedData ? presentFeed(selected, feedData) : selected;
  const details = feedReady && feedData ? feedData.details : EMPTY_FEED_DETAILS;
  const episodes = feedReady && feedData ? feedData.episodes : NO_EPISODES;
  const playing = nowPlaying.value;
  const mediaRef = playing?.isVideo ? videoRef : audioRef;

  // The lock screen and notification controls, and Space, the arrows, < and >
  // Each podcast keeps its own speed
  const playbackSpeed = usePlaybackSpeed(
    mediaRef,
    playing?.feedUrl ?? '',
    playing?.podcastName ?? ''
  );
  const sleepTimer = useSleepTimer(mediaRef);
  // An episode that errors, or never starts, says so in the bar
  const mediaHealth = useAudioHealth(mediaRef, playing);
  usePlayerShortcuts(mediaRef, Boolean(playing), playbackSpeed.step);
  // Where this podcast's episodes were left and which were played, for their rows
  const progress = useResumePosition(mediaRef, playing, selected?.feedUrl ?? '');
  // After useResumePosition: an episode's end is marked before the next one loads
  const upNext = useUpNext(audioRef, nowPlaying, sleepTimer.holdsEpisodeEnd, videoRef);
  const hasUpNext = upNext.queue.length > 0;
  useMediaSession(mediaRef, playing, hasUpNext ? upNext.skipToNext : undefined);

  const selectedFeedUrl = selected?.feedUrl ?? '';
  const queuedGuids = useMemo(
    () =>
      new Set(
        upNext.queue
          .filter((entry: IQueuedEpisode) => entry.feedUrl === selectedFeedUrl)
          .map((entry: IQueuedEpisode) => entry.guid)
      ),
    [selectedFeedUrl, upNext.queue]
  );

  const { enqueue, remove: removeQueued } = upNext;
  const onQueueEpisode = useCallback(
    (item: IFeedItem, action: QueueAction) => {
      const episode = toPlayableEpisode(item, selectedFeed.value);

      if (!episode) {
        return;
      }

      if (action === 'remove') {
        removeQueued(episode.key);
      } else {
        enqueue(episode, action);
      }
    },
    [enqueue, removeQueued, selectedFeed]
  );

  // Guids repeat across podcasts, so the row is highlighted only in the show it came from
  const currentGuid =
    playing && selected && currentFeedUrl(playing.feedUrl) === selected.feedUrl
      ? playing.guid
      : undefined;
  const selectedName = viewFeed ? details.title || viewFeed.collectionName : '';

  const playerUpNext = useMemo(
    () => ({
      queue: upNext.queue,
      onPlayNow: upNext.playNow,
      onRemove: upNext.remove,
      onMove: upNext.move,
      onClear: upNext.clear,
      onPlayFirst: upNext.skipToNext,
    }),
    [upNext.clear, upNext.move, upNext.playNow, upNext.queue, upNext.remove, upNext.skipToNext]
  );

  useEffect(() => {
    const browseTitle = documentTitleRef.current;

    if (selectedName) {
      document.title = `${selectedName} · Podr`;
    } else if (activeCollection === HN_COLLECTION_SLUG) {
      document.title = 'Best Podcasts of 2026 (Hacker News) · Podr';
    } else {
      document.title = browseTitle;
    }
  }, [activeCollection, selectedName]);

  const openedUrl = lastOpenedUrl.value;
  const isSelectedFavorite = viewFeed
    ? favoriteUrls.has(viewFeed.feedUrl) || (selected ? favoriteUrls.has(selected.feedUrl) : false)
    : false;
  const topFeeds = useMemo(
    () => (topQuery.data ?? []).map((podcast: ITopPodcast) => toFeed(podcast, preferSmallArtwork)),
    [preferSmallArtwork, topQuery.data]
  );

  const searchTermActive = searchTerm.trim().length >= APP_CONFIG.SEARCH.MIN_QUERY_LENGTH;
  const searchFeeds = searchTermActive ? (searchQuery.data?.feeds ?? []) : [];
  const searchHeading = searchQuery.data?.term ?? searchTerm.trim();
  const searchStatus = describeSearchStatus({
    active: searchTermActive,
    fetching: searchQuery.isFetching,
    failed: searchQuery.isError,
    term: searchHeading,
    count: searchQuery.data?.feeds.length,
  });
  const feedError = feedQuery.isError
    ? isOnline
      ? { message: FEED_ERROR_MESSAGE, reason: readErrorMessage(feedQuery.error) }
      : { message: OFFLINE_MESSAGE }
    : undefined;

  return (
    <div>
      <header className="app-bar">
        {/* The view supplies the page h1. The brand is a home link, as on the privacy page. */}
        <p className="app-brand-heading">
          <a className="app-brand" href="/">
            <span className="app-brand__mark" aria-hidden="true">
              🎧
            </span>
            <span>Podr</span>
          </a>
        </p>
        <Search
          onSearch={onSearchFromAnyView}
          querySignal={query}
          isLoading={searchTermActive && searchQuery.isFetching}
        />
        {/* Always mounted, so screen readers register it before it speaks */}
        {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- live region, not an <output> result */}
        <p className="visually-hidden" role="status">
          {searchStatus}
        </p>
      </header>

      <main className="app-main">
        {!isOnline ? (
          <>
            {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- live region, not an <output> result */}
            <p className="notice notice--offline" role="status">
              {OFFLINE_MESSAGE}
            </p>
          </>
        ) : null}

        <PromoBanner />

        {!viewFeed && !activeCollection ? (
          <HnPromoBanner showCount={HN_CURATED_SHOW_COUNT} onOpen={openHnCollection} />
        ) : null}

        {viewFeed ? (
          <PodcastView
            feed={viewFeed}
            details={details}
            episodes={episodes}
            isLoading={feedQuery.isFetching}
            isFavorite={isSelectedFavorite}
            error={feedError}
            currentGuid={currentGuid}
            backLabel={activeCollection === HN_COLLECTION_SLUG ? 'HN 2026 list' : 'Podcasts'}
            resumePositions={progress.positions}
            played={progress.played}
            onSetPlayed={progress.setPlayed}
            queued={queuedGuids}
            onQueue={onQueueEpisode}
            onBack={closePodcast}
            onToggleFavorite={toggleSelectedFavorite}
            onPlay={onPlayEpisode}
          />
        ) : activeCollection === HN_COLLECTION_SLUG ? (
          <Suspense fallback={HN_COLLECTION_FALLBACK}>
            <HnCuratedPage
              favoriteUrls={favoriteUrls}
              lastOpenedUrl={openedUrl}
              onBack={closeCollection}
              onOpen={openPodcast}
              onToggleFavorite={toggleFavorite}
            />
          </Suspense>
        ) : (
          <BrowseView
            feeds={feeds.value}
            topFeeds={topFeeds}
            searchResults={searchFeeds}
            query={searchHeading}
            favoriteUrls={favoriteUrls}
            lastOpenedUrl={openedUrl}
            onOpen={openPodcast}
            onToggleFavorite={toggleFavorite}
          />
        )}
      </main>

      <SiteFooter onOpenHnCollection={openHnCollection} />

      {/* Outside the player bar, which is hidden until something is loaded or
          queued, so the first "Added to the queue" is still heard */}
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- live region, not an <output> result */}
      <p className="visually-hidden" role="status">
        {upNext.announcement}
      </p>

      <PlayerBar
        audioRef={audioRef}
        videoRef={videoRef}
        nowPlaying={playing}
        speed={playbackSpeed.speed}
        onCycleSpeed={playbackSpeed.cycle}
        speedAnnouncement={playbackSpeed.announcement}
        sleepChoice={sleepTimer.choice}
        sleepMinutesLeft={sleepTimer.minutesLeft}
        onChooseSleep={sleepTimer.choose}
        sleepAnnouncement={sleepTimer.announcement}
        upNext={playerUpNext}
        problem={mediaHealth.problem}
        onRetry={mediaHealth.retry}
      />
    </div>
  );
};
