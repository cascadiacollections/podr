import { trimPersistedQueryData } from '../../query/persister';
/**
 * Seeded (deterministic) fuzz of everything that reads untrusted JSON (feed
 * responses and localStorage) plus the trimming done before episodes are
 * persisted.
 */
import { parseResultsFeed, toPersistedEpisodes } from '../../ui/appModel';
import {
  parseFeedDetails,
  parseFeedResponse,
  parseStoredFeedItems,
  FeedResponseError,
} from '../feed';
import { parseStoredFeeds } from '../helpers';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const KEYS = [
  'items',
  'feed',
  'status',
  'message',
  'guid',
  'title',
  'pubDate',
  'link',
  'enclosure',
  'duration',
  'description',
  'feedUrl',
  'collectionName',
  'artworkUrl100',
  'artworkUrl600',
  'artistName',
  'image',
  'url',
  'author',
  'redirectedUrl',
  '__proto__',
  'constructor',
  'toString',
];
const STRINGS = [
  '',
  ' ',
  'error',
  'https://x.test/a',
  'http://x.test/b',
  'javascript:alert(1)',
  '//cdn/x',
  '1:02:03',
  '<p>hi</p>',
  '&amp;',
  '<!-->x',
  '\u0000',
  '😀'.repeat(200),
  'NaN',
  '-1',
  'Infinity',
];

function value(rand: () => number, depth: number): unknown {
  const r = rand();
  if (depth > 3 || r < 0.3) {
    const pick = Math.floor(rand() * 8);
    return [null, true, 0, -1, NaN, Infinity, 1e308, STRINGS[Math.floor(rand() * STRINGS.length)]][
      pick
    ];
  }
  if (r < 0.55) {
    return Array.from({ length: Math.floor(rand() * 4) }, () => value(rand, depth + 1));
  }
  const obj: Record<string, unknown> = {};
  const n = Math.floor(rand() * 5);
  for (let i = 0; i < n; i++) {
    obj[KEYS[Math.floor(rand() * KEYS.length)]] = value(rand, depth + 1);
  }
  return obj;
}

describe('untrusted JSON readers', () => {
  it('never throw (except FeedResponseError) on 5000 seeded values, after a JSON round trip', () => {
    const rand = mulberry32(42);
    for (let i = 0; i < 5000; i++) {
      const v = JSON.parse(JSON.stringify(value(rand, 0)) ?? 'null');
      try {
        const items = parseFeedResponse(v);
        for (const item of items) {
          expect(typeof item.description).toBe('string');
          expect(typeof item.guid).toBe('string');
          expect(Number.isFinite(item.enclosure.duration)).toBe(true);
          expect(
            item.enclosure.link === '' ||
              item.enclosure.link.startsWith('https://') ||
              !/^[a-z]+:/i.test(item.enclosure.link)
          ).toBe(true);
        }
        toPersistedEpisodes(items);
      } catch (error) {
        expect(error).toBeInstanceOf(FeedResponseError);
      }
      parseStoredFeedItems(v);
      const details = parseFeedDetails(v);
      expect(typeof details.description).toBe('string');
      parseStoredFeeds(v);
      parseResultsFeed(v);
      trimPersistedQueryData(v);
    }
  });
});
