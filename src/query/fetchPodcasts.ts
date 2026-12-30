import { IFeedItem } from '../ui/Result';
import { APP_CONFIG, IFeed, ITopPodcast } from '../utils/AppContext';
import {
  IFeedDetails,
  parseFeedDetails,
  parseFeedRedirect,
  parseFeedResponse,
} from '../utils/feed';
import {
  getFeedUrl,
  IResolvedFeed,
  isWebFeedUrl,
  resolveFeed,
  toSecureWebUrl,
} from '../utils/helpers';
import { isAbortError, StatusError } from './queryClient';

interface ISearchResponse {
  readonly results?: ReadonlyArray<unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasLabel(value: unknown): boolean {
  return isRecord(value) && typeof value.label === 'string';
}

/**
 * The chart's entries that can be shown. The chart is iTunes RSS JSON passed
 * through unchanged: it writes a lone entry as an object rather than a list,
 * and each entry is rendered from `title.label` and `id.label`, so one entry
 * without them would take the whole page down.
 */
export function parseTopChart(json: unknown): readonly ITopPodcast[] {
  const entry = isRecord(json) && isRecord(json.feed) ? json.feed.entry : undefined;
  const entries: readonly unknown[] = Array.isArray(entry) ? entry : isRecord(entry) ? [entry] : [];

  return renderableTopPodcasts(entries);
}

/**
 * The entries of a chart list that can be shown, for a list already taken
 * out of the chart, such as one restored from the persisted query cache.
 */
export function renderableTopPodcasts(entries: unknown): readonly ITopPodcast[] {
  if (!Array.isArray(entries)) {
    return [];
  }

  // Cards are keyed by the entry's id, so a podcast listed twice is shown once
  const seen = new Set<string>();

  return entries.filter((candidate: unknown): candidate is ITopPodcast => {
    if (!isRecord(candidate) || !hasLabel(candidate.title) || !hasLabel(candidate.id)) {
      return false;
    }

    const id = (candidate.id as { readonly label: string }).label;

    if (seen.has(id)) {
      return false;
    }

    seen.add(id);
    return true;
  });
}

async function readTopChart(response: Response): Promise<readonly ITopPodcast[]> {
  if (!response.ok) {
    throw new StatusError(response.status);
  }

  return parseTopChart(await response.json());
}

async function fetchTopPodcastsFromApi(signal: AbortSignal): Promise<readonly ITopPodcast[]> {
  const response = await fetch(`${APP_CONFIG.API_BASE_URL}/?q=toppodcasts&limit=10`, { signal });
  return readTopChart(response);
}

/**
 * Loads the top chart.
 * The first load uses the static file written at build time, and falls back
 * to the API when that file is missing. A later refresh, when a chart is
 * already cached, asks the API so the numbers can move without waiting for
 * the next deploy.
 */
export async function fetchTopPodcasts(
  signal: AbortSignal,
  hasCachedChart: boolean
): Promise<readonly ITopPodcast[]> {
  if (hasCachedChart) {
    return fetchTopPodcastsFromApi(signal);
  }

  try {
    const response = await fetch('/top-podcasts.json', { signal });
    return await readTopChart(response);
  } catch (error: unknown) {
    if (signal.aborted || isAbortError(error)) {
      throw error;
    }

    console.error('Failed to load static top podcasts data:', error);
    return fetchTopPodcastsFromApi(signal);
  }
}

/**
 * Keeps a search hit only when it has a web address, and runs artwork through
 * the same HTTPS upgrade the rest of the app uses.
 */
function toSearchFeed(entry: unknown): IFeed | null {
  if (!isRecord(entry) || typeof entry.feedUrl !== 'string') {
    return null;
  }

  const trimmed = entry.feedUrl.trim();
  if (!isWebFeedUrl(trimmed)) {
    return null;
  }

  const feedUrl = toSecureWebUrl(trimmed);

  if (!feedUrl || !isWebFeedUrl(feedUrl)) {
    return null;
  }

  const artistName = typeof entry.artistName === 'string' ? entry.artistName.trim() : '';
  const feed: IFeed = {
    collectionName: typeof entry.collectionName === 'string' ? entry.collectionName : '',
    feedUrl,
    artworkUrl100: toSecureWebUrl(entry.artworkUrl100),
    artworkUrl600: toSecureWebUrl(entry.artworkUrl600),
  };

  return artistName ? { ...feed, artistName } : feed;
}

export async function fetchPodcastSearch(
  term: string,
  limit: number,
  signal: AbortSignal
): Promise<readonly IFeed[]> {
  const params = new URLSearchParams([
    ['q', term],
    ['limit', limit.toString()],
  ]);
  const response = await fetch(`${APP_CONFIG.API_BASE_URL}/?${params.toString()}`, { signal });

  if (!response.ok) {
    throw new StatusError(response.status);
  }

  const json = (await response.json()) as ISearchResponse;
  const results = Array.isArray(json?.results) ? json.results : [];
  const feeds: IFeed[] = [];
  // The catalog can list one feed under two entries, and the HTTPS upgrade
  // makes http and https copies one address. Cards are keyed by it.
  const seen = new Set<string>();

  for (const entry of results) {
    const feed = toSearchFeed(entry);

    if (feed && !seen.has(feed.feedUrl)) {
      seen.add(feed.feedUrl);
      feeds.push(feed);
    }
  }

  return feeds;
}

/**
 * One podcast's episodes plus the metadata a saved entry can be repaired with.
 * `feedUrl` is where the feed lives now; `requestedUrl` is what the listener opened.
 */
export interface IPodcastFeedData {
  readonly episodes: readonly IFeedItem[];
  readonly details: IFeedDetails;
  readonly feedUrl: string;
  readonly requestedUrl: string;
  readonly resolved: IResolvedFeed;
}

export async function fetchPodcastFeed(
  feed: IFeed,
  signal: AbortSignal
): Promise<IPodcastFeedData> {
  const resolved = await resolveFeed(feed.feedUrl, signal);
  const response = await fetch(getFeedUrl(resolved.feedUrl), { signal });

  if (!response.ok) {
    throw new StatusError(response.status);
  }

  const payload: unknown = await response.json();
  const episodes = parseFeedResponse(payload);
  const details = parseFeedDetails(payload);
  // A feed that permanently moved is kept under its new address from now on.
  // One saved as an Apple Podcasts page keeps that; it is resolved afresh each time.
  const movedTo = resolved.feedUrl === feed.feedUrl ? parseFeedRedirect(payload) : '';

  return {
    episodes,
    details,
    feedUrl: movedTo || feed.feedUrl,
    requestedUrl: feed.feedUrl,
    resolved,
  };
}
