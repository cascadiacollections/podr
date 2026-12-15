import { DehydratedState, hashKey, QueryKey } from '@tanstack/preact-query';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type {
  PersistedClient,
  Persister,
  PersistRetryer,
} from '@tanstack/query-persist-client-core';

import { toPersistedEpisodes } from '../ui/appModel';
import { IFeedItem } from '../ui/Result';
import { parseStoredFeedDetails, parseStoredFeedItems } from '../utils/feed';
import { parseStoredFeeds, toSecureHttpUrl } from '../utils/helpers';
import { getLocalStorage } from '../utils/storage';
import { renderableTopPodcasts } from './fetchPodcasts';
import { QUERY_CACHE_KEY } from './queryClient';

interface IPersistableFeed {
  readonly episodes: readonly IFeedItem[];
  readonly feedUrl: string;
  readonly requestedUrl: string;
}

function isPersistableFeed(data: unknown): data is IPersistableFeed {
  if (typeof data !== 'object' || data === null) {
    return false;
  }

  const candidate = data as Partial<IPersistableFeed>;
  return Array.isArray(candidate.episodes) && typeof candidate.feedUrl === 'string';
}

/**
 * Episode lists are the bulky part of the cache. The on-screen list only shows
 * a short summary, so the copy written to disk is trimmed the same way the
 * last-opened feed always was. The in-memory cache is left intact.
 */
export function trimPersistedQueryData(data: unknown): unknown {
  if (!isPersistableFeed(data)) {
    return data;
  }

  const oversized =
    data.episodes.length > 60 ||
    data.episodes.some((episode: IFeedItem) => episode.description.length > 280);

  if (!oversized) {
    return data;
  }

  return {
    ...data,
    episodes: toPersistedEpisodes(data.episodes),
  };
}

type DehydratedQuery = DehydratedState['queries'][number];

const WEB_URL_PATTERN = /^https?:\/\//i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isWebUrl(value: unknown): value is string {
  return typeof value === 'string' && WEB_URL_PATTERN.test(value);
}

/**
 * A feed query's data as the app reads it, or undefined when it is not one.
 * Episodes and details go through the same parsers as the last-opened feed.
 */
function restoreFeedData(data: unknown): unknown {
  if (
    !isRecord(data) ||
    !isWebUrl(data.feedUrl) ||
    !isWebUrl(data.requestedUrl) ||
    !Array.isArray(data.episodes)
  ) {
    return undefined;
  }

  const resolved = isRecord(data.resolved) ? data.resolved : {};
  const collectionName = resolved.collectionName;
  const artworkUrl = toSecureHttpUrl(resolved.artworkUrl);

  return {
    episodes: parseStoredFeedItems(data.episodes),
    details: parseStoredFeedDetails(data.details),
    feedUrl: data.feedUrl,
    requestedUrl: data.requestedUrl,
    resolved: {
      feedUrl: isWebUrl(resolved.feedUrl) ? resolved.feedUrl : data.feedUrl,
      ...(typeof collectionName === 'string' && collectionName ? { collectionName } : {}),
      ...(artworkUrl ? { artworkUrl } : {}),
    },
  };
}

/** The data to restore for one query key, or undefined to leave the query out. */
function restoreQueryData(queryKey: QueryKey, data: unknown): unknown {
  switch (queryKey[0]) {
    case 'top-podcasts': {
      const chart = renderableTopPodcasts(data);
      return chart.length > 0 ? chart : undefined;
    }
    case 'feed':
      return restoreFeedData(data);
    case 'search':
      return isRecord(data) && typeof data.term === 'string' && Array.isArray(data.feeds)
        ? { term: data.term, feeds: parseStoredFeeds(data.feeds) }
        : undefined;
    default:
      // Only the queries above are rendered from the cache. Anything else is
      // from another build and is fetched again rather than trusted.
      return undefined;
  }
}

function restoreQuery(candidate: unknown, now: number): DehydratedQuery | undefined {
  if (!isRecord(candidate) || !Array.isArray(candidate.queryKey) || !isRecord(candidate.state)) {
    return undefined;
  }

  const queryKey = candidate.queryKey as QueryKey;
  const { status, dataUpdatedAt } = candidate.state;

  if (
    status !== 'success' ||
    typeof dataUpdatedAt !== 'number' ||
    !Number.isFinite(dataUpdatedAt)
  ) {
    return undefined;
  }

  const data = restoreQueryData(queryKey, candidate.state.data);

  if (data === undefined) {
    return undefined;
  }

  // Rebuilt rather than spread: the hash is what the cache files the query
  // under, and a stored one could file it under another key's hash. A time
  // in the future would keep the data fresh, and unrefreshed, indefinitely.
  return {
    queryKey,
    queryHash: hashKey(queryKey),
    state: {
      data,
      dataUpdateCount: 1,
      dataUpdatedAt: Math.min(dataUpdatedAt, now),
      error: null,
      errorUpdateCount: 0,
      errorUpdatedAt: 0,
      fetchFailureCount: 0,
      fetchFailureReason: null,
      fetchMeta: null,
      isInvalidated: false,
      status: 'success',
      fetchStatus: 'idle',
    },
    dehydratedAt: now,
  };
}

