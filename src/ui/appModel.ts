import { IFeed, ITopPodcast } from '../utils/AppContext';
import { EMPTY_FEED_DETAILS, IFeedDetails, parseStoredFeedDetails } from '../utils/feed';
import { hasWebHost, IResolvedFeed, toSecureWebUrl } from '../utils/helpers';
import { IFeedItem } from './Result';

export const OFFLINE_MESSAGE =
  'You are offline. Showing the podcasts and episodes already saved on this device.';

/**
 * Episodes kept in local storage. A feed can return hundreds, and every one of them
 * is parsed again on the next cold start - on a low-power device that parse is felt.
 * The rest are one fetch away.
 */
const MAX_PERSISTED_EPISODES = 60;

/**
 * Characters of each episode description kept in local storage: enough for the
 * two-line summary the list shows, without persisting entire show notes.
 */
const MAX_PERSISTED_DESCRIPTION = 280;

/**
 * Which podcast the loaded episodes belong to, and what its feed says about
 * itself. Kept beside the episodes so neither is ever shown under another
 * podcast's name.
 */
export interface IResultsFeed extends IFeedDetails {
  readonly feedUrl: string;
}

const NO_RESULTS_FEED: IResultsFeed = Object.freeze({ ...EMPTY_FEED_DETAILS, feedUrl: '' });

export const parseResultsFeed = (value: unknown): IResultsFeed => {
  const rawFeedUrl = (value as { feedUrl?: unknown } | null)?.feedUrl;
  const feedUrl = typeof rawFeedUrl === 'string' ? rawFeedUrl.trim() : '';

  return feedUrl && HTTP_URL_PATTERN.test(feedUrl) && hasWebHost(feedUrl)
    ? Object.freeze({ ...parseStoredFeedDetails(value), feedUrl })
    : NO_RESULTS_FEED;
};

/**
 * The history entry for an open podcast. Carrying the whole feed lets Back,
 * Forward and a reload reopen it without looking anything up.
 */
export interface IPodcastHistoryState {
  readonly podrFeed?: IFeed;
  /** Which curated collection is open (or behind an open podcast). */
  readonly podrCollection?: ICollectionSlug;
  /**
   * Whether the app pushed this entry over a previous in-app entry. A view
   * opened from a shared link has no prior entry behind it, and going back
   * from it must not leave the site.
   */
  readonly podrPushed?: boolean;
}

/**
 * Curated collections addressable via `/?collection=<slug>`.
 */
export const HN_COLLECTION_SLUG = 'hn' as const;

export type ICollectionSlug = typeof HN_COLLECTION_SLUG;

const COLLECTION_PARAM = 'collection';

export const isCollectionSlug = (value: unknown): value is ICollectionSlug =>
  value === HN_COLLECTION_SLUG;

/**
 * The query parameter that makes a podcast linkable: `/?feed=<feed URL>`.
 * A query rather than a path, so every deployment's single-page fallback
 * serves it without new rewrite rules.
 */
const FEED_PARAM = 'feed';

const HTTP_URL_PATTERN = /^https?:\/\//i;

/**
 * The page URL with the podcast parameter set, or removed for the browse view.
 * Other parameters, such as `?collection=hn` or `?debug=`, are kept.
 */
export const getPageUrl = (feedUrl?: string): string => {
  const url = new URL(window.location.href);

  if (feedUrl) {
    url.searchParams.set(FEED_PARAM, feedUrl);
  } else {
    url.searchParams.delete(FEED_PARAM);
  }

  return `${url.pathname}${url.search}${url.hash}`;
};

/**
 * The page URL for a curated collection (`/?collection=hn`), or back to the
 * browse view when omitted. Clears any open `?feed=` parameter while keeping
 * unrelated parameters.
 */
export const getCollectionUrl = (collection?: ICollectionSlug | null): string => {
  const url = new URL(window.location.href);
  url.searchParams.delete(FEED_PARAM);

  if (collection) {
    url.searchParams.set(COLLECTION_PARAM, collection);
  } else {
    url.searchParams.delete(COLLECTION_PARAM);
  }

  return `${url.pathname}${url.search}${url.hash}`;
};

