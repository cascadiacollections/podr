import { FunctionComponent } from 'preact';
import { memo } from 'preact/compat';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';

import { episodeDistinguishers, IFeedItem, QueueAction } from './Result';
import { Result } from './Result';

/**
 * Props for the List component with enhanced type safety
 */
export interface IListProps {
  readonly results: ReadonlyArray<IFeedItem>;
  readonly onClick: (item: IFeedItem) => void;
  readonly isLoading?: boolean;
  readonly emptyMessage?: string;
  /** The episode currently loaded in the player, highlighted in the list */
  readonly currentGuid?: string;
  /** Where episodes were left, in seconds by guid, shown on their rows */
  readonly resumePositions?: ReadonlyMap<string, number>;
  /** The guids of played episodes, marked on their rows */
  readonly played?: ReadonlySet<string>;
  /** Marks an episode as played or unplayed; without it rows have no such button */
  readonly onTogglePlayed?: (item: IFeedItem, played: boolean) => void;
  /** The guids of episodes in the up-next queue, marked on their rows */
  readonly queued?: ReadonlySet<string>;
  /** Queues an episode or takes it out; without it rows have no queue menu */
  readonly onQueue?: (item: IFeedItem, action: QueueAction) => void;
  /**
   * Identity of the list, usually the podcast's feed URL. Pagination resets
   * when this changes, not when a refresh replaces the episode array.
   */
  readonly resetKey?: string;
}

/**
 * List configuration constants
 */
const LIST_CONFIG = {
  DEFAULT_EMPTY_MESSAGE: 'This podcast has no episodes yet.',
  LOADING_MESSAGE: 'Loading episodes…',
  LIST_LABEL: 'Episodes',
  CSS_CLASSES: {
    LIST: 'episode-list',
  },
  /**
   * Rows rendered before the listener asks for more. A feed can carry hundreds of
   * episodes, and building every row up front is the most expensive thing this app
   * does on a low-power device. Off-screen rows are additionally skipped by
   * content-visibility, so this bound is about DOM construction, not paint.
   */
  INITIAL_ROWS: 30,
  ROWS_PER_PAGE: 30,
} as const;

/**
 * The episodes of one podcast, newest first, as an ordered list. Each entry
 * carries a summary, which a table's fixed columns had no room for.
 */
