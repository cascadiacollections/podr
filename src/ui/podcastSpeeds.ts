import { getLocalStorage, isQuotaError, writeStoredJsonOnce } from '../utils/storage';
import { normalizeSpeed } from './playbackSpeed';

/**
 * Each podcast's own playback speed, keyed by its feed's address.
 *
 * Stored as `[feedUrl, speed]` pairs, least recently set first. Setting a
 * podcast's speed moves it to the end, and only the newest
 * {@link MAX_PODCAST_SPEEDS} are kept. A podcast without an entry plays at
 * the shared speed (`podr_playback_speed`), the last one chosen anywhere.
 */
export const PODCAST_SPEEDS_KEY = 'podr_podcast_speeds';

/** Podcasts remembered, newest kept */
export const MAX_PODCAST_SPEEDS = 200;

/** Writes per save, the first included, before a full disk is given up on */
const MAX_WRITE_ATTEMPTS = 8;

type SpeedEntry = readonly [feedUrl: string, speed: number];

const isEntry = (value: unknown): value is SpeedEntry =>
  Array.isArray(value) &&
  value.length === 2 &&
  typeof value[0] === 'string' &&
  value[0] !== '' &&
  // Only a speed the player would apply as it is
  normalizeSpeed(value[1]) === value[1];

/**
 * The stored list, oldest first. Anything that is not an entry is dropped, and
 * so is an earlier copy of a repeated feed.
 */
export const parsePodcastSpeeds = (value: unknown): SpeedEntry[] => {
  if (!Array.isArray(value)) {
    return [];
  }

  const latest = new Map<string, number>();

  for (const entry of value) {
    if (isEntry(entry)) {
      latest.delete(entry[0]);
      latest.set(entry[0], entry[1]);
    }
  }

  return [...latest].slice(-MAX_PODCAST_SPEEDS);
};

const readEntries = (storage: Storage): SpeedEntry[] => {
  try {
    const json = storage.getItem(PODCAST_SPEEDS_KEY);
    return json ? parsePodcastSpeeds(JSON.parse(json)) : [];
  } catch {
    return [];
  }
};

/**
 * Writes the list. A full disk drops the older half and tries again, down to
 * the newest entry alone; any other failure leaves storage as it was.
 */
const writeEntries = (storage: Storage, entries: ReadonlyArray<SpeedEntry>): void => {
  let kept = entries;

  for (let attempt = 1; attempt <= MAX_WRITE_ATTEMPTS; attempt++) {
    try {
      storage.setItem(PODCAST_SPEEDS_KEY, JSON.stringify(kept));
      return;
    } catch (error) {
      if (!isQuotaError(error) || kept.length <= 1) {
        return;
      }

      kept = kept.slice(Math.ceil(kept.length / 2));
    }
  }
};

/** The podcast's own speed, or undefined when it plays at the shared one */
export const readPodcastSpeed = (feedUrl: string): number | undefined => {
  const storage = feedUrl ? getLocalStorage() : undefined;
  return storage
    ? readEntries(storage).find(([url]: SpeedEntry) => url === feedUrl)?.[1]
    : undefined;
};

/** Remembers a podcast's speed, as its newest entry */
export const savePodcastSpeed = (feedUrl: string, speed: number): void => {
  const storage = feedUrl ? getLocalStorage() : undefined;

  if (!storage || normalizeSpeed(speed) !== speed) {
    return;
  }

  const others = readEntries(storage).filter(([url]: SpeedEntry) => url !== feedUrl);
  const entry: SpeedEntry = [feedUrl, speed];
  writeEntries(storage, [...others, entry].slice(-MAX_PODCAST_SPEEDS));
};

/**
 * Moves a podcast's speed from its feed's old address to its new one, in one
 * write (see feedMoves.ts). A speed already set under the new address wins.
 * @returns Whether nothing is left under the old address
 */
export const moveFeedPodcastSpeed = (from: string, to: string): boolean => {
  const storage = from && to && from !== to ? getLocalStorage() : undefined;

  if (!storage) {
    return true;
  }

  const entries = readEntries(storage);

  if (!entries.some(([url]: SpeedEntry) => url === from)) {
    return true;
  }

  const hasTarget = entries.some(([url]: SpeedEntry) => url === to);
  const moved = entries.flatMap(([url, speed]: SpeedEntry): SpeedEntry[] => {
    if (url !== from) {
      return [[url, speed]];
    }

    return hasTarget ? [] : [[to, speed]];
  });

  return writeStoredJsonOnce(storage, PODCAST_SPEEDS_KEY, moved);
};
