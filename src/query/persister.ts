import { DehydratedState, hashKey, QueryKey } from '@tanstack/preact-query';
import { removeOldestQuery } from '@tanstack/preact-query-persist-client';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { PersistedClient, Persister } from '@tanstack/query-persist-client-core';

import { toPersistedEpisodes } from '../ui/appModel';
import { IFeedItem } from '../ui/Result';
import { parseFeedDetails, parseStoredFeedItems } from '../utils/feed';
import { parseStoredFeeds, toSecureHttpUrl } from '../utils/helpers';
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
    details: parseFeedDetails(data.details),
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
 * Persists successful queries to localStorage so a reload, including one that
 * starts offline, can paint the last chart, search, and feeds immediately.
 * A full disk drops the oldest query and retries rather than failing the save.
 */
export function createPodrQueryPersister(): Persister {
  return createAsyncStoragePersister({
    storage: typeof window === 'undefined' ? undefined : window.localStorage,
    key: QUERY_CACHE_KEY,
    throttleTime: 1000,
    retry: removeOldestQuery,
    deserialize: (cached: string) => parsePersistedClient(JSON.parse(cached)),
  });
}
