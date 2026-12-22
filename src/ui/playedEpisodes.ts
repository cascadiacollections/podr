import { getLocalStorage, isQuotaError, writeStoredJsonOnce } from '../utils/storage';
import { END_MARGIN_SECONDS, movedEpisodeKey } from './resumePositions';

/**
 * Which episodes the listener has finished, or marked as played, so their rows
 * can say so.
 *
 * Stored as a list of episode keys (see `episodeKey`), least recently marked
 * first. Marking an episode moves it to the end, and only the newest
 * {@link MAX_PLAYED_ENTRIES} are kept: a key is a feed URL and a guid, so the
 * list stays under a couple of hundred kilobytes however much is played.
 */
export const PLAYED_EPISODES_KEY = 'podr_played_episodes';

/** Episodes remembered as played, newest kept */
export const MAX_PLAYED_ENTRIES = 1000;

/** Writes per change, the first included, before a full disk is given up on */
const MAX_WRITE_ATTEMPTS = 8;

/** Between the feed URL and the guid in a key, as `episodeKey` joins them */
const KEY_SEPARATOR = ' ';

/**
 * The stored list, oldest first. Anything another build or tab left there that
 * is not a key is dropped, and so is an earlier copy of a repeated key.
 */
export const parsePlayedKeys = (value: unknown): string[] => {
  if (!Array.isArray(value)) {
    return [];
  }

  const latest = new Set<string>();

  for (const key of value) {
    if (typeof key === 'string' && key !== '') {
      // Deleting first moves a repeated key to where its newest copy is
      latest.delete(key);
      latest.add(key);
    }
  }

  return [...latest].slice(-MAX_PLAYED_ENTRIES);
};

const readKeys = (storage: Storage): string[] => {
  try {
    const json = storage.getItem(PLAYED_EPISODES_KEY);
    return json ? parsePlayedKeys(JSON.parse(json)) : [];
  } catch {
    return [];
  }
};

/**
 * Writes the list. A full disk drops the older half and tries again, down to
 * the newest key alone; any other failure, or a disk too full even for that,
 * leaves storage as it was.
 */
const writeKeys = (storage: Storage, keys: ReadonlyArray<string>): void => {
  let kept = keys;

  for (let attempt = 1; attempt <= MAX_WRITE_ATTEMPTS; attempt++) {
    try {
      storage.setItem(PLAYED_EPISODES_KEY, JSON.stringify(kept));
      return;
    } catch (error) {
      if (!isQuotaError(error) || kept.length <= 1) {
        return;
      }

      kept = kept.slice(Math.ceil(kept.length / 2));
    }
  }
};

/**
 * Whether a position counts as having finished the episode: within the last
 * half minute of a known length, which is usually the outro, and the same
 * margin stops the player resuming there. It must also be past halfway, so
 * stopping early in a trailer shorter than a minute does not count.
 */
export const isFinished = (seconds: number, duration: number): boolean =>
  Number.isFinite(seconds) &&
  Number.isFinite(duration) &&
  duration > 0 &&
  seconds >= duration - END_MARGIN_SECONDS &&
  seconds >= duration / 2;

/**
 * Marks an episode as played (as its newest entry) or unplayed. Storage is
 * only written when that changes something, so calling it on every periodic
 * save costs one read. Storage that is full, refused or missing keeps nothing.
 */
export const setEpisodePlayed = (key: string, played: boolean): void => {
  const storage = key ? getLocalStorage() : undefined;

  if (!storage) {
    return;
  }

  const keys = readKeys(storage);
  const others = keys.filter((k: string) => k !== key);

  if (played) {
    // Already the newest: nothing to move
    if (keys[keys.length - 1] !== key) {
      writeKeys(storage, [...others, key].slice(-MAX_PLAYED_ENTRIES));
    }
  } else if (others.length !== keys.length) {
    writeKeys(storage, others);
  }
};

/** The guids of one podcast's played episodes, for the marks on its episode list */
export const readPlayedEpisodes = (feedUrl: string): ReadonlySet<string> => {
  const storage = getLocalStorage();
  const played = new Set<string>();

  if (!storage || !feedUrl) {
    return played;
  }

  const prefix = `${feedUrl}${KEY_SEPARATOR}`;

  for (const key of readKeys(storage)) {
    if (key.startsWith(prefix)) {
      played.add(key.slice(prefix.length));
    }
  }

  return played;
};

/**
 * The played list with one feed's episodes moved to its new address. An
 * episode marked under both stays played, as the newer of the two marks.
 */
export const moveFeedPlayedKeys = (
  keys: ReadonlyArray<string>,
  from: string,
  to: string
): string[] => parsePlayedKeys(keys.map((key: string) => movedEpisodeKey(key, from, to)));

/**
 * Moves a feed's played marks from its old address to its new one, in one
 * write. A write that fails, a full disk included, leaves them where they were.
 * @returns False when the marks are still under the old address
 */
export const moveFeedPlayedEpisodes = (from: string, to: string): boolean => {
  const storage = from && to && from !== to ? getLocalStorage() : undefined;

  if (!storage) {
    return true;
  }

  const keys = readKeys(storage);
  const prefix = `${from}${KEY_SEPARATOR}`;

  if (!keys.some((key: string) => key.startsWith(prefix))) {
    return true;
  }

  return writeStoredJsonOnce(storage, PLAYED_EPISODES_KEY, moveFeedPlayedKeys(keys, from, to));
};
