import { IFeedItem } from '../ui/Result';
import { hasWebHost, toSecureHttpUrl } from './helpers';
import { readHtmlText } from './htmlText';
import { sha256Hex } from './sha256';

/**
 * Stable empty item list, shared to keep memoized consumers from re-rendering.
 */
const EMPTY_ITEMS: readonly IFeedItem[] = Object.freeze([]);

/**
 * Whether a description could hold markup or character references at all.
 * Most stored descriptions are already plain, and skip the parse entirely.
 */
const MARKUP_PATTERN = /[<&]/;

/**
 * Opening and closing tags that separate blocks of text, plus line breaks.
 * An opening tag also marks the boundary when HTML omits the previous end tag.
 */
const BLOCK_BOUNDARY_PATTERN =
  /<(?:br|hr|\/?(?:p|div|li|dl|dt|dd|tr|td|th|blockquote|section|article|header|footer|figcaption|pre|h[1-6]))(?=[\s/>])[^>]*>/gi;

let descriptionParser: DOMParser | undefined;

/**
 * Recent plain-text results. Opening a podcast reads each visible description
 * once for the row and again when the trimmed copy is saved; the second read
 * is the stored string. The cap keeps a long session from retaining every
 * show-notes string after the listener has moved on.
 */
const PLAIN_TEXT_CACHE_LIMIT = 64;
const plainTextCache = new Map<string, string>();

function rememberPlainText(value: string, text: string): string {
  if (plainTextCache.has(value)) {
    plainTextCache.delete(value);
  } else if (plainTextCache.size >= PLAIN_TEXT_CACHE_LIMIT) {
    const oldest = plainTextCache.keys().next().value;

    if (oldest !== undefined) {
      plainTextCache.delete(oldest);
    }
  }

  plainTextCache.set(value, text);
  return text;
}

/**
 * Duration parsing configuration
 */
const SECONDS_PER_MINUTE = 60 as const;
const CLOCK_SEPARATOR = ':' as const;

/**
 * Raised when a feed response cannot be interpreted as a list of episodes.
 *
 * A wrong-but-successful response (an API answering with something other than a
 * feed) must fail loudly - silently treating it as "no episodes" is what made a
 * misrouted request look like an empty podcast.
 */
export class FeedResponseError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'FeedResponseError';
    // Restores the prototype chain, which subclassing Error loses when the
    // compiler targets ES5
    Object.setPrototypeOf(this, FeedResponseError.prototype);
  }
}

/**
 * Narrows an unknown value to an indexable record
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Coerces a value to a trimmed string, returning the fallback when absent
 */
function toText(value: unknown, fallback: string = ''): string {
  if (typeof value === 'string') {
    return value.trim() || fallback;
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    return value.toString();
  }

  return fallback;
}

/**
 * Reduces a feed description to plain text for display.
 *
 * Descriptions are frequently HTML (paragraphs, links, sponsor lists). They are
 * rendered as text, never markup, so only the text is kept, with character
 * references decoded and whitespace collapsed to keep a clamped summary dense.
 *
 * Ordinary markup is read as a string. Building a document per episode is what
 * janks a feed of long show notes, and a worker cannot host DOMParser. Markup
 * the string reader will not claim (script, style, svg, an unfamiliar entity)
 * still goes through DOMParser, which is inert: scripts do not run and images
 * do not load. Only text leaves this function.
 * @param value - The raw description
 * @returns The description as a single line of plain text
 */
export function toPlainText(value: string): string {
  if (!value) {
    return '';
  }

  const cached = plainTextCache.get(value);

  if (cached !== undefined) {
    return rememberPlainText(value, cached);
  }

  let text = value;

  if (MARKUP_PATTERN.test(text)) {
    // A space before a block tag survives as text once the tag is gone, so
    // adjacent paragraphs do not run together. The same adjustment feeds both
    // readers, which is what keeps their results the same.
    BLOCK_BOUNDARY_PATTERN.lastIndex = 0;
    const prepared = text.replace(BLOCK_BOUNDARY_PATTERN, ' $&');
    const scanned = readHtmlText(prepared);

    if (scanned !== null) {
      text = scanned;
    } else {
      descriptionParser ??= new DOMParser();
      text = descriptionParser.parseFromString(prepared, 'text/html').body.textContent ?? '';
    }
  }

  return rememberPlainText(value, text.replace(/\s+/g, ' ').trim());
}

