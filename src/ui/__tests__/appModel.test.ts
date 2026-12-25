import { ITopPodcast } from '../../utils/AppContext';
import { parseFeedResponse } from '../../utils/feed';
import {
  describeSearchStatus,
  getCollectionUrl,
  getHistoryCollection,
  getLinkedCollection,
  HN_COLLECTION_SLUG,
  toFeed,
  toPersistedEpisodes,
  withFeedDetails,
  withResolvedMetadata,
} from '../appModel';

const base = { active: true, fetching: false, failed: false, term: 'radiolab', count: undefined };

describe('describeSearchStatus', () => {
  test('says nothing without a search', () => {
    expect(describeSearchStatus({ ...base, active: false, count: 3 })).toBe('');
  });

  test('says nothing before the first answer', () => {
    expect(describeSearchStatus(base)).toBe('');
  });

  test('announces a search in flight, ahead of the previous results it keeps on screen', () => {
    expect(describeSearchStatus({ ...base, fetching: true, count: 4 })).toBe('Searching…');
  });

  test('counts the results', () => {
    expect(describeSearchStatus({ ...base, count: 1 })).toBe('1 podcast found for “radiolab”');
    expect(describeSearchStatus({ ...base, count: 12 })).toBe('12 podcasts found for “radiolab”');
  });

  test('says so when nothing matched, which the page itself does not show', () => {
    expect(describeSearchStatus({ ...base, count: 0 })).toBe('No podcasts found for “radiolab”');
  });

  test('reports a failed search', () => {
    expect(describeSearchStatus({ ...base, failed: true })).toMatch(/^Search failed/);
  });
});

describe('toPersistedEpisodes', () => {
  // The 280 limit counts UTF-16 code units, so a plain slice can cut an emoji
  // in half. The saved summary would end in a lone surrogate (shown as U+FFFD).
  it('does not split a surrogate pair at the 280 character cut', () => {
    const description = `${'a'.repeat(279)}😀 and more text after the emoji`;
    const [item] = parseFeedResponse({ items: [{ guid: 'g', title: 't', description }] });
    const [persisted] = toPersistedEpisodes([item]) as Array<{ description: string }>;

    // The whole emoji goes, rather than half of it
    expect(persisted.description).toBe(`${'a'.repeat(279)}…`);
  });
});

describe('collection URL and history helpers', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
  });

  test('recognizes ?collection=hn and ignores unknown slugs', () => {
    expect(getLinkedCollection('?collection=hn')).toBe(HN_COLLECTION_SLUG);
    expect(getLinkedCollection('?collection=hn&feed=https://example.com/a.rss')).toBe(
      HN_COLLECTION_SLUG
    );
    expect(getLinkedCollection('?collection=other')).toBeNull();
    expect(getLinkedCollection('')).toBeNull();
  });

  test('builds collection URLs without ?feed while preserving unrelated params', () => {
    window.history.replaceState(null, '', '/?debug=1&feed=https%3A%2F%2Fexample.com%2Fa.rss');

    expect(getCollectionUrl(HN_COLLECTION_SLUG)).toBe('/?debug=1&collection=hn');
    expect(getCollectionUrl(null)).toBe('/?debug=1');
  });

  test('reads collection state from history entries safely', () => {
    expect(getHistoryCollection({ podrCollection: HN_COLLECTION_SLUG })).toBe(HN_COLLECTION_SLUG);
    expect(getHistoryCollection({ podrCollection: 'unknown' })).toBeNull();
    expect(getHistoryCollection(null)).toBeNull();
  });
});

describe('toFeed', () => {
  const podcast = (images: unknown) =>
    ({
      title: { label: 'Show - Artist' },
      id: { label: 'https://podcasts.apple.com/us/podcast/show/id1' },
      'im:image': images,
    }) as unknown as ITopPodcast;

  test('picks the largest image, or the smallest on a slow link', () => {
    const images = [{ label: 'https://img/55.jpg' }, { label: 'https://img/170.jpg' }];
    expect(toFeed(podcast(images), false).artworkUrl600).toBe('https://img/170.jpg');
    expect(toFeed(podcast(images), true).artworkUrl100).toBe('https://img/55.jpg');
  });

  test('reads a lone image written as an object, as the chart writes a lone entry', () => {
    expect(toFeed(podcast({ label: 'https://img/one.jpg' }), false).artworkUrl100).toBe(
      'https://img/one.jpg'
    );
  });

  test.each([[undefined], [[]], [[null]], [[{}]], [[{ label: 5 }]], ['https://img/x.jpg']])(
    'has no artwork for %p, rather than throwing',
    (images: unknown) => {
      expect(toFeed(podcast(images), false).artworkUrl100).toBe('');
      expect(toFeed(podcast(images), true).artworkUrl100).toBe('');
    }
  );
});

describe('withResolvedMetadata', () => {
  const legacyFeed = {
    collectionName: 'https://podcasts.apple.com/us/podcast/show/id1',
    feedUrl: 'https://podcasts.apple.com/us/podcast/show/id1',
    artworkUrl100: '',
    artworkUrl600: '',
    artistName: 'Host',
  };

  test('upgrades HTTP artwork to HTTPS and preserves artistName', () => {
    expect(
      withResolvedMetadata(legacyFeed, {
        feedUrl: 'https://example.com/feed.xml',
        collectionName: 'Show',
        artworkUrl: 'http://cdn.example.com/600.jpg',
      })
    ).toEqual({
      collectionName: 'Show',
      feedUrl: legacyFeed.feedUrl,
      artworkUrl100: 'https://cdn.example.com/600.jpg',
      artworkUrl600: 'https://cdn.example.com/600.jpg',
      artistName: 'Host',
    });
  });

  test.each(['javascript:alert(1)', '/relative/600.jpg', 'not-a-url'])(
    'ignores non-web resolved artwork %s so feed details can still supply artwork',
    (unsafeArtwork: string) => {
      const resolved = withResolvedMetadata(legacyFeed, {
        feedUrl: 'https://example.com/feed.xml',
        collectionName: 'Show',
        artworkUrl: unsafeArtwork,
      });

      expect(resolved).toEqual({
        collectionName: 'Show',
        feedUrl: legacyFeed.feedUrl,
        artworkUrl100: '',
        artworkUrl600: '',
        artistName: 'Host',
      });

      const presented = withFeedDetails(resolved, {
        title: 'Show',
        author: '',
        description: '',
        image: 'https://cdn.example.com/rss-art.jpg',
      });

      expect(presented.artworkUrl100).toBe('https://cdn.example.com/rss-art.jpg');
      expect(presented.artworkUrl600).toBe('https://cdn.example.com/rss-art.jpg');
    }
  );
});