/**
 * The feed a shared link points at, if it names a web URL
 */
export const getLinkedFeedUrl = (): string | null => {
  const feedUrl = new URLSearchParams(window.location.search).get(FEED_PARAM)?.trim();

  return feedUrl && HTTP_URL_PATTERN.test(feedUrl) && hasWebHost(feedUrl) ? feedUrl : null;
};

/**
 * The curated collection named in the URL query string, if recognized.
 */
export const getLinkedCollection = (
  search: string = window.location.search
): ICollectionSlug | null => {
  const slug = new URLSearchParams(search).get(COLLECTION_PARAM)?.trim();

  return isCollectionSlug(slug) ? slug : null;
};

/**
 * Fills a feed's missing name, artwork and maker from what the feed says about
 * itself - all a podcast opened from a link has to go on. Returns the original
 * feed when nothing is missing.
 */
export const withFeedDetails = (feed: IFeed, details: IFeedDetails): IFeed => {
  const needsName = !feed.collectionName || HTTP_URL_PATTERN.test(feed.collectionName);
  const collectionName = needsName && details.title ? details.title : feed.collectionName;
  const image = toSecureWebUrl(details.image);
  const artworkUrl100 = feed.artworkUrl100 || image;
  const artworkUrl600 = feed.artworkUrl600 || image;
  const artistName = feed.artistName || details.author || undefined;

  if (
    collectionName === feed.collectionName &&
    artworkUrl100 === feed.artworkUrl100 &&
    artworkUrl600 === feed.artworkUrl600 &&
    artistName === feed.artistName
  ) {
    return feed;
  }

  return {
    ...feed,
    collectionName,
    artworkUrl100,
    artworkUrl600,
    artistName,
  };
};

export const getHistoryFeed = (state: unknown): IFeed | null => {
  const feed = (state as Partial<IPodcastHistoryState> | null)?.podrFeed;
  const rawFeedUrl = feed?.feedUrl;
  const feedUrl = typeof rawFeedUrl === 'string' ? rawFeedUrl.trim() : '';

  if (!feed || !feedUrl || !HTTP_URL_PATTERN.test(feedUrl) || !hasWebHost(feedUrl)) {
    return null;
  }

  const collectionName = typeof feed.collectionName === 'string' ? feed.collectionName : '';
  const artworkUrl100 = toSecureWebUrl(feed.artworkUrl100);
  const artworkUrl600 = toSecureWebUrl(feed.artworkUrl600);

  if (
    feedUrl === feed.feedUrl &&
    collectionName === feed.collectionName &&
    artworkUrl100 === feed.artworkUrl100 &&
    artworkUrl600 === feed.artworkUrl600
  ) {
    return feed;
  }

  return {
    ...feed,
    collectionName,
    feedUrl,
    artworkUrl100,
    artworkUrl600,
  };
};

export const getHistoryCollection = (state: unknown): ICollectionSlug | null => {
  const collection = (state as Partial<IPodcastHistoryState> | null)?.podrCollection;

  return isCollectionSlug(collection) ? collection : null;
};

export const scrollToPosition = (top: number): void => {
  try {
    window.scrollTo({ top, behavior: 'auto' });
  } catch {
    // Not every environment implements scrolling; position is a nicety
  }
};

/**
 * Cuts text to at most `max` UTF-16 code units without splitting a surrogate
 * pair, which would leave half an emoji that renders as U+FFFD.
 */
const truncateUtf16 = (text: string, max: number): string => {
  const last = text.charCodeAt(max - 1);
  const end = last >= 0xd800 && last <= 0xdbff ? max - 1 : max;
  return text.slice(0, end);
};

/**
 * Trims the episode list before it is persisted, keeping only as much of each
 * description as the list's summary shows.
 */