/**
 * Reads a description back from the device. Everything podr saves (the query
 * cache, the last-opened feed) holds the text `toPlainText` produced, not the
 * feed's HTML, so it is not decoded again: that turned `a &lt;b&gt; tag` into
 * `a tag` after a reload, and `&amp;lt;` into `<`. Saved data is untrusted,
 * so whitespace is still collapsed; on text that is already plain this
 * changes nothing.
 * @param value - A description as it was saved
 * @returns The same text as a single trimmed line
 */
function readSavedText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

/** How a description string becomes the text shown: decoded once, or read as saved. */
type DescriptionReader = (value: string) => string;

/**
 * Attaches `description` so the plain text is computed the first time it is read.
 *
 * A feed can carry hundreds of episodes. Scanning every show notes string
 * before the list paints blocks the main thread for notes the listener has
 * not asked to see. The list mounts a page of rows, and saving keeps a short
 * prefix of the first sixty; both read `description` and pay for those only.
 * Spread would read the getter immediately, so the property is defined here.
 * The value is the same plain text `toPlainText` has always returned.
 */
function defineLazyDescription<T extends object>(
  target: T,
  raw: string,
  read: DescriptionReader
): T & { readonly description: string } {
  return Object.defineProperty(target, 'description', {
    enumerable: true,
    get(): string {
      return raw ? read(raw) : '';
    },
  }) as T & { readonly description: string };
}

/**
 * Plain decimal seconds. Number() and parseInt would also take "+16", "1e3",
 * "0x10" or "12abc", none of which a feed means as a length.
 */
const SECONDS_PATTERN = /^\d+(?:\.\d+)?$/;
const LEADING_CLOCK_PART = /^\d+$/;
const CLOCK_PART = /^\d{1,2}$/;
const LAST_CLOCK_PART = /^\d{1,2}(?:\.\d+)?$/;

/** Whole seconds, or 0 for a length that is not one (negative, NaN, past exact integers). */
function wholeSeconds(value: number): number {
  const seconds = Math.floor(value);
  return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : 0;
}

/**
 * Parses an episode duration into whole seconds.
 *
 * Feeds report `itunes:duration` inconsistently: seconds as a number, seconds as
 * a string, or a clock value such as "1:02:33" or "42:15". All are accepted;
 * anything else, such as "+16", "1e3" or "1:75:00", is an unknown length.
 * @param value - The raw duration value from the feed
 * @returns Duration in seconds, or 0 when it cannot be determined
 */
export function parseDuration(value: unknown): number {
  if (typeof value === 'number') {
    return wholeSeconds(value);
  }

  if (typeof value !== 'string') {
    return 0;
  }

  const trimmed = value.trim();

  if (SECONDS_PATTERN.test(trimmed)) {
    return wholeSeconds(Number(trimmed));
  }

  // Clock notation: [HH:]MM:SS, most significant part first. The leading
  // part may run past 59 ("75:00"); the others are a clock's two digits.
  const parts = trimmed.split(CLOCK_SEPARATOR);

  if (parts.length < 2 || parts.length > 3 || !LEADING_CLOCK_PART.test(parts[0])) {
    return 0;
  }

  let seconds = Number(parts[0]);

  for (let index = 1; index < parts.length; index++) {
    const part = parts[index];
    const pattern = index === parts.length - 1 ? LAST_CLOCK_PART : CLOCK_PART;

    if (!pattern.test(part) || Number(part) >= SECONDS_PER_MINUTE) {
      return 0;
    }

    seconds = seconds * SECONDS_PER_MINUTE + Number(part);
  }

  return wholeSeconds(seconds);
}

/** Hex digits of the digest in a repeated guid's suffix, as the feed service writes it */
const REPEAT_SUFFIX_LENGTH = 12;

