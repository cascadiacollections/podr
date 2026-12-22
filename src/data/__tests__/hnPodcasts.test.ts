import { IFeed } from '../../utils/AppContext';
import { HN_CURATED_COLLECTION, IHnCuratedPodcast } from '../hnPodcasts';

const HTTPS_URL_PATTERN = /^https:\/\/[^\s]+$/;

describe('HN_CURATED_COLLECTION', () => {
  it('defines accurate HN thread metadata and non-empty categories', () => {
    expect(HN_CURATED_COLLECTION.slug).toBe('hn');
    expect(HN_CURATED_COLLECTION.threadId).toBe(50876124);
    expect(HN_CURATED_COLLECTION.threadTitle).toBe('Ask HN: Best podcasts of 2026?');
    expect(HN_CURATED_COLLECTION.threadUrl).toBe('https://news.ycombinator.com/item?id=50876124');
    expect(HN_CURATED_COLLECTION.threadAuthor).toBe('adriancooney');
    expect(HN_CURATED_COLLECTION.threadDate).toBe('2026-12-13');
    expect(HN_CURATED_COLLECTION.threadPoints).toBeGreaterThan(0);
    expect(HN_CURATED_COLLECTION.threadComments).toBeGreaterThan(0);
    expect(HN_CURATED_COLLECTION.theme.trim().length).toBeGreaterThan(0);
    expect(HN_CURATED_COLLECTION.categories.length).toBeGreaterThanOrEqual(4);
    expect(HN_CURATED_COLLECTION.podcasts.length).toBeGreaterThanOrEqual(15);
    expect(HN_CURATED_COLLECTION.podcasts.length).toBeLessThanOrEqual(25);
  });

  it('has unique ids, feedUrls, and itunesIds across all podcasts', () => {
    const ids = new Set<string>();
    const feedUrls = new Set<string>();
    const itunesIds = new Set<string>();

    for (const podcast of HN_CURATED_COLLECTION.podcasts) {
      expect(ids.has(podcast.id)).toBe(false);
      expect(feedUrls.has(podcast.feedUrl)).toBe(false);
      expect(itunesIds.has(podcast.itunesId)).toBe(false);

      ids.add(podcast.id);
      feedUrls.add(podcast.feedUrl);
      itunesIds.add(podcast.itunesId);
    }
  });

  it('uses HTTPS URLs, valid categories, non-empty summaries/artwork, and IFeed compatibility', () => {
    const validCategories = new Set(HN_CURATED_COLLECTION.categories);
    const usedCategories = new Set<string>();

    HN_CURATED_COLLECTION.podcasts.forEach((podcast: IHnCuratedPodcast, index: number) => {
      // Assignable to IFeed without casting
      const feed: IFeed = podcast;
      expect(feed.collectionName.trim().length).toBeGreaterThan(0);
      expect(feed.artistName?.trim().length).toBeGreaterThan(0);
      expect(feed.feedUrl).toMatch(HTTPS_URL_PATTERN);
      expect(feed.artworkUrl100).toMatch(HTTPS_URL_PATTERN);
      expect(feed.artworkUrl600).toMatch(HTTPS_URL_PATTERN);

      expect(podcast.rank).toBe(index + 1);
      expect(podcast.itunesId).toMatch(/^\d+$/);
      expect(podcast.applePodcastsUrl).toMatch(HTTPS_URL_PATTERN);
      expect(validCategories.has(podcast.category)).toBe(true);
      usedCategories.add(podcast.category);

      expect(podcast.summary.trim().length).toBeGreaterThan(20);
      expect(podcast.hnMentions).toBeGreaterThan(0);
      if (podcast.hnQuote !== undefined) {
        expect(podcast.hnQuote.trim().length).toBeGreaterThan(0);
      }
      if (podcast.hnCommentId !== undefined) {
        expect(Number.isInteger(podcast.hnCommentId)).toBe(true);
      }
    });

    // Every declared category has at least one podcast
    expect(usedCategories.size).toBe(validCategories.size);
  });
});