export const toPersistedEpisodes = (items: ReadonlyArray<IFeedItem>): ReadonlyArray<unknown> =>
  items.slice(0, MAX_PERSISTED_EPISODES).map((item: IFeedItem) => ({
    guid: item.guid,
    title: item.title,
    pubDate: item.pubDate,
    description:
      item.description.length > MAX_PERSISTED_DESCRIPTION
        ? `${truncateUtf16(item.description, MAX_PERSISTED_DESCRIPTION).trimEnd()}…`
        : item.description,
    enclosure: item.enclosure,
  }));

/**
 * Picks artwork from an iTunes top-podcasts entry: the largest available, or the
 * smallest when the connection is constrained.
 * The feed normally offers three sizes, but the list length is not guaranteed,
 * and like the chart's entries, a lone image is written as an object.
 */
const getTopPodcastArtwork = (podcast: ITopPodcast, preferSmall: boolean): string => {
  const raw: unknown = podcast['im:image'];
  const images: readonly unknown[] = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const image = (preferSmall ? images[0] : images[images.length - 1]) as
    | { readonly label?: unknown }
    | null
    | undefined;
  const label = image?.label;

  return typeof label === 'string' ? toSecureWebUrl(label) : '';
};

/**
 * Fills in a feed's missing name and artwork from a resolution result, keeping
 * `feedUrl` so the entry's identity - and its place in the library - is unchanged.
 * Returns the original feed when there is nothing to repair.
 */
export const withResolvedMetadata = (feed: IFeed, resolved: IResolvedFeed): IFeed => {
  const needsName = !feed.collectionName || HTTP_URL_PATTERN.test(feed.collectionName);
  const collectionName =
    needsName && resolved.collectionName ? resolved.collectionName : feed.collectionName;
  const artworkUrl = toSecureWebUrl(resolved.artworkUrl);
  const artworkUrl100 = feed.artworkUrl100 || artworkUrl;
  const artworkUrl600 = feed.artworkUrl600 || artworkUrl;

  if (
    collectionName === feed.collectionName &&
    artworkUrl100 === feed.artworkUrl100 &&
    artworkUrl600 === feed.artworkUrl600
  ) {
    return feed;
  }

  return {
    ...feed,
    collectionName,
    artworkUrl100,
    artworkUrl600,
  };
};

/**
 * Presents a top podcast as a feed so a single card component serves every grid.
 * `feedUrl` is the podcast's Apple Podcasts page, resolved to RSS when opened.
 */
export const toFeed = (podcast: ITopPodcast, preferSmall: boolean): IFeed => {
  const artwork = getTopPodcastArtwork(podcast, preferSmall);

  return {
    // The title is "<name> - <artist>"; the separate fields read better on a card
    collectionName: podcast['im:name']?.label || podcast.title.label,
    feedUrl: podcast.id.label,
    artworkUrl100: artwork,
    artworkUrl600: artwork,
    artistName: podcast['im:artist']?.label,
  };
};

/**
 * What the search is doing, for a polite live region. Results replace the
 * grids as the listener types, without a page change or a focus move, so a
 * screen reader would otherwise hear nothing at all, including when a term
 * finds nothing (WCAG 4.1.3).
 * @returns The sentence to announce, or an empty string when there is no search
 */
export const describeSearchStatus = ({
  active,
  fetching,
  failed,
  term,
  count,
}: {
  /** Whether the field holds a term long enough to search */
  readonly active: boolean;
  readonly fetching: boolean;
  readonly failed: boolean;
  /** The term the shown results belong to */
  readonly term: string;
  /** How many results that term found, or undefined before any answer */
  readonly count: number | undefined;
}): string => {
  if (!active) {
    return '';
  }

  if (fetching) {
    return 'Searching…';
  }

  if (failed) {
    return 'Search failed. Check your connection and try again.';
  }

  if (count === undefined) {
    return '';
  }

  if (count === 0) {
    return `No podcasts found for “${term}”`;
  }

  return count === 1 ? `1 podcast found for “${term}”` : `${count} podcasts found for “${term}”`;
};
