import { FunctionComponent } from 'preact';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';

import { IHnCuratedCollection, IHnCuratedPodcast } from '../data/hnPodcasts';
import { IFeed } from '../utils/AppContext';
import { downloadOpml } from '../utils/opml';
import { Artwork } from './Artwork';

const CARD_ARTWORK_SIZE = 88 as const;
const EAGER_ARTWORK_COUNT = 4;
const STATUS_CONFIRMATION_MS = 2200;
const ALL_CATEGORIES = 'All' as const;

type ShareState = 'idle' | 'copied' | 'failed';

const shareCollection = async (title: string, url: string): Promise<ShareState> => {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, url });
      return 'idle';
    } catch (error: unknown) {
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

function hnCommentUrl(commentId: number): string {
  return `https://news.ycombinator.com/item?id=${commentId}`;
}

export interface IHnCuratedViewProps {
  readonly collection: IHnCuratedCollection;
  readonly favoriteUrls: ReadonlySet<string>;
  readonly lastOpenedUrl: string;
  readonly onBack: () => void;
  readonly onOpen: (feed: IFeed) => void;
  readonly onToggleFavorite: (feed: IFeed) => void;
}

interface IHnCuratedCardProps {
  readonly podcast: IHnCuratedPodcast;
  readonly rank: number;
  readonly isFavorite: boolean;
  readonly isCurrent: boolean;
  readonly lazy: boolean;
  readonly onOpen: (feed: IFeed) => void;
  readonly onToggleFavorite: (feed: IFeed) => void;
}

const HnCuratedCard: FunctionComponent<IHnCuratedCardProps> = ({
  podcast,
  rank,
  isFavorite,
  isCurrent,
  lazy,
  onOpen,
  onToggleFavorite,
}: IHnCuratedCardProps) => {
  const handleOpen = useCallback(() => onOpen(podcast), [onOpen, podcast]);
  const handleToggleFavorite = useCallback(
    () => onToggleFavorite(podcast),
    [onToggleFavorite, podcast]
  );

  return (
    <li className={isCurrent ? 'hn-card hn-card--current' : 'hn-card'}>
      <div className="hn-card__media">
        <span className="hn-card__rank" aria-label={`Rank ${rank}`}>
          #{rank}
        </span>
        <button
          type="button"
          className="hn-card__artwork-button"
          onClick={handleOpen}
          aria-label={`Open ${podcast.collectionName}`}
        >
          <Artwork
            className="hn-card__artwork"
            src={podcast.artworkUrl100}
            largeSrc={podcast.artworkUrl600}
            width={CARD_ARTWORK_SIZE}
            height={CARD_ARTWORK_SIZE}
            lazy={lazy}
            draggable={false}
          />
        </button>
      </div>

      <div className="hn-card__body">
        <div className="hn-card__top">
          <div className="hn-card__heading">
            <h3 className="hn-card__title">
              <button
                type="button"
                className="hn-card__title-button"
                onClick={handleOpen}
                aria-current={isCurrent ? 'true' : undefined}
              >
                {podcast.collectionName}
              </button>
            </h3>
            <p className="hn-card__artist">{podcast.artistName}</p>
          </div>
          <div className="hn-card__badges">
            <span className="hn-tag">{podcast.category}</span>
            <span className="hn-tag hn-tag--accent">
              {podcast.hnMentions} HN {podcast.hnMentions === 1 ? 'rec' : 'recs'}
            </span>
          </div>
        </div>

        <p className="hn-card__summary">{podcast.summary}</p>

        {podcast.hnQuote ? (
          <blockquote className="hn-quote">
            <p className="hn-quote__text">“{podcast.hnQuote}”</p>
            {podcast.hnQuoteAuthor ? (
              <footer className="hn-quote__attribution">
                —{' '}
                {podcast.hnCommentId ? (
                  <a
                    href={hnCommentUrl(podcast.hnCommentId)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {podcast.hnQuoteAuthor} on HN
                  </a>
                ) : (
                  podcast.hnQuoteAuthor
                )}
              </footer>
            ) : null}
          </blockquote>
        ) : null}

        <div className="hn-card__actions">
          <button
            type="button"
            className="pill-button hn-card__listen"
            onClick={handleOpen}
            aria-label={`Listen to ${podcast.collectionName}`}
          >
            <span aria-hidden="true">▶</span> Listen
          </button>
          <button
            type="button"
            className={isFavorite ? 'pill-button pill-button--active' : 'pill-button'}
            onClick={handleToggleFavorite}
            aria-pressed={isFavorite}
            aria-label={
              isFavorite
                ? `In library: ${podcast.collectionName}, press to remove`
                : `Add to library: ${podcast.collectionName}`
            }
          >
            <span aria-hidden="true">{isFavorite ? '★' : '☆'}</span>
            {isFavorite ? ' In library' : ' Add to library'}
          </button>
        </div>
      </div>
    </li>
  );
};

/**
 * Curated collection page for Hacker News's "Best podcasts of 2026?" thread.
 * Supports category filtering, sharing, OPML export, one-click starring, and
 * opening any show directly in Podr's player.
 */
export const HnCuratedView: FunctionComponent<IHnCuratedViewProps> = ({
  collection,
  favoriteUrls,
  lastOpenedUrl,
  onBack,
  onOpen,
  onToggleFavorite,
}: IHnCuratedViewProps) => {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const shareRequestRef = useRef(0);
  const [selectedCategory, setSelectedCategory] = useState<string>(ALL_CATEGORIES);
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    shareRequestRef.current += 1;
    setStatusMessage('');

    return () => {
      shareRequestRef.current += 1;
    };
  }, [collection.slug]);

  useEffect(() => {
    if (!statusMessage) {
      return undefined;
    }

    const timer = window.setTimeout(() => setStatusMessage(''), STATUS_CONFIRMATION_MS);
    return () => window.clearTimeout(timer);
  }, [statusMessage]);

  const rankedPodcasts = useMemo(
    () =>
      collection.podcasts.map((podcast: IHnCuratedPodcast, index: number) => ({
        podcast,
        rank: index + 1,
      })),
    [collection.podcasts]
  );

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();

    for (const podcast of collection.podcasts) {
      counts.set(podcast.category, (counts.get(podcast.category) ?? 0) + 1);
    }

    return counts;
  }, [collection.podcasts]);

  const visiblePodcasts = useMemo(
    () =>
      selectedCategory === ALL_CATEGORIES
        ? rankedPodcasts
        : rankedPodcasts.filter(({ podcast }) => podcast.category === selectedCategory),
    [rankedPodcasts, selectedCategory]
  );

  const handleShare = useCallback(() => {
    const requestId = ++shareRequestRef.current;
    void shareCollection('Best Podcasts of 2026 — Hacker News · Podr', window.location.href).then(
      result => {
        if (shareRequestRef.current !== requestId) {
          return;
        }
        if (result === 'copied') {
          setStatusMessage('Link copied');
        } else if (result === 'failed') {
          setStatusMessage('Could not copy the link');
        }
      }
    );
  }, []);

  const handleExportOpml = useCallback(() => {
    shareRequestRef.current += 1;
    const feeds = visiblePodcasts.map(({ podcast }) => podcast);
    const isFiltered = selectedCategory !== ALL_CATEGORIES;
    const slug = isFiltered
      ? selectedCategory
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
      : 'all';
    const filename = isFiltered ? `podr-hn-2026-${slug}.opml` : 'podr-hn-best-podcasts-2026.opml';
    const title = isFiltered
      ? `Hacker News Best Podcasts of 2026 — ${selectedCategory}`
      : 'Hacker News Best Podcasts of 2026';

    downloadOpml(filename, title, feeds);
    setStatusMessage(`Exported ${feeds.length} ${feeds.length === 1 ? 'show' : 'shows'} to OPML`);
  }, [selectedCategory, visiblePodcasts]);

  return (
    <article className="hn-view" aria-labelledby="hn-collection-heading">
      <button type="button" className="back-button" onClick={onBack}>
        <span aria-hidden="true">←</span> Podcasts
      </button>

      <header className="hn-hero">
        <p className="hn-hero__eyebrow">
          <span className="hn-badge" aria-hidden="true">
            Y
          </span>
          <span>Hacker News Community Curated · 2026</span>
        </p>
        <h1 className="hn-hero__title" id="hn-collection-heading" ref={headingRef} tabIndex={-1}>
          Best Podcasts of 2026
        </h1>
        <p className="hn-hero__lede">{collection.theme}</p>
        <p className="hn-hero__meta">
          Sourced from{' '}
          <a href={collection.threadUrl} target="_blank" rel="noopener noreferrer">
            {collection.threadTitle}
          </a>{' '}
          by {collection.threadAuthor} ({collection.threadDate}) · {collection.threadPoints} points
          · {collection.threadComments} comments · {collection.podcasts.length} shows
        </p>

        <div className="hn-hero__actions">
          <button type="button" className="pill-button" onClick={handleShare}>
            <span aria-hidden="true">↗</span> Share list
          </button>
          <button type="button" className="pill-button" onClick={handleExportOpml}>
            <span aria-hidden="true">↓</span> Export OPML ({visiblePodcasts.length})
          </button>
          {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- live region, not an <output> result */}
          <span className="podcast-hero__status" role="status">
            {statusMessage}
          </span>
        </div>
      </header>

      <fieldset className="hn-filters">
        <legend className="visually-hidden">Filter podcasts by category</legend>
        <button
          type="button"
          className={
            selectedCategory === ALL_CATEGORIES ? 'pill-button pill-button--active' : 'pill-button'
          }
          aria-pressed={selectedCategory === ALL_CATEGORIES}
          onClick={() => setSelectedCategory(ALL_CATEGORIES)}
        >
          All <span className="hn-filter__count">{collection.podcasts.length}</span>
        </button>
        {collection.categories.map((category: string) => {
          const count = categoryCounts.get(category) ?? 0;
          const active = selectedCategory === category;

          return (
            <button
              key={category}
              type="button"
              className={active ? 'pill-button pill-button--active' : 'pill-button'}
              aria-pressed={active}
              onClick={() => setSelectedCategory(category)}
            >
              {category} <span className="hn-filter__count">{count}</span>
            </button>
          );
        })}
      </fieldset>

      <section className="section" aria-labelledby="hn-list-heading">
        <div className="section__header">
          <h2 className="section__title" id="hn-list-heading">
            {selectedCategory === ALL_CATEGORIES ? 'All curated picks' : selectedCategory}
          </h2>
          <span className="section__count">
            {visiblePodcasts.length} {visiblePodcasts.length === 1 ? 'show' : 'shows'}
          </span>
        </div>

        <ol className="hn-list">
          {visiblePodcasts.map(({ podcast, rank }, index) => (
            <HnCuratedCard
              key={podcast.feedUrl}
              podcast={podcast}
              rank={rank}
              isFavorite={favoriteUrls.has(podcast.feedUrl)}
              isCurrent={lastOpenedUrl === podcast.feedUrl}
              lazy={index >= EAGER_ARTWORK_COUNT}
              onOpen={onOpen}
              onToggleFavorite={onToggleFavorite}
            />
          ))}
        </ol>
      </section>
    </article>
  );
};