export const List: FunctionComponent<IListProps> = memo(
  ({
    results,
    onClick,
    isLoading = false,
    emptyMessage = LIST_CONFIG.DEFAULT_EMPTY_MESSAGE,
    currentGuid,
    resumePositions,
    played,
    onTogglePlayed,
    queued,
    onQueue,
    resetKey,
  }: IListProps) => {
    const [visibleCount, setVisibleCount] = useState<number>(LIST_CONFIG.INITIAL_ROWS);
    const listRef = useRef<HTMLOListElement>(null);
    const focusRow = useRef<number | null>(null);

    // A different podcast starts over at the first page of rows. A refresh of
    // the same podcast keeps the listener's place.
    useEffect(() => {
      setVisibleCount(LIST_CONFIG.INITIAL_ROWS);
    }, [resetKey]);

    const showMore = useCallback(
      (event: MouseEvent) => {
        if (event.currentTarget === document.activeElement) {
          focusRow.current = visibleCount;
        }
        setVisibleCount((count: number) => count + LIST_CONFIG.ROWS_PER_PAGE);
      },
      [visibleCount]
    );

    // New rows are inserted before the Show more button. Start keyboard navigation
    // at the first new row instead of leaving focus after it (or losing it).
    useLayoutEffect(() => {
      const index = focusRow.current;
      focusRow.current = null;
      if (index === null) {
        return;
      }

      const row = listRef.current?.children.item(index);
      if (!(row instanceof HTMLElement)) {
        return;
      }

      const playButton = row.querySelector<HTMLButtonElement>('.episode__button:not([disabled])');
      if (playButton) {
        playButton.focus();
      } else {
        // Episodes without playable audio still have a readable row.
        row.tabIndex = -1;
        row.focus();
      }
    }, [visibleCount]);

    const visibleResults = useMemo(
      () => (results.length > visibleCount ? results.slice(0, visibleCount) : results),
      [results, visibleCount]
    );

    const hiddenCount = results.length - visibleResults.length;

    // From the whole list, so a row's name stays put as more rows are shown
    const distinguishers = useMemo(() => episodeDistinguishers(results), [results]);

    // Memoize rendered results for performance when results array is stable
    const renderedResults = useMemo(() => {
      return visibleResults.map((result: IFeedItem, index: number) => (
        <Result
          key={result.guid}
          result={result}
          onClick={onClick}
          isCurrent={result.guid === currentGuid}
          distinguisher={distinguishers[index]}
          resumeAt={resumePositions?.get(result.guid)}
          isPlayed={played?.has(result.guid) ?? false}
          onTogglePlayed={onTogglePlayed}
          isQueued={queued?.has(result.guid) ?? false}
          onQueue={onQueue}
        />
      ));
    }, [
      visibleResults,
      onClick,
      currentGuid,
      distinguishers,
      resumePositions,
      played,
      onTogglePlayed,
      queued,
      onQueue,
    ]);

    return (
      <div aria-busy={isLoading ? 'true' : 'false'}>
        {results.length > 0 ? (
          <ol
            ref={listRef}
            className={LIST_CONFIG.CSS_CLASSES.LIST}
            aria-label={LIST_CONFIG.LIST_LABEL}
          >
            {renderedResults}
          </ol>
        ) : isLoading ? (
          <div className="loading-container">
            <span className="loading-spinner" aria-hidden="true" />
            <span>{LIST_CONFIG.LOADING_MESSAGE}</span>
          </div>
        ) : (
          <div className="empty-state">
            <p className="empty-message">{emptyMessage}</p>
          </div>
        )}
        {hiddenCount > 0 ? (
          <div className="episodes-footer">
            <button type="button" className="button-quiet" onClick={showMore}>
              Show {Math.min(hiddenCount, LIST_CONFIG.ROWS_PER_PAGE)} more
              <span className="visually-hidden"> episodes, {hiddenCount} remaining</span>
            </button>
          </div>
        ) : null}
      </div>
    );
  },
  // Enhanced comparison function for better memoization performance
  (prevProps: IListProps, nextProps: IListProps): boolean => {
    // Quick checks for obvious changes
    if (prevProps.isLoading !== nextProps.isLoading) {
      return false;
    }

    if (prevProps.emptyMessage !== nextProps.emptyMessage) {
      return false;
    }

    if (prevProps.onClick !== nextProps.onClick) {
      return false;
    }

    if (prevProps.currentGuid !== nextProps.currentGuid) {
      return false;
    }

    if (prevProps.queued !== nextProps.queued || prevProps.onQueue !== nextProps.onQueue) {
      return false;
    }

    if (prevProps.resetKey !== nextProps.resetKey) {
      return false;
    }

    if (prevProps.resumePositions !== nextProps.resumePositions) {
      return false;
    }

    if (
      prevProps.played !== nextProps.played ||
      prevProps.onTogglePlayed !== nextProps.onTogglePlayed
    ) {
      return false;
    }

    // Check results array length first (most common change)
    if (prevProps.results.length !== nextProps.results.length) {
      return false;
    }

    // If arrays are the same reference, no need to deep compare
    if (prevProps.results === nextProps.results) {
      return true;
    }

    // Same length is not the same list: a refresh keeps guids and replaces titles
    for (let i = 0; i < prevProps.results.length; i++) {
      const prev = prevProps.results[i];
      const next = nextProps.results[i];

      if (
        prev.guid !== next.guid ||
        prev.title !== next.title ||
        prev.description !== next.description ||
        prev.pubDate !== next.pubDate ||
        prev.enclosure?.link !== next.enclosure?.link ||
        prev.enclosure?.type !== next.enclosure?.type ||
        prev.enclosure?.isItemLink !== next.enclosure?.isItemLink ||
        // Duration is numeric. Object.is matches Preact 11 hook deps: NaN equals NaN, and -0 does not equal 0.
        !Object.is(prev.enclosure?.duration, next.enclosure?.duration)
      ) {
        return false;
      }
    }

    return true;
  }
);
