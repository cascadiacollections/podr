import { ITopPodcast } from '../../utils/AppContext';
import { EMPTY_FEED_DETAILS, parseFeedResponse } from '../../utils/feed';
import {
  describeSearchStatus,
  getCollectionUrl,
  getHistoryCollection,
  getHistoryFeed,
  getLinkedCollection,
  getLinkedFeedUrl,
  HN_COLLECTION_SLUG,
  parseResultsFeed,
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

describe('withFeedDetails', () => {
  const feed = {
    collectionName: 'Example Podcast',
    feedUrl: 'https://example.com/feed.rss',
    artworkUrl100: 'https://example.com/thumbnail.jpg',
    artworkUrl600: '',
  };
  const details = { ...EMPTY_FEED_DETAILS, image: 'https://example.com/cover.jpg' };

  test('uses feed artwork when only the large image is missing', () => {
    expect(withFeedDetails(feed, details)).toEqual({ ...feed, artworkUrl600: details.image });
  });

  test('keeps the existing large image and returns the original feed', () => {
    const completeFeed = { ...feed, artworkUrl600: 'https://example.com/large.jpg' };
    expect(withFeedDetails(completeFeed, details)).toBe(completeFeed);
  });

  test('upgrades http feed artwork and drops non-web feed artwork', () => {
    expect(
      withFeedDetails(feed, { ...EMPTY_FEED_DETAILS, image: 'http://example.com/cover.jpg' })
    ).toEqual({
      ...feed,
      artworkUrl600: 'https://example.com/cover.jpg',
    });

    expect(withFeedDetails(feed, { ...EMPTY_FEED_DETAILS, image: 'javascript:alert(1)' })).toBe(
      feed
    );
  });
});

describe('withResolvedMetadata', () => {
  const baseFeed = {
    collectionName: 'Example Podcast',
    feedUrl: 'https://podcasts.apple.com/us/podcast/example/id123',
    artworkUrl100: 'https://example.com/thumbnail.jpg',
    artworkUrl600: '',
    artistName: 'Example Maker',
  };

  test('fills missing large artwork without dropping artistName or overwriting valid fields', () => {
    const resolved = {
      feedUrl: 'https://example.com/feed.rss',
      collectionName: 'Resolved Name',
      artworkUrl: 'http://example.com/cover-600.jpg',
    };

    expect(withResolvedMetadata(baseFeed, resolved)).toEqual({
      ...baseFeed,
      artworkUrl600: 'https://example.com/cover-600.jpg',
    });
  });

  test('preserves artistName when repairing a legacy URL title and missing artwork', () => {
    const legacy = {
      collectionName: 'https://podcasts.apple.com/us/podcast/example/id123',
      feedUrl: 'https://podcasts.apple.com/us/podcast/example/id123',
      artworkUrl100: '',
      artworkUrl600: '',
      artistName: 'Example Maker',
    };
    const resolved = {
      feedUrl: 'https://example.com/feed.rss',
      collectionName: 'The Example Show',
      artworkUrl: 'https://example.com/cover-600.jpg',
    };

    expect(withResolvedMetadata(legacy, resolved)).toEqual({
      ...legacy,
      collectionName: 'The Example Show',
      artworkUrl100: 'https://example.com/cover-600.jpg',
      artworkUrl600: 'https://example.com/cover-600.jpg',
    });
  });

  test('fills an empty collectionName and ignores non-web resolved artwork', () => {
    const unnamed = {
      ...baseFeed,
      collectionName: '',
      artworkUrl600: 'https://example.com/large.jpg',
    };
    const resolved = {
      feedUrl: 'https://example.com/feed.rss',
      collectionName: 'Named Show',
      artworkUrl: 'javascript:alert(1)',
    };

    expect(withResolvedMetadata(unnamed, resolved)).toEqual({
      ...unnamed,
      collectionName: 'Named Show',
    });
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

  test('rejects hostless, malformed, control-character, or oversized ?feed URLs', () => {
    const oversized = `https://example.com/${'a'.repeat(2048)}`;
    for (const badUrl of [
      'http://',
      'https://',
      'https://:80/a',
      'https://[oops/feed.xml',
      'https://example.com/feed\n.rss',
      'https://example.com/feed\t.rss',
      'https://example.com/feed\r.rss',
      'https://example.com/feed\u0000.rss',
      'https://example.com/feed\u007f.rss',
      oversized,
    ]) {
      window.history.replaceState(null, '', `/?feed=${encodeURIComponent(badUrl)}`);
      expect(getLinkedFeedUrl()).toBeNull();
    }

    window.history.replaceState(null, '', '/?feed=https%3A%2F%2Fexample.com%2Ffeed.rss');
    expect(getLinkedFeedUrl()).toBe('https://example.com/feed.rss');
  });

  test('reads collection state from history entries safely', () => {
    expect(getHistoryCollection({ podrCollection: HN_COLLECTION_SLUG })).toBe(HN_COLLECTION_SLUG);
    expect(getHistoryCollection({ podrCollection: 'unknown' })).toBeNull();
    expect(getHistoryCollection(null)).toBeNull();
  });

  test('validates feed URL and sanitizes artwork in history state entries', () => {
    const valid = {
      collectionName: 'Example Show',
      feedUrl: 'https://example.com/feed.rss',
      artworkUrl100: 'https://example.com/100.jpg',
      artworkUrl600: 'https://example.com/600.jpg',
    };
    expect(getHistoryFeed({ podrFeed: valid })).toBe(valid);

    expect(
      getHistoryFeed({
        podrFeed: {
          collectionName: 123 as unknown as string,
          feedUrl: '  https://example.com/feed.rss  ',
          artworkUrl100: 'http://cdn.example.com/100.jpg',
          artworkUrl600: 'javascript:alert(1)',
        },
      })
    ).toEqual({
      collectionName: '',
      feedUrl: 'https://example.com/feed.rss',
      artworkUrl100: 'https://cdn.example.com/100.jpg',
      artworkUrl600: '',
    });

    for (const badUrl of [
      '',
      '   ',
      'javascript:alert(1)',
      '/relative/feed.rss',
      'ftp://example.com/feed.rss',
      'http://',
      'https://',
      'https://:80/a',
      'https://[oops/feed.xml',
      'https://example.com/feed\n.rss',
      'https://example.com/feed\t.rss',
      'https://example.com/feed\r.rss',
      'https://example.com/feed\u0000.rss',
      'https://example.com/feed\u007f.rss',
      `https://example.com/${'a'.repeat(2048)}`,
    ]) {
      expect(getHistoryFeed({ podrFeed: { ...valid, feedUrl: badUrl } })).toBeNull();
    }

    expect(getHistoryFeed(null)).toBeNull();
    expect(getHistoryFeed({ podrFeed: 'not-a-feed' })).toBeNull();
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

  test('upgrades HTTP artwork and drops non-web or malformed artwork URLs', () => {
    expect(toFeed(podcast([{ label: 'http://cdn.example.com/170.jpg' }]), false)).toMatchObject({
      artworkUrl100: 'https://cdn.example.com/170.jpg',
      artworkUrl600: 'https://cdn.example.com/170.jpg',
    });

    for (const badArtwork of [
      'javascript:alert(1)',
      '/relative/art.jpg',
      'not-a-url',
      'https://',
      'https://:80/art.jpg',
    ]) {
      expect(toFeed(podcast([{ label: badArtwork }]), false)).toMatchObject({
        artworkUrl100: '',
        artworkUrl600: '',
      });
    }
  });
});

describe('parseResultsFeed', () => {
  test('trims valid web feed URLs and preserves stored details', () => {
    const parsed = parseResultsFeed({
      feedUrl: '  https://example.com/feed.rss  ',
      title: 'Example Show',
      author: 'Host',
      description: 'Notes',
      image: 'https://example.com/cover.jpg',
    });

    expect(parsed.feedUrl).toBe('https://example.com/feed.rss');
    expect(parsed.title).toBe('Example Show');
    expect(parsed.author).toBe('Host');
    expect(parsed.description).toBe('Notes');
    expect(parsed.image).toBe('https://example.com/cover.jpg');
  });

  test.each([
    '   ',
    'javascript:alert(1)',
    '/relative/feed.rss',
    'ftp://example.com/feed.rss',
    'http://',
    'https://',
    'https://:80/a',
    'https://[oops/feed.xml',
    'https://example.com/feed\n.rss',
    'https://example.com/feed\t.rss',
    'https://example.com/feed\r.rss',
    'https://example.com/feed\u0000.rss',
    'https://example.com/feed\u007f.rss',
    `https://example.com/${'a'.repeat(2048)}`,
  ])(
    'rejects non-web, hostless, control-character, or oversized stored feedUrl %p',
    (badUrl: string) => {
      const parsed = parseResultsFeed({
        feedUrl: badUrl,
        title: 'Injected Show',
      });

      expect(parsed).toEqual({
        ...EMPTY_FEED_DETAILS,
        feedUrl: '',
      });
    }
  );
});

describe('parseResultsFeed', () => {
  test('trims valid web feed URLs and preserves stored details', () => {
    const parsed = parseResultsFeed({
      feedUrl: '  https://example.com/feed.rss  ',
      title: 'Example Show',
      author: 'Host',
      description: 'Notes',
      image: 'https://example.com/cover.jpg',
    });

    expect(parsed.feedUrl).toBe('https://example.com/feed.rss');
    expect(parsed.title).toBe('Example Show');
    expect(parsed.author).toBe('Host');
    expect(parsed.description).toBe('Notes');
    expect(parsed.image).toBe('https://example.com/cover.jpg');
  });

  test.each([
    '   ',
    'javascript:alert(1)',
    '/relative/feed.rss',
    'ftp://example.com/feed.rss',
    'http://',
    'https://',
    'https://:80/a',
    'https://[oops/feed.xml',
    'https://example.com/feed\n.rss',
    'https://example.com/feed\t.rss',
    'https://example.com/feed\r.rss',
    'https://example.com/feed\u0000.rss',
    'https://example.com/feed\u007f.rss',
    `https://example.com/${'a'.repeat(2048)}`,
  ])(
    'rejects non-web, hostless, control-character, or oversized stored feedUrl %p',
    (badUrl: string) => {
      const parsed = parseResultsFeed({
        feedUrl: badUrl,
        title: 'Injected Show',
      });

      expect(parsed).toEqual({
        ...EMPTY_FEED_DETAILS,
        feedUrl: '',
      });
    }
  );
});
