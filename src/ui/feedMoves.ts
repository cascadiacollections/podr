import { isWebFeedUrl } from '../utils/helpers';
import { getLocalStorage } from '../utils/storage';
import { moveFeedPlayedEpisodes } from './playedEpisodes';
import { moveFeedPodcastSpeed } from './podcastSpeeds';
import { moveFeedResumePositions } from './resumePositions';
import { moveFeedUpNext } from './upNext';

/**
 * What a podcast's episodes keep when its feed permanently moves.
 *
 * Played marks, resume positions and the up-next queue are all keyed by
 * `"<feedUrl> <guid>"` (see `episodeKey`). When the feed service reports that
 * a feed redirected for good, the app keeps the podcast under its new address
 * from then on, so the episodes' keys move with it: {@link moveFeedState}
 * renames them in all three stores, and moves the podcast's own playback
 * speed (`podcastSpeeds.ts`) too.
 *
 * Each store is moved in a single write, so it is either all under the new
 * address or untouched. A write that fails (a full disk, refused storage)
 * leaves that store's entries under the old address and records the move in
 * {@link FEED_MOVES_KEY}, and {@link retryFeedMoves} tries it again on the
 * next start. Moving again finds nothing left to move, so a repeat or a retry
 * changes nothing.
 */
export const FEED_MOVES_KEY = 'podr_feed_moves';

/** Moves still to retry, newest kept */
export const MAX_PENDING_MOVES = 20;

/** Steps followed through a chain of moves, A to B to C, before giving up */
const MAX_HOPS = 16;

type FeedMove = readonly [from: string, to: string];
type FeedMoveListener = (from: string, to: string) => void;

/** This page's moves, for an episode that started playing under the old address */
const sessionMoves = new Map<string, string>();
const listeners = new Set<FeedMoveListener>();

const isMove = (value: unknown): value is FeedMove =>
  Array.isArray(value) &&
  value.length === 2 &&
  typeof value[0] === 'string' &&
  typeof value[1] === 'string' &&
  value[0] !== '' &&
  value[1] !== '' &&
  value[0] !== value[1] &&
  isWebFeedUrl(value[1]);

/** The stored moves still to retry, oldest first; anything else is dropped */
export const parsePendingMoves = (value: unknown): FeedMove[] =>
  Array.isArray(value) ? value.filter(isMove).slice(-MAX_PENDING_MOVES) : [];

const readPending = (storage: Storage): FeedMove[] => {
  try {
    const json = storage.getItem(FEED_MOVES_KEY);
    return json ? parsePendingMoves(JSON.parse(json)) : [];
  } catch {
    return [];
  }
};

/** Best effort: a move that cannot be recorded leaves its entries where they are */
const writePending = (storage: Storage, moves: ReadonlyArray<FeedMove>): void => {
  try {
    if (moves.length === 0) {
      storage.removeItem(FEED_MOVES_KEY);
    } else {
      storage.setItem(FEED_MOVES_KEY, JSON.stringify(moves.slice(-MAX_PENDING_MOVES)));
    }
  } catch {
    // Storage is an optional browser enhancement
  }
};

/**
 * Moves every store; each is tried whatever the others do.
 * @returns Whether nothing is left under the old address
 */
const moveStores = (from: string, to: string): boolean => {
  const positions = moveFeedResumePositions(from, to);
  const played = moveFeedPlayedEpisodes(from, to);
  const queue = moveFeedUpNext(from, to);
  const speed = moveFeedPodcastSpeed(from, to);

  return positions && played && queue && speed;
};

/**
 * Where a feed lives now, following the moves this page has seen. An episode
 * that started playing before its feed moved keeps the old address in the
 * player, and saves its position under the new one.
 */
export const currentFeedUrl = (feedUrl: string): string => {
  let current = feedUrl;

  for (let hop = 0; hop < MAX_HOPS; hop++) {
    const next = sessionMoves.get(current);

    if (next === undefined) {
      break;
    }

    current = next;
  }

  return current;
};

