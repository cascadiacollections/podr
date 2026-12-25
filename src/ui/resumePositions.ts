import { getLocalStorage, isQuotaError, writeStoredJsonOnce } from '../utils/storage';

/**
 * Where each episode was left, so playing it again picks up from there.
 *
 * Stored as `[episodeKey, seconds]` pairs, least recently saved first. Saving
 * an episode moves it to the end, and only the newest {@link MAX_RESUME_ENTRIES}
 * are kept, so the list stays a few tens of kilobytes however much is played.
 */
export const RESUME_POSITIONS_KEY = 'podr_resume_positions';

/** Episodes remembered, newest kept */
export const MAX_RESUME_ENTRIES = 200;

/**
 * A position this close to the start is not worth resuming: the listener
 * barely began, or went back to the beginning.
 */
export const MIN_RESUME_SECONDS = 10;

/**
 * The maximum end margin for a finished episode: what is left is usually
 * the outro, and resuming there would end the episode at once.
 */
export const END_MARGIN_SECONDS = 30;

/** For a known duration, the point where progress counts as finished. */
export const finishedAt = (duration: number): number =>
  Math.max(duration - END_MARGIN_SECONDS, duration / 2);

/** Writes per save, the first included, before a full disk is given up on */
const MAX_WRITE_ATTEMPTS = 8;

/** Between the feed URL and the guid in a key. A URL has no unescaped spaces. */
const KEY_SEPARATOR = ' ';

type ResumeEntry = readonly [key: string, seconds: number];

/**
 * Identifies an episode across visits: its guid within its podcast's feed, as
 * the app identifies it everywhere else. Guids are only unique within one feed,
 * and the parser falls back to the enclosure URL for an episode without one.
 * Empty when there is no guid to go by.
 */
export const episodeKey = (feedUrl: string, guid: string): string =>
  guid ? `${feedUrl}${KEY_SEPARATOR}${guid}` : '';

/**
 * An episode key with its feed's address changed from `from` to `to`, as when
 * the feed permanently moves; any other feed's key as it is.
 */
export const movedEpisodeKey = (key: string, from: string, to: string): string =>
  key.startsWith(`${from}${KEY_SEPARATOR}`) ? `${to}${key.slice(from.length)}` : key;

const isEntry = (value: unknown): value is ResumeEntry =>
  Array.isArray(value) &&
  value.length === 2 &&
  typeof value[0] === 'string' &&
  value[0] !== '' &&
  typeof value[1] === 'number' &&
  Number.isFinite(value[1]) &&
  value[1] >= 0;

/**
 * The stored list, oldest first. Anything another build or tab left there that
 * is not an entry is dropped, and so is an earlier copy of a repeated key.
 */
export const parseResumeEntries = (value: unknown): ResumeEntry[] => {
  if (!Array.isArray(value)) {
    return [];
  }

  const latest = new Map<string, number>();

  for (const entry of value) {
    if (isEntry(entry)) {
      // Deleting first moves a repeated key to where its newest copy is
      latest.delete(entry[0]);
      latest.set(entry[0], entry[1]);
    }
  }

  return [...latest].slice(-MAX_RESUME_ENTRIES);
};

const readEntries = (storage: Storage): ResumeEntry[] => {
  try {
    const json = storage.getItem(RESUME_POSITIONS_KEY);
    return json ? parseResumeEntries(JSON.parse(json)) : [];
  } catch {
    return [];
  }
};

/**
 * Writes the list. A full disk drops the older half and tries again, down to
 * the newest entry alone; any other failure, or a disk too full even for that,
 * leaves storage as it was. Playback never hears about it.
 */
const writeEntries = (storage: Storage, entries: ReadonlyArray<ResumeEntry>): void => {
  let kept = entries;

  for (let attempt = 1; attempt <= MAX_WRITE_ATTEMPTS; attempt++) {
    try {
      storage.setItem(RESUME_POSITIONS_KEY, JSON.stringify(kept));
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
 * Whether playing from `seconds` is worth it. An unknown length (before the
 * metadata, or a stream) only rules out the start.
 */
export const isResumable = (seconds: number, duration: number): boolean =>
  Number.isFinite(seconds) &&
  seconds >= MIN_RESUME_SECONDS &&
  (!Number.isFinite(duration) || duration <= 0 || seconds < finishedAt(duration));

/** Where to resume an episode, or undefined to start it from the beginning */
export const readResumePosition = (key: string, duration: number): number | undefined => {
  const storage = key ? getLocalStorage() : undefined;
  const entry = storage ? readEntries(storage).find(([k]: ResumeEntry) => k === key) : undefined;

  return entry && isResumable(entry[1], duration) ? entry[1] : undefined;
};

/**
 * Remembers where an episode was left, as its newest entry. A position that is
 * not worth resuming (the first seconds or a finished episode) forgets it.
 */
export const saveResumePosition = (key: string, seconds: number, duration: number): void => {
  const storage = key ? getLocalStorage() : undefined;

  if (!storage) {
    return;
  }

  const entries = readEntries(storage);
  const others = entries.filter(([k]: ResumeEntry) => k !== key);

  if (isResumable(seconds, duration)) {
    writeEntries(
      storage,
      [...others, [key, Math.floor(seconds)] as const].slice(-MAX_RESUME_ENTRIES)
    );
  } else if (others.length !== entries.length) {
    writeEntries(storage, others);
  }
};

/** Forgets an episode, as when it plays to the end */
export const clearResumePosition = (key: string): void => {
  saveResumePosition(key, 0, Number.NaN);
};

/**
 * Where each of one podcast's episodes was left, by guid, for the hints on its
 * episode list.
 */
export const readResumePositions = (feedUrl: string): ReadonlyMap<string, number> => {
  const storage = getLocalStorage();
  const positions = new Map<string, number>();

  if (!storage) {
    return positions;
  }

  const prefix = `${feedUrl}${KEY_SEPARATOR}`;

  for (const [key, seconds] of readEntries(storage)) {
    if (key.startsWith(prefix)) {
      positions.set(key.slice(prefix.length), seconds);
    }
  }

  return positions;
};

/**
 * The positions with one feed's episodes moved to its new address. An episode
 * saved under both addresses keeps the later position, as the newest of the
 * two entries.
 */
export const moveFeedEntries = (
  entries: ReadonlyArray<ResumeEntry>,
  from: string,
  to: string
): ResumeEntry[] => {
  const merged = new Map<string, number>();

  for (const [key, seconds] of entries) {
    const moved = movedEpisodeKey(key, from, to);
    const other = merged.get(moved);

    // Deleting first moves a repeated key to where its newest copy is
    merged.delete(moved);
    merged.set(moved, other === undefined ? seconds : Math.max(other, seconds));
  }

  return [...merged];
};

/**
 * Moves a feed's saved positions from its old address to its new one, in one
 * write. A write that fails, a full disk included, leaves them where they were.
 * @returns False when the positions are still under the old address
 */
export const moveFeedResumePositions = (from: string, to: string): boolean => {
  const storage = from && to && from !== to ? getLocalStorage() : undefined;

  if (!storage) {
    return true;
  }

  const entries = readEntries(storage);
  const prefix = `${from}${KEY_SEPARATOR}`;

  if (!entries.some(([key]: ResumeEntry) => key.startsWith(prefix))) {
    return true;
  }

  return writeStoredJsonOnce(storage, RESUME_POSITIONS_KEY, moveFeedEntries(entries, from, to));
};
