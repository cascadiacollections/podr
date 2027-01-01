import { isWebFeedUrl, MAX_FEED_URL_LENGTH, toSecureHttpUrl } from '../utils/helpers';
import { getLocalStorage, isQuotaError } from '../utils/storage';
import { INowPlaying } from './PlayerBar';
import { episodeKey } from './resumePositions';

/**
 * The up-next queue: episodes the listener lined up to play after the current
 * one, in the order they will play.
 *
 * Each entry keeps everything the player needs, so a queued episode plays
 * without its podcast's feed being fetched again, after a reload or offline:
 * its key (see `episodeKey`), the audio URL, and the names and artwork the
 * player bar and the lock screen show.
 */
export const UP_NEXT_KEY = 'podr_up_next';

/** Episodes the queue holds at most; adding more says the queue is full */
export const MAX_UP_NEXT_ENTRIES = 50;

/** Maximum serialized queue size, enforced when both reading and writing. */
export const MAX_UP_NEXT_JSON_LENGTH = 256 * 1024;

/** A title longer than this is cut, so one odd feed cannot fill the storage */
const MAX_TITLE_LENGTH = 300;

/** URLs longer than this are dropped rather than cut, which would break them */
const MAX_URL_LENGTH = MAX_FEED_URL_LENGTH;

/** Writes per change, the first included, before a full disk is given up on */
const MAX_WRITE_ATTEMPTS = 8;

/** A queued episode, and what playing it needs */
export interface IQueuedEpisode extends INowPlaying {
  /** `episodeKey(feedUrl, guid)`: identifies the episode across visits */
  readonly key: string;
  /** The media enclosure URL. Keep the original storage field name for old queues. */
  readonly audioUrl: string;
}

const WEB_URL_PATTERN = /^https?:\/\//i;

const isFeedUrl = isWebFeedUrl;

const readString = (value: unknown, max: number): string | undefined =>
  typeof value === 'string' && value.length <= max ? value : undefined;

const readUrl = (value: unknown): string | undefined => {
  const url = readString(value, MAX_URL_LENGTH);

  if (url === undefined) {
    return undefined;
  }

  const secured = toSecureHttpUrl(url);
  return WEB_URL_PATTERN.test(secured) ? secured : undefined;
};

const truncateTitle = (title: string): string => {
  const limit = MAX_TITLE_LENGTH;
  const before = title.charCodeAt(limit - 1);
  const after = title.charCodeAt(limit);
  // A cut between UTF-16 surrogates would render a replacement character.
  const splitsPair = before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff;
  return title.slice(0, splitsPair ? limit - 1 : limit);
};

const cutTitle = (value: unknown): string | undefined =>
  typeof value === 'string' ? truncateTitle(value) : undefined;

/**
 * One stored entry, or undefined when it is not one this app could play: the
 * key has to be the one its feed URL and guid make, and the audio a web URL.
 * Artwork that is not a web URL is left out rather than dropping the entry.
 */
export const parseQueuedEpisode = (value: unknown): IQueuedEpisode | undefined => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return undefined;
  }

  const entry = value as Record<string, unknown>;
  const feedUrl = readString(entry.feedUrl, MAX_URL_LENGTH);
  const guid = readString(entry.guid, MAX_URL_LENGTH);
  const title = cutTitle(entry.title);
  const podcastName = cutTitle(entry.podcastName) ?? '';
  const audioUrl = readUrl(entry.audioUrl);

  if (!feedUrl || !isFeedUrl(feedUrl) || !guid || title === undefined || !audioUrl) {
    return undefined;
  }

  const key = episodeKey(feedUrl, guid);

  if (entry.key !== key) {
    return undefined;
  }

  const largeArtworkUrl = readUrl(entry.largeArtworkUrl);

  return {
    key,
    feedUrl,
    guid,
    title,
    podcastName,
    audioUrl,
    artworkUrl: readUrl(entry.artworkUrl) ?? '',
    ...(largeArtworkUrl ? { largeArtworkUrl } : {}),
    ...(entry.isVideo === true ? { isVideo: true } : {}),
  };
};

/**
 * The stored queue, in play order. Entries this app could not play are
 * dropped, so is a later copy of a repeated episode, and only the first
 * {@link MAX_UP_NEXT_ENTRIES} are kept.
 */
export const parseUpNext = (value: unknown): IQueuedEpisode[] => {
  if (!Array.isArray(value)) {
    return [];
  }

  const queue: IQueuedEpisode[] = [];
  const seen = new Set<string>();

  for (const item of value) {
    const entry = parseQueuedEpisode(item);

    if (entry && !seen.has(entry.key)) {
      seen.add(entry.key);
      queue.push(entry);

      if (queue.length === MAX_UP_NEXT_ENTRIES) {
        break;
      }
    }
  }

  return queue;
};

/** The queue as stored, or an empty one when storage is missing, refused or holds nonsense */
export const readUpNext = (): IQueuedEpisode[] => {
  const storage = getLocalStorage();

  if (!storage) {
    return [];
  }

  try {
    const json = storage.getItem(UP_NEXT_KEY);
    return json && json.length <= MAX_UP_NEXT_JSON_LENGTH ? parseUpNext(JSON.parse(json)) : [];
  } catch {
    return [];
  }
};