/**
 * A guid of its own for an episode whose guid an earlier one in the feed
 * already has (a rerun, a copied item). The guid keys the episode's row, its
 * played mark, resume position and place in the queue, so the suffix comes
 * from the episode itself and not its place in the list, which every new
 * episode shifts: `guid#` and the first 12 hex digits of the SHA-256 of its
 * audio URL, else its date, else its title, then `-2`, `-3`… for identical
 * copies in feed order. This is the feed service's own rule
 * (podr-service#734), so a feed parsed before the service named repeats, or
 * by an older service, keys them the same.
 * @param guid - The guid an earlier episode already has
 * @param what - The episode's audio URL, date or title, as the service sent it
 * @param usedGuids - The guids given out so far
 */
function repeatGuid(guid: string, what: string, usedGuids: ReadonlySet<string>): string {
  const stem = `${guid}#${sha256Hex(what).slice(0, REPEAT_SUFFIX_LENGTH)}`;
  let repeat = stem;

  for (let n = 2; usedGuids.has(repeat); n++) {
    repeat = `${stem}-${n}`;
  }

  return repeat;
}

const WEB_URL_PATTERN = /^https?:\/\//i;

/**
 * Normalizes a remote feed URL to HTTPS, dropping schemes and scheme-less
 * relative paths that are not absolute web URLs.
 */
function toWebUrl(value: string): string {
  const secured = toSecureHttpUrl(value);
  return WEB_URL_PATTERN.test(secured) ? secured : '';
}

/**
 * Converts a single raw feed entry into a fully populated IFeedItem.
 *
 * Every field is defaulted so downstream components never dereference a missing
 * `enclosure` - feeds routinely omit it on trailer or bonus entries.
 * @param entry - The raw feed entry
 * @param index - Position in the feed, the key of an entry with nothing else to go by
 * @param usedGuids - Guids already given to earlier entries of the same feed
 * @param read - How the description becomes text
 * @returns A normalized feed item
 */
function toFeedItem(
  entry: Record<string, unknown>,
  index: number,
  usedGuids: Set<string>,
  read: DescriptionReader
): IFeedItem {
  const enclosure = isRecord(entry.enclosure) ? entry.enclosure : {};
  const rawTitle = toText(entry.title);
  const title = rawTitle || 'Untitled episode';
  const pubDate = toText(entry.pubDate);
  // Only web URLs are playable. javascript:, relative paths, and other non-web
  // values never reach the player.
  const rawEnclosureLink = toText(enclosure.link);
  const enclosureLink = toWebUrl(rawEnclosureLink);
  const link = enclosureLink || toWebUrl(toText(entry.link));
  const isItemLink = Boolean(link && (!enclosureLink || enclosure.isItemLink === true));
  const type = isItemLink ? '' : toText(enclosure.type).trim().slice(0, 255);
  const identity = rawTitle || pubDate ? `${rawTitle}-${pubDate}` : '';
  const baseGuid = toText(entry.guid) || link || identity || `item-${index}`;
  const guid = usedGuids.has(baseGuid)
    ? repeatGuid(baseGuid, rawEnclosureLink || pubDate || rawTitle, usedGuids)
    : baseGuid;
  usedGuids.add(guid);

  return defineLazyDescription(
    {
      guid,
      title,
      pubDate,
      enclosure: {
        link,
        duration: parseDuration(enclosure.duration) || parseDuration(entry.duration),
        ...(type ? { type } : {}),
        ...(isItemLink ? { isItemLink: true } : {}),
      },
    },
    toText(entry.description),
    read
  );
}

/**
 * Extracts the raw entry list from a feed response envelope.
 *
 * Handles a bare array, the Podr service's `{ status, feed, items }` envelope,
 * and a nested `{ feed: { items } }` shape. The client does not call rss2json;
 * that service used to return the same envelope (issue #133).
 * @param payload - The parsed JSON response
 * @returns The raw entries, or undefined when no list is present
 */
function findEntries(payload: unknown): readonly unknown[] | undefined {
  if (Array.isArray(payload)) {
    return payload;
  }

  if (!isRecord(payload)) {
    return undefined;
  }

  if (Array.isArray(payload.items)) {
    return payload.items;
  }

  if (isRecord(payload.feed) && Array.isArray(payload.feed.items)) {
    return payload.feed.items;
  }

  return undefined;
}

/**
 * Parses a feed API response into normalized episodes.
 * @param payload - The parsed JSON response from the RSS to JSON API
 * @returns The episodes contained in the response
 * @throws {FeedResponseError} When the response is not a recognizable feed
 */
