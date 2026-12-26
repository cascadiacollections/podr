import { FunctionComponent } from 'preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';

import { IFeed } from '../utils/AppContext';
import { IFeedDetails } from '../utils/feed';
import { toSecureHttpUrl } from '../utils/helpers';
import { Artwork } from './Artwork';
import { List } from './List';
import { episodeTitle, IFeedItem, QueueAction } from './Result';

/**
 * Artwork shown at 160px, so the 600px source covers high-density displays
 */
const HERO_ARTWORK_SIZE = 160 as const;

/**
 * How long "Link copied" stays on the share button
 */
const COPIED_CONFIRMATION_MS = 2000;

type ShareState = 'idle' | 'copied' | 'failed';

/**
 * Hands the podcast's link to the platform share sheet where there is one,
 * and to the clipboard otherwise
 * @returns What happened, for the button to report
 */
const sharePodcast = async (title: string, url: string): Promise<ShareState> => {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, url });
      return 'idle';
    } catch (error: unknown) {
      // Dismissing the share sheet is a choice, not a failure
      if ((error as { readonly name?: unknown } | null)?.name === 'AbortError') {
        return 'idle';
      }
    }
  }

  try {
    await navigator.clipboard.writeText(url);
    return 'copied';
  } catch {
    return 'failed';
  }
};

export interface IPodcastViewProps {
  readonly feed: IFeed;
  /** What the feed says about itself; empty until the feed has loaded once */
  readonly details: IFeedDetails;
  readonly episodes: ReadonlyArray<IFeedItem>;
  readonly isLoading: boolean;
  readonly isFavorite: boolean;
  /** Shown above the episodes when the latest fetch failed */
  readonly error?: { readonly message: string; readonly reason?: string };
  /** The episode loaded in the player, highlighted in the list */
  readonly currentGuid?: string;
  /** Label for the back button; defaults to "Podcasts". */
  readonly backLabel?: string;
  /** Where episodes were left, in seconds by guid */
  readonly resumePositions?: ReadonlyMap<string, number>;
  /** The guids of episodes finished or marked as played */
  readonly played?: ReadonlySet<string>;
  /** Marks an episode as played or unplayed, by guid; without it rows have no such button */
  readonly onSetPlayed?: (guid: string, played: boolean) => void;
  /** The guids of this podcast's episodes in the up-next queue */
  readonly queued?: ReadonlySet<string>;
  /** Queues an episode or takes it out; without it rows have no queue menu */
  readonly onQueue?: (item: IFeedItem, action: QueueAction) => void;
  readonly onBack: () => void;
  readonly onToggleFavorite: () => void;
  readonly onPlay: (item: IFeedItem) => void;
}

/**
 * One podcast on its own page: who makes it, what it is about, and its episodes.
 *
 * This used to be a panel under the browse grids, which left a long episode
 * list with nothing nearby saying whose episodes they were. Giving the podcast
 * the whole view keeps its name and artwork in sight of the list.
 */