/**
 * Stores the queue. An empty one is removed. If the queue exceeds the read
 * limit or the disk is full, keep the first half and try again, down to the
 * next episode alone. If even that does not fit, leave storage unchanged;
 * the queue still works until the page closes.
 */
export const writeUpNext = (queue: ReadonlyArray<IQueuedEpisode>): void => {
  const storage = getLocalStorage();

  if (!storage) {
    return;
  }

  if (queue.length === 0) {
    try {
      storage.removeItem(UP_NEXT_KEY);
    } catch {
      // Refused storage keeps nothing to remove
    }
    return;
  }

  // Bound titles before measuring the stored size, not just when reading them back.
  let kept = queue.slice(0, MAX_UP_NEXT_ENTRIES).map(entry => ({
    ...entry,
    title: truncateTitle(entry.title),
    podcastName: truncateTitle(entry.podcastName),
  }));

  for (let attempt = 1; attempt <= MAX_WRITE_ATTEMPTS; attempt++) {
    try {
      const json = JSON.stringify(kept);
      if (json.length <= MAX_UP_NEXT_JSON_LENGTH) {
        storage.setItem(UP_NEXT_KEY, json);
        return;
      }
    } catch (error) {
      if (!isQuotaError(error)) {
        return;
      }
    }

    if (kept.length <= 1) {
      return;
    }

    kept = kept.slice(0, Math.floor(kept.length / 2));
  }
};

/** Where an episode goes: next, before everything queued, or last */
export type QueuePlacement = 'next' | 'last';

/**
 * The queue with an episode added. Playing next moves an episode already
 * queued to the front; adding to the end leaves it where it is. A full queue
 * takes nothing new.
 * @returns The new queue, or the same array when nothing changed
 */
export const addToQueue = (
  queue: ReadonlyArray<IQueuedEpisode>,
  episode: IQueuedEpisode,
  placement: QueuePlacement
): ReadonlyArray<IQueuedEpisode> => {
  const index = queue.findIndex((entry: IQueuedEpisode) => entry.key === episode.key);

  if (index >= 0) {
    if (placement === 'last' || index === 0) {
      return queue;
    }

    const others = queue.filter((_: IQueuedEpisode, i: number) => i !== index);
    return [episode, ...others];
  }

  if (queue.length >= MAX_UP_NEXT_ENTRIES) {
    return queue;
  }

  return placement === 'next' ? [episode, ...queue] : [...queue, episode];
};

/** The queue without an episode; the same array when it was not there */
export const removeFromQueue = (
  queue: ReadonlyArray<IQueuedEpisode>,
  key: string
): ReadonlyArray<IQueuedEpisode> =>
  queue.some((entry: IQueuedEpisode) => entry.key === key)
    ? queue.filter((entry: IQueuedEpisode) => entry.key !== key)
    : queue;

/**
 * The queue with an episode moved one place earlier (-1) or later (1); the
 * same array when it is already at that end or not there.
 */
export const moveInQueue = (
  queue: ReadonlyArray<IQueuedEpisode>,
  key: string,
  offset: -1 | 1
): ReadonlyArray<IQueuedEpisode> => {
  const from = queue.findIndex((entry: IQueuedEpisode) => entry.key === key);
  const to = from + offset;

  if (from < 0 || to < 0 || to >= queue.length) {
    return queue;
  }

  const moved = [...queue];
  [moved[from], moved[to]] = [moved[to], moved[from]];
  return moved;
};

/**
 * The queue with one feed's episodes moved to its new address. An episode
 * queued under both keeps its earlier place, the one that plays sooner.
 * @returns The new queue, or the same array when nothing changed
 */
export const moveFeedInQueue = (
  queue: ReadonlyArray<IQueuedEpisode>,
  from: string,
  to: string
): ReadonlyArray<IQueuedEpisode> => {
  if (
    !from ||
    !to ||
    from === to ||
    !isFeedUrl(to) ||
    !queue.some((entry: IQueuedEpisode) => entry.feedUrl === from)
  ) {
    return queue;
  }

  const seen = new Set<string>();
  const moved: IQueuedEpisode[] = [];

  for (const entry of queue) {
    const next =
      entry.feedUrl === from ? { ...entry, feedUrl: to, key: episodeKey(to, entry.guid) } : entry;

    if (!seen.has(next.key)) {
      seen.add(next.key);
      moved.push(next);
    }
  }

  return moved;
};

/**
 * Moves a feed's queued episodes from its old address to its new one, in one
 * write. A write that fails, a full disk included, leaves them where they were.
 * @returns False when the queue still holds them under the old address
 */
export const moveFeedUpNext = (from: string, to: string): boolean => {
  const storage = getLocalStorage();
  const queue = storage ? readUpNext() : [];

  if (
    !storage ||
    !from ||
    !to ||
    from === to ||
    !queue.some((entry: IQueuedEpisode) => entry.feedUrl === from)
  ) {
    return true;
  }

  if (!isFeedUrl(to)) {
    return false;
  }

  const moved = moveFeedInQueue(queue, from, to);

  if (moved === queue) {
    return true;
  }

  try {
    const json = JSON.stringify(moved);
    if (json.length > MAX_UP_NEXT_JSON_LENGTH) {
      return false;
    }

    storage.setItem(UP_NEXT_KEY, json);
    return true;
  } catch {
    return false;
  }
};