export function parseFeedResponse(payload: unknown): readonly IFeedItem[] {
  return readFeedItems(payload, toPlainText);
}

function readFeedItems(payload: unknown, read: DescriptionReader): readonly IFeedItem[] {
  if (isRecord(payload) && toText(payload.status).toLowerCase() === 'error') {
    throw new FeedResponseError(toText(payload.message, 'The feed service reported an error'));
  }

  const entries = findEntries(payload);

  if (!entries) {
    throw new FeedResponseError('Feed response did not contain an episode list');
  }

  if (entries.length === 0) {
    return EMPTY_ITEMS;
  }

  const usedGuids = new Set<string>();

  return Object.freeze(
    entries.filter(isRecord).map((entry, index) => toFeedItem(entry, index, usedGuids, read))
  );
}

/**
 * What the feed says about the podcast itself, as opposed to its episodes
 */
export interface IFeedDetails {
  readonly title: string;
  readonly author: string;
  readonly description: string;
  /** The podcast's artwork, for a podcast opened from a link with nothing else known */
  readonly image: string;
}

export const EMPTY_FEED_DETAILS: IFeedDetails = Object.freeze({
  title: '',
  author: '',
  description: '',
  image: '',
});

/**
 * Reads the podcast's own details from a feed response or a persisted copy of
 * them. Never throws: the details are a nicety, and a feed without them still
 * has episodes worth listing.
 * @param payload - A feed response (`{ feed: {...}, items }`) or bare details
 * @returns The details, with absent fields empty
 */
export function parseFeedDetails(payload: unknown): IFeedDetails {
  return readFeedDetails(payload, toPlainText);
}

/**
 * Reads details saved on the device: their description is already text.
 * @param payload - Details as `parseFeedDetails` returned them, from storage
 * @returns The details, with absent fields empty
 */
export function parseStoredFeedDetails(payload: unknown): IFeedDetails {
  return readFeedDetails(payload, readSavedText);
}

function readFeedDetails(payload: unknown, read: DescriptionReader): IFeedDetails {
  if (!isRecord(payload)) {
    return EMPTY_FEED_DETAILS;
  }

  const source = isRecord(payload.feed) ? payload.feed : payload;
  const title = toText(source.title);
  const author = toText(source.author);
  const rawDescription = toText(source.description);
  // RSS nests it as <image><url>; the service flattens it, older shapes did not.
  // Anything other than a web URL is dropped so it cannot be assigned to an img.
  const image = toWebUrl(toText(isRecord(source.image) ? source.image.url : source.image));

  // A description that is the only field has to be read now: markup that leaves
  // no text (`<br>`) is an empty result, the same as a missing description.
  // When the feed already has a title, author or image, the notes wait until
  // the page actually shows them.
  if (!(title || author || image)) {
    const description = rawDescription ? read(rawDescription) : '';

    return description ? Object.freeze({ title, author, description, image }) : EMPTY_FEED_DETAILS;
  }

  return Object.freeze(defineLazyDescription({ title, author, image }, rawDescription, read));
}

/**
 * Parses feed items without throwing, for untrusted local data such as a
 * previously persisted episode list. Saved descriptions are already text and
 * are not decoded again (`readSavedText`).
 * @param payload - The value to interpret as a list of episodes
 * @returns The episodes contained in the value, or an empty list
 */
export function parseStoredFeedItems(payload: unknown): readonly IFeedItem[] {
  try {
    return readFeedItems(payload, readSavedText);
  } catch {
    return EMPTY_ITEMS;
  }
}

/**
 * Where a feed has permanently moved, as reported by the feed service when the
 * publisher answered with a 301 or 308. Readers should store the new address so
 * the old one can eventually be retired.
 * @param payload - A feed response (`{ feed: { redirectedUrl }, items }`)
 * @returns The feed's new web URL, or an empty string when it has not moved
 */
export function parseFeedRedirect(payload: unknown): string {
  if (!isRecord(payload) || !isRecord(payload.feed)) {
    return '';
  }

  const redirectedUrl = toText(payload.feed.redirectedUrl);

  return WEB_URL_PATTERN.test(redirectedUrl) && hasWebHost(redirectedUrl) ? redirectedUrl : '';
}