export const PodcastView: FunctionComponent<IPodcastViewProps> = ({
  feed,
  details,
  episodes,
  isLoading,
  isFavorite,
  error,
  currentGuid,
  backLabel = 'Podcasts',
  resumePositions,
  played,
  onSetPlayed,
  queued,
  onQueue,
  onBack,
  onToggleFavorite,
  onPlay,
}: IPodcastViewProps) => {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const shareRequestRef = useRef(0);
  const [shareState, setShareState] = useState<ShareState>('idle');
  // Said when an episode is marked, since the ✓ only changes colour
  const [playedAnnouncement, setPlayedAnnouncement] = useState('');

  const handleTogglePlayed = useCallback(
    (item: IFeedItem, isPlayed: boolean) => {
      onSetPlayed?.(item.guid, isPlayed);
      setPlayedAnnouncement(
        `Marked ${episodeTitle(item.title)} as ${isPlayed ? 'played' : 'unplayed'}`
      );
    },
    [onSetPlayed]
  );

  // A new page deserves a new reading position: move focus to its heading so
  // keyboard and screen reader users start at the podcast, not the old grid
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [feed.feedUrl]);

  // The feed's own title is the podcast's name without the publisher appended,
  // which top-chart entries carry
  // A podcast opened from a link has no name until its feed answers
  const name = details.title || feed.collectionName || (isLoading ? 'Loading podcast…' : 'Podcast');
  const author = details.author || feed.artistName || '';
  const episodeCount = episodes.length;
  const artwork = toSecureHttpUrl(feed.artworkUrl600) || toSecureHttpUrl(feed.artworkUrl100);

  const handleShare = useCallback(() => {
    const requestId = ++shareRequestRef.current;
    // The address bar already carries the podcast, via ?feed=
    void sharePodcast(name, window.location.href).then((nextState: ShareState) => {
      if (shareRequestRef.current === requestId) {
        setShareState(nextState);
      }
    });
  }, [name]);

  useEffect(() => {
    if (shareState === 'idle') {
      return undefined;
    }

    const timer = window.setTimeout(() => setShareState('idle'), COPIED_CONFIRMATION_MS);
    return () => window.clearTimeout(timer);
  }, [shareState]);

  // A new podcast starts without the last one's confirmations
  useEffect(() => {
    shareRequestRef.current += 1;
    setShareState('idle');
    setPlayedAnnouncement('');

    return () => {
      shareRequestRef.current += 1;
    };
  }, [feed.feedUrl]);

  return (
    <article className="podcast-view" aria-labelledby="podcast-heading">
      <button type="button" className="back-button" onClick={onBack}>
        <span aria-hidden="true">←</span> {backLabel}
      </button>

      <header className="podcast-hero">
        <Artwork
          className="podcast-hero__artwork"
          src={artwork}
          width={HERO_ARTWORK_SIZE}
          height={HERO_ARTWORK_SIZE}
          lazy={false}
        />
        <div className="podcast-hero__text">
          <h1 className="podcast-hero__title" id="podcast-heading" ref={headingRef} tabIndex={-1}>
            {name}
          </h1>
          {author ? <p className="podcast-hero__author">{author}</p> : null}
          {details.description ? (
            <p className="podcast-hero__description">{details.description}</p>
          ) : null}
          <div className="podcast-hero__actions">
            <button
              type="button"
              className={isFavorite ? 'pill-button pill-button--active' : 'pill-button'}
              onClick={onToggleFavorite}
            >
              {/* The name starts with the visible words, so "click Add to library"
                  works by voice (WCAG 2.5.3); the podcast is the page heading */}
              <span aria-hidden="true">{isFavorite ? '★' : '☆'}</span>
              {isFavorite ? ' In your library' : ' Add to library'}
              {isFavorite ? <span className="visually-hidden">, press to remove</span> : null}
            </button>
            <button type="button" className="pill-button" onClick={handleShare}>
              <span aria-hidden="true">↗</span> Share
            </button>
            {/* Announced without moving focus, and kept out of the button's name */}
            {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- live region, not an <output> result */}
            <span className="podcast-hero__status" role="status">
              {shareState === 'copied'
                ? 'Link copied'
                : shareState === 'failed'
                  ? 'Could not copy the link'
                  : ''}
            </span>
          </div>
        </div>
      </header>

      {error ? (
        <p className="notice notice--error" role="alert">
          <span>{error.message}</span>
          {error.reason ? <span className="notice__reason">{error.reason}</span> : null}
        </p>
      ) : null}

      <section className="section" aria-labelledby="episodes-heading">
        <div className="section__header">
          <h2 className="section__title" id="episodes-heading">
            Episodes
          </h2>
          {isLoading && episodeCount > 0 ? (
            <span className="section__count">Refreshing…</span>
          ) : episodeCount > 0 ? (
            <span className="section__count">{episodeCount}</span>
          ) : null}
        </div>
        {/* The spinner text sits inside the list's aria-busy region and is
            inserted already filled, so neither reliably reaches a screen
            reader. This region is always mounted and outside the busy one. */}
        {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- live region, not an <output> result */}
        <p className="visually-hidden" role="status">
          {isLoading ? (episodeCount > 0 ? 'Refreshing episodes…' : 'Loading episodes…') : ''}
        </p>
        {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- live region, not an <output> result */}
        <p className="visually-hidden" role="status">
          {playedAnnouncement}
        </p>
        <List
          results={episodes}
          onClick={onPlay}
          isLoading={isLoading}
          currentGuid={currentGuid}
          resumePositions={resumePositions}
          played={played}
          onTogglePlayed={onSetPlayed ? handleTogglePlayed : undefined}
          queued={queued}
          onQueue={onQueue}
          resetKey={feed.feedUrl}
        />
      </section>
    </article>
  );
};