/**
 * Reads the persisted cache back. It is data from disk, possibly from another
 * build: restored queries are rendered without being fetched, so one the page
 * cannot draw would take it down on every load until the cache expired. Each
 * query is checked the way a fresh response is, and one that fails is left
 * out and fetched. A value that is not a cache at all throws, which discards it.
 */
export function parsePersistedClient(value: unknown, now: number = Date.now()): PersistedClient {
  if (
    !isRecord(value) ||
    !isRecord(value.clientState) ||
    !Array.isArray(value.clientState.queries)
  ) {
    throw new TypeError('The persisted query cache is not a query client');
  }

  const queries: DehydratedQuery[] = [];

  for (const candidate of value.clientState.queries) {
    const query = restoreQuery(candidate, now);

    if (query) {
      queries.push(query);
    }
  }

  return {
    buster: typeof value.buster === 'string' ? value.buster : '',
    timestamp: typeof value.timestamp === 'number' ? value.timestamp : 0,
    clientState: { mutations: [], queries },
  };
}

/**
 * Each query's JSON, written once per save. A save that does not fit is
 * retried with fewer queries, and the library serializes the whole client
 * again for every attempt; keyed by the dehydrated query, which a retry
 * passes along unchanged, only the envelope is rebuilt. Null marks a query
 * that cannot be written (a cycle, a BigInt), which is left out of the save
 * rather than failing all of it.
 */
const queryJson = new WeakMap<DehydratedQuery, string | null>();

function serializeQuery(query: DehydratedQuery): string | null {
  let json = queryJson.get(query);

  if (json === undefined) {
    try {
      json = JSON.stringify(query) ?? null;
    } catch {
      json = null;
    }

    queryJson.set(query, json);
  }

  return json;
}

/**
 * The same JSON as `JSON.stringify(client)`, built from each query's cached
 * JSON. A query that cannot be serialized is dropped.
 */
export function serializePersistedClient(client: PersistedClient): string {
  const queries = client.clientState.queries
    .map(serializeQuery)
    .filter((json: string | null): json is string => json !== null);

  return (
    `{"buster":${JSON.stringify(client.buster)},` +
    `"timestamp":${JSON.stringify(client.timestamp)},` +
    `"clientState":{"mutations":${JSON.stringify(client.clientState.mutations)},` +
    `"queries":[${queries.join(',')}]}}`
  );
}

/** Attempts per save, the first included, before a full disk is given up on. */
export const MAX_SAVE_ATTEMPTS = 8;

/** Whether a storage write failed for lack of room, as each engine reports it. */
export function isQuotaError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }

  const { name, code } = error as { name?: unknown; code?: unknown };
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    code === 22 ||
    code === 1014
  );
}

/**
 * What to try after a save failed.
 *
 * Only a full disk is worth another attempt: storage that is disabled or
 * broken fails the same way with less in it. Each attempt drops the oldest
 * queries until what is left is at most half the size that did not fit, so a
 * cache of many feeds settles in a few writes rather than one per query. The
 * last attempt writes no queries at all, which replaces a stale cache with an
 * empty one instead of leaving it to be restored.
 */
export const shrinkPersistedClient: PersistRetryer = ({ persistedClient, error, errorCount }) => {
  const { queries } = persistedClient.clientState;

  if (!isQuotaError(error) || queries.length === 0 || errorCount >= MAX_SAVE_ATTEMPTS) {
    return undefined;
  }

  const sizes = queries.map((query: DehydratedQuery) => serializeQuery(query)?.length ?? 0);
  const total = sizes.reduce((sum: number, size: number) => sum + size, 0);
  const oldestFirst = queries
    .map((query: DehydratedQuery, index: number) => ({ index, at: query.state.dataUpdatedAt }))
    .sort((a, b) => a.at - b.at);
  const dropped = new Set<number>();
  let remaining = total;

  for (const { index } of oldestFirst) {
    if (dropped.size > 0 && remaining <= total / 2 && errorCount < MAX_SAVE_ATTEMPTS - 1) {
      break;
    }

    dropped.add(index);
    remaining -= sizes[index];
  }

  return {
    ...persistedClient,
    clientState: {
      ...persistedClient.clientState,
      queries: queries.filter((_: DehydratedQuery, index: number) => !dropped.has(index)),
    },
  };
};

/**
 * Persists successful queries to localStorage so a reload, including one that
 * starts offline, can paint the last chart, search, and feeds immediately.
 * A full disk drops the oldest queries and retries rather than failing the
 * save (`shrinkPersistedClient`); any other storage failure gives up at once.
 */
export function createPodrQueryPersister(): Persister {
  return createAsyncStoragePersister({
    // None outside a browser or where storage is refused: nothing is saved
    storage: getLocalStorage(),
    key: QUERY_CACHE_KEY,
    throttleTime: 1000,
    serialize: serializePersistedClient,
    retry: shrinkPersistedClient,
    deserialize: (cached: string) => parsePersistedClient(JSON.parse(cached)),
  });
}