const resolveDestination = (feedUrl: string, pending: ReadonlyArray<FeedMove>): string => {
  const nextBySource = new Map<string, string>(pending);

  for (const [source, target] of sessionMoves) {
    nextBySource.set(source, target);
  }

  let current = feedUrl;

  for (let hop = 0; hop < nextBySource.size; hop++) {
    const next = nextBySource.get(current);

    if (next === undefined || next === current) {
      break;
    }

    current = next;
  }

  return current;
};

/**
 * Hears every move, after storage has been moved, so state held in memory
 * (the queue) can follow it.
 * @returns Stops listening
 */
export const subscribeFeedMoves = (listener: FeedMoveListener): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/**
 * Moves a feed's played marks, resume positions and queued episodes from its
 * old address to its new one. Call it where the saved feed's address changes,
 * before anything reads the episodes under the new one. An episode saved
 * under both addresses keeps the more advanced state: played over unplayed,
 * the later position, the earlier place in the queue.
 */
export const moveFeedState = (from: string, to: string): void => {
  if (!from || !to || from === to || !isWebFeedUrl(to)) {
    return;
  }

  const storage = getLocalStorage();
  const pending = storage ? readPending(storage) : [];

  // Follow any existing move from `to` (in this session or still pending from
  // a previous one) so merging A -> B after B -> C keeps both pointing at C
  // (for session lookups, storage moves, pending retries, and listeners),
  // while a move back (A -> B then B -> A) clears A -> B.
  const resolvedTo = resolveDestination(to, pending);
  const destination = resolvedTo === from ? to : resolvedTo;

  if (destination === to) {
    sessionMoves.delete(to);
  }
  for (const [source, target] of sessionMoves) {
    if (target === from) {
      sessionMoves.set(source, destination);
    }
  }
  sessionMoves.set(from, destination);

  const settled = moveStores(from, destination);

  if (storage) {
    // A move still waiting to reach `from` now goes on to `destination`, and
    // one from `from` (or from `destination` when breaking a cycle back to
    // `from`) is dropped so pending moves cannot form a cycle
    const next = pending
      .filter(([source]: FeedMove) => source !== from && source !== destination)
      .map(([source, target]: FeedMove): FeedMove => [
        source,
        target === from ? destination : target,
      ])
      .filter(([source, target]: FeedMove) => source !== target);

    if (!settled) {
      next.push([from, destination]);
    }

    const changed =
      next.length !== pending.length ||
      next.some(([source, target]: FeedMove, i: number) => {
        const [oldSource, oldTarget] = pending[i];
        return source !== oldSource || target !== oldTarget;
      });

    if (changed) {
      writePending(storage, next);
    }
  }

  listeners.forEach((listener: FeedMoveListener) => listener(from, destination));
};

/**
 * Tries the moves an earlier visit could not finish, before the app reads
 * any episode state. A move that fails again stays recorded.
 */
export const retryFeedMoves = (): void => {
  const storage = getLocalStorage();
  const pending = storage ? readPending(storage) : [];

  if (!storage || pending.length === 0) {
    return;
  }

  const left: FeedMove[] = [];
  let changed = false;

  for (const [from, to] of pending) {
    // Follow later pending (and session) moves so a failed earlier hop stays
    // pointed at the chain's final destination even if the downstream hop succeeds.
    const destination = resolveDestination(to, pending);
    const settled = moveStores(from, destination);

    if (settled) {
      changed = true;
    } else {
      left.push([from, destination]);
      if (destination !== to) {
        changed = true;
      }
    }
  }

  if (changed) {
    writePending(storage, left);
  }
};

/** For tests: forgets this page's moves and listeners */
export const resetFeedMovesForTests = (): void => {
  sessionMoves.clear();
  listeners.clear();
};
