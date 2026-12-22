/**
 * Each list keys its cards by feed address, so one podcast listed twice is a
 * duplicate Preact key (rows swap state, one never updates) and two identical
 * cards. The catalog does return the same feed under two entries, and the
 * HTTPS upgrade turns http and https copies into one address.
 */
import { parseStoredFeeds } from '../../utils/helpers';
import { fetchPodcastSearch, parseTopChart, renderableTopPodcasts } from '../fetchPodcasts';

const hit = (feedUrl: string, collectionName: string) => ({
  feedUrl,
  collectionName,
  artworkUrl100: 'https://example.com/a.jpg',
  artworkUrl600: 'https://example.com/a-large.jpg',
});

const entry = (id: string, title: string) => ({ id: { label: id }, title: { label: title } });

describe('lists keep one card per podcast', () => {
  test('search keeps the first hit for a feed the catalog lists twice', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          results: [
            hit('https://example.com/a.rss', 'A'),
            hit('https://example.com/b.rss', 'B'),
            hit('https://example.com/a.rss', 'A (again)'),
            hit('http://example.com/b.rss', 'B over http'),
          ],
        }),
    });

    const feeds = await fetchPodcastSearch('show', 14, new AbortController().signal);

    expect(feeds.map(feed => feed.collectionName)).toEqual(['A', 'B']);
  });

  test('the chart keeps the first entry for a podcast listed twice', () => {
    const chart = parseTopChart({
      feed: {
        entry: [
          entry('https://podcasts.apple.com/id1', 'One'),
          entry('https://podcasts.apple.com/id2', 'Two'),
          entry('https://podcasts.apple.com/id1', 'One again'),
        ],
      },
    });

    expect(chart.map(podcast => podcast.title.label)).toEqual(['One', 'Two']);
    expect(
      renderableTopPodcasts([entry('x', 'X'), entry('x', 'X again')]).map(p => p.title.label)
    ).toEqual(['X']);
  });

  test('a library saved with the same feed twice restores it once', () => {
    const feeds = parseStoredFeeds([
      hit('https://example.com/a.rss', 'A'),
      hit(' https://example.com/a.rss ', 'A, padded'),
      hit('https://example.com/b.rss', 'B'),
    ]);

    expect(feeds.map(feed => feed.collectionName)).toEqual(['A', 'B']);
  });
});
