import {
  getSecureUrl,
  getFeedUrl,
  isWebFeedUrl,
  toArray,
  toSecureHttpUrl,
  readErrorMessage,
  readErrorName,
  parseStoredFeeds,
  isApplePodcastsUrl,
  extractApplePodcastsId,
  fetchApplePodcastsFeedUrl,
  resolveFeedUrl,
  resolveFeed,
  fetchPodcastDetail,
} from '../helpers';

describe('helpers', () => {
  describe('getSecureUrl', () => {
    it('should convert HTTP to HTTPS', () => {
      const httpUrl = 'http://example.com';
      const result = getSecureUrl(httpUrl);
      expect(result).toBe('https://example.com');
    });

    it('should leave HTTPS URLs unchanged', () => {
      const httpsUrl = 'https://example.com';
      const result = getSecureUrl(httpsUrl);
      expect(result).toBe('https://example.com');
    });

    it('should handle URLs with paths and query parameters', () => {
      const httpUrl = 'http://example.com/path?query=value';
      const result = getSecureUrl(httpUrl);
      expect(result).toBe('https://example.com/path?query=value');
    });

    it('should throw error for empty string', () => {
      expect(() => getSecureUrl('')).toThrow('Invalid URL: URL must be a non-empty string');
    });

    it('should throw error for null/undefined', () => {
      expect(() => getSecureUrl(null as any)).toThrow(
        'Invalid URL: URL must be a non-empty string'
      );
      expect(() => getSecureUrl(undefined as any)).toThrow(
        'Invalid URL: URL must be a non-empty string'
      );
    });

    it('should throw error for non-string input', () => {
      expect(() => getSecureUrl(123 as any)).toThrow('Invalid URL: URL must be a non-empty string');
    });

    it('rejects schemes that are not web URLs', () => {
      expect(() => getSecureUrl('javascript:alert(1)')).toThrow(
        'Invalid URL: URL must use HTTP or HTTPS'
      );
      expect(() => getSecureUrl('data:text/html,hi')).toThrow(
        'Invalid URL: URL must use HTTP or HTTPS'
      );
      expect(() => getSecureUrl('not a url')).toThrow('Invalid URL: URL must use HTTP or HTTPS');
    });

    it('trims and upgrades protocol-relative URLs', () => {
      expect(getSecureUrl('  //cdn.example.com/ep.mp3  ')).toBe('https://cdn.example.com/ep.mp3');
    });
  });

  describe('toSecureHttpUrl', () => {
    it('upgrades HTTP and protocol-relative URLs', () => {
      expect(toSecureHttpUrl('http://cdn.example.com/a.jpg')).toBe('https://cdn.example.com/a.jpg');
      expect(toSecureHttpUrl('//cdn.example.com/a.jpg')).toBe('https://cdn.example.com/a.jpg');
    });

    it('upgrades or rejects backslash-obfuscated protocol-relative URLs', () => {
      expect(toSecureHttpUrl('/\\cdn.example.com/a.jpg')).toBe('https://cdn.example.com/a.jpg');
      expect(toSecureHttpUrl('\\/cdn.example.com/a.jpg')).toBe('https://cdn.example.com/a.jpg');
      expect(toSecureHttpUrl('\\\\cdn.example.com/a.jpg')).toBe('https://cdn.example.com/a.jpg');
      expect(toSecureHttpUrl('/\t\\cdn.example.com/a.jpg')).toBe('https://cdn.example.com/a.jpg');

      for (const badUrl of ['/\\', '\\/', '\\\\', '/\\:80/a', '\\\\[oops/a']) {
        expect(toSecureHttpUrl(badUrl)).toBe('');
        expect(() => getSecureUrl(badUrl)).toThrow('Invalid URL: URL must use HTTP or HTTPS');
      }
    });

    it('drops non-web schemes and non-strings', () => {
      expect(toSecureHttpUrl('javascript:alert(1)')).toBe('');
      expect(toSecureHttpUrl('data:image/svg+xml,<svg></svg>')).toBe('');
      expect(toSecureHttpUrl(null)).toBe('');
      expect(toSecureHttpUrl('')).toBe('');
    });

    it('blocks non-web schemes disguised with ASCII control characters, tabs, or newlines', () => {
      expect(toSecureHttpUrl('java\tscript:alert(1)')).toBe('');
      expect(toSecureHttpUrl('java\nscript:alert(1)')).toBe('');
      expect(toSecureHttpUrl('java\rscript:alert(1)')).toBe('');
      expect(toSecureHttpUrl('\u0001javascript:alert(1)')).toBe('');
      expect(toSecureHttpUrl('java\u0000script:alert(1)')).toBe('');
      expect(toSecureHttpUrl('data\t:image/svg+xml,<svg></svg>')).toBe('');
      expect(toSecureHttpUrl('vb\nscript:msgbox(1)')).toBe('');
    });

    it('upgrades HTTP and protocol-relative URLs containing WHATWG-stripped tabs or newlines', () => {
      expect(toSecureHttpUrl('ht\ttp://cdn.example.com/a.jpg')).toBe(
        'https://cdn.example.com/a.jpg'
      );
      expect(toSecureHttpUrl('/\t/cdn.example.com/a.jpg')).toBe('https://cdn.example.com/a.jpg');
    });

    it('rejects bare protocol-relative slashes with no host', () => {
      expect(toSecureHttpUrl('//')).toBe('');
      expect(toSecureHttpUrl('  //  ')).toBe('');
      expect(() => getSecureUrl('//')).toThrow('Invalid URL: URL must use HTTP or HTTPS');
    });

    it('rejects hostless or malformed http(s) and protocol-relative URLs', () => {
      for (const badUrl of [
        'http://',
        'https://',
        'https://:80/a',
        'https://[oops/feed.xml',
        '//:80/a',
        '//[oops/ep.mp3',
      ]) {
        expect(toSecureHttpUrl(badUrl)).toBe('');
        expect(() => getSecureUrl(badUrl)).toThrow('Invalid URL: URL must use HTTP or HTTPS');
      }
    });

    it('leaves scheme-less paths untouched', () => {
      expect(toSecureHttpUrl(' artwork/cover.jpg ')).toBe('artwork/cover.jpg');
    });
  });

  describe('readErrorName and readErrorMessage', () => {
    it('reads an Error', () => {
      const error = new Error('feed failed');
      error.name = 'AbortError';

      expect(readErrorName(error)).toBe('AbortError');
      expect(readErrorMessage(error)).toBe('feed failed');
    });

    it('does not throw on values that are not errors', () => {
      expect(readErrorName('nope')).toBe('');
      expect(readErrorName(null)).toBe('');
      expect(readErrorMessage('  service down  ')).toBe('service down');
      expect(readErrorMessage(null)).toBe('Unknown error');
      expect(readErrorMessage(new Error(''))).toBe('Unknown error');
    });
  });

  describe('parseStoredFeeds', () => {
    it('keeps web feeds and upgrades their artwork', () => {
      expect(
        parseStoredFeeds([
          {
            collectionName: 'Show',
            feedUrl: ' https://example.com/feed.rss ',
            artworkUrl100: 'http://cdn.example.com/100.jpg',
            artworkUrl600: 'https://cdn.example.com/600.jpg',
            artistName: ' Maker ',
          },
          { feedUrl: 'javascript:alert(1)', collectionName: 'Hostile' },
          'nope',
        ])
      ).toEqual([
        {
          collectionName: 'Show',
          feedUrl: 'https://example.com/feed.rss',
          artworkUrl100: 'https://cdn.example.com/100.jpg',
          artworkUrl600: 'https://cdn.example.com/600.jpg',
          artistName: 'Maker',
        },
      ]);
    });

    it('drops non-web relative paths in stored feed artwork', () => {
      expect(
        parseStoredFeeds([
          {
            collectionName: 'Show',
            feedUrl: 'https://example.com/feed.rss',
            artworkUrl100: '/relative/100.jpg',
            artworkUrl600: 'not-a-url',
          },
        ])
      ).toEqual([
        {
          collectionName: 'Show',
          feedUrl: 'https://example.com/feed.rss',
          artworkUrl100: '',
          artworkUrl600: '',
        },
      ]);
    });

    it('drops hostless, malformed, control-character, or oversized feed URLs from stored feeds', () => {
      const oversized = `https://example.com/${'a'.repeat(2048)}`;
      expect(
        parseStoredFeeds([
          { feedUrl: 'https://', collectionName: 'Empty' },
          { feedUrl: 'http://:80/feed.xml', collectionName: 'No host' },
          { feedUrl: 'https://[oops/feed.xml', collectionName: 'Broken IPv6' },
          { feedUrl: 'https://example.com/feed\n.rss', collectionName: 'Newline' },
          { feedUrl: 'https://example.com/feed\t.rss', collectionName: 'Tab' },
          { feedUrl: 'https://example.com/feed\r.rss', collectionName: 'CR' },
          { feedUrl: 'https://example.com/feed\u0000.rss', collectionName: 'NUL' },
          { feedUrl: 'https://example.com/feed\u007f.rss', collectionName: 'DEL' },
          { feedUrl: oversized, collectionName: 'Oversized' },
          { feedUrl: 'https://example.com/feed.rss', collectionName: 'Valid' },
        ])
      ).toEqual([
        {
          collectionName: 'Valid',
          feedUrl: 'https://example.com/feed.rss',
          artworkUrl100: '',
          artworkUrl600: '',
        },
      ]);
    });

    it('returns an empty list for values that cannot be iterated as feeds', () => {
      expect(parseStoredFeeds({ feedUrl: 'https://example.com/feed.rss' })).toEqual([]);
      expect(parseStoredFeeds('https://example.com/feed.rss')).toEqual([]);
      expect(parseStoredFeeds(null)).toEqual([]);
      expect(() => new Set(parseStoredFeeds({ not: 'a list' }))).not.toThrow();
    });
  });

  describe('getFeedUrl', () => {
    it('should construct the hosted service feed URL with default count', () => {
      const feedUrl = 'https://example.com/feed.rss';
      const result = getFeedUrl(feedUrl);

      expect(result).toContain('https://podr-service.cascadiacollections.workers.dev/feed?');
      expect(result).toContain('rss_url=https%3A%2F%2Fexample.com%2Ffeed.rss');
      expect(result).toContain('count=300');
    });

    it('should never send an API key or call rss2json from the browser', () => {
      // The service holds any upstream key (#133).
      const result = getFeedUrl('https://example.com/feed.rss');
      expect(result).not.toContain('api_key=');
      expect(result).not.toContain('rss2json');
    });

    it('uses the configured self-hosted service feed route', () => {
      jest.isolateModules(() => {
        jest.doMock('../AppContext', () => ({
          APP_CONFIG: { API_BASE_URL: 'https://podr.example.org' },
        }));

        const { getFeedUrl: getSelfHostedFeedUrl } = require('../helpers');
        const result = getSelfHostedFeedUrl('https://example.com/feed.rss');

        expect(result).toContain('https://podr.example.org/feed?');
        expect(result).not.toContain('api_key=');
      });
    });

    it('should construct valid RSS feed URL with custom count', () => {
      const feedUrl = 'https://example.com/feed.rss';
      const customCount = 100;
      const result = getFeedUrl(feedUrl, customCount);

      expect(result).toContain('count=100');
    });

    it('should throw error for empty feed URL', () => {
      expect(() => getFeedUrl('')).toThrow('Invalid feed URL: URL must be a non-empty string');
    });

    it('should throw error for null/undefined feed URL', () => {
      expect(() => getFeedUrl(null as any)).toThrow(
        'Invalid feed URL: URL must be a non-empty string'
      );
      expect(() => getFeedUrl(undefined as any)).toThrow(
        'Invalid feed URL: URL must be a non-empty string'
      );
    });

    it('should throw error for non-string feed URL', () => {
      expect(() => getFeedUrl(123 as any)).toThrow(
        'Invalid feed URL: URL must be a non-empty string'
      );
    });

    it('should throw error for zero maxCount', () => {
      expect(() => getFeedUrl('https://example.com/feed.rss', 0)).toThrow(
        'Invalid maxCount: Must be a positive integer'
      );
    });

    it('should throw error for negative maxCount', () => {
      expect(() => getFeedUrl('https://example.com/feed.rss', -5)).toThrow(
        'Invalid maxCount: Must be a positive integer'
      );
    });

    it('should throw error for non-integer maxCount', () => {
      expect(() => getFeedUrl('https://example.com/feed.rss', 3.14)).toThrow(
        'Invalid maxCount: Must be a positive integer'
      );
    });
  });

  describe('isApplePodcastsUrl', () => {
    it('should return true for valid Apple Podcasts URLs', () => {
      const validUrls = [
        'https://podcasts.apple.com/us/podcast/adrift/id1834242268',
        'https://podcasts.apple.com/us/podcast/adrift/id1834242268?uo=2',
        'http://podcasts.apple.com/gb/podcast/some-show/id123456789',
        'https://podcasts.apple.com/us/podcast/id1834242268',
        'https://podcasts.apple.com/podcast/adrift/id1834242268',
        'https://podcasts.apple.com/podcast/id1834242268?uo=2',
      ];

      validUrls.forEach(url => {
        expect(isApplePodcastsUrl(url)).toBe(true);
      });
    });

    it('should return false for non-Apple Podcasts URLs', () => {
      const invalidUrls = [
        'https://example.com/feed.rss',
        'https://podcasts.google.com/feed/123',
        'https://apple.com/podcast',
        'https://podcasts.apple.com/us/podcast/id1834242268extra',
        '',
        null as any,
      ];

      invalidUrls.forEach(url => {
        expect(isApplePodcastsUrl(url)).toBe(false);
      });
    });
  });

  describe('extractApplePodcastsId', () => {
    it('should extract podcast ID from valid Apple Podcasts URLs', () => {
      const testCases = [
        {
          url: 'https://podcasts.apple.com/us/podcast/adrift/id1834242268',
          expectedId: '1834242268',
        },
        {
          url: 'https://podcasts.apple.com/us/podcast/adrift/id1834242268?uo=2',
          expectedId: '1834242268',
        },
        {
          url: 'http://podcasts.apple.com/gb/podcast/some-show/id123456789',
          expectedId: '123456789',
        },
        {
          url: 'https://podcasts.apple.com/us/podcast/id1834242268',
          expectedId: '1834242268',
        },
        {
          url: 'https://podcasts.apple.com/podcast/adrift/id1834242268',
          expectedId: '1834242268',
        },
        {
          url: 'https://podcasts.apple.com/podcast/id1834242268?i=1000600000000',
          expectedId: '1834242268',
        },
        {
          url: 'https://podcasts.apple.com/us/podcast/id1834242268/episodes',
          expectedId: '1834242268',
        },
        {
          url: 'https://podcasts.apple.com/us/podcast/id0/id1834242268',
          expectedId: '1834242268',
        },
      ];

      testCases.forEach(({ url, expectedId }) => {
        expect(extractApplePodcastsId(url)).toBe(expectedId);
      });
    });

    it('should return null for invalid URLs', () => {
      const invalidUrls = [
        'https://example.com/feed.rss',
        'https://podcasts.apple.com/us/podcast/no-id',
        'https://podcasts.apple.com/us/podcast/id1834242268extra',
        '',
        null as any,
      ];

      invalidUrls.forEach(url => {
        expect(extractApplePodcastsId(url)).toBeNull();
      });
    });
  });

  describe('fetchApplePodcastsFeedUrl', () => {
    beforeEach(() => {
      // Reset fetch mock before each test
      global.fetch = jest.fn();
    });

    it('should fetch and return RSS feed URL from Apple Podcasts API', async () => {
      const mockResponse = {
        ok: true,
        json: async () => ({
          results: [
            {
              feedUrl: 'https://feeds.example.com/podcast.rss',
            },
          ],
        }),
      };

      (global.fetch as jest.Mock).mockResolvedValue(mockResponse);

      const result = await fetchApplePodcastsFeedUrl('1834242268');

      expect(result).toBe('https://feeds.example.com/podcast.rss');
      expect(global.fetch).toHaveBeenCalledWith(
        'https://itunes.apple.com/lookup?id=1834242268&entity=podcast'
      );
    });

    it('should throw error for invalid podcast ID', async () => {
      await expect(fetchApplePodcastsFeedUrl('')).rejects.toThrow('Invalid podcast ID');
      await expect(fetchApplePodcastsFeedUrl(null as any)).rejects.toThrow('Invalid podcast ID');
    });

    it('should throw error when API request fails', async () => {
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: false,
        status: 404,
      });

      await expect(fetchApplePodcastsFeedUrl('1234')).rejects.toThrow(
        'Apple Podcasts lookup failed with status: 404'
      );
    });

    it('should throw error when no results are found', async () => {
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: async () => ({ results: [] }),
      });

      await expect(fetchApplePodcastsFeedUrl('1234')).rejects.toThrow(
        'No podcast found for the given ID'
      );
    });

    it('should throw error when feed URL is not in response', async () => {
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: async () => ({
          results: [{}],
        }),
      });

      await expect(fetchApplePodcastsFeedUrl('1234')).rejects.toThrow(
        'Feed URL not found in Apple Podcasts response'
      );
    });

    it('should throw a clear error when the response body is null or results is not an array', async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => null,
      });
      await expect(fetchApplePodcastsFeedUrl('1234')).rejects.toThrow(
        'No podcast found for the given ID'
      );

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ results: 'not-an-array' }),
      });
      await expect(fetchApplePodcastsFeedUrl('1234')).rejects.toThrow(
        'No podcast found for the given ID'
      );
    });

    it('should reject non-string or blank feed URLs from Apple Podcasts', async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ results: [{ feedUrl: 123 }] }),
      });
      await expect(fetchApplePodcastsFeedUrl('1234')).rejects.toThrow(
        'Feed URL not found in Apple Podcasts response'
      );

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ results: [{ feedUrl: '   ' }] }),
      });
      await expect(fetchApplePodcastsFeedUrl('1234')).rejects.toThrow(
        'Feed URL not found in Apple Podcasts response'
      );
    });

    it('should trim valid feed URLs and reject non-http(s) or malformed feed URLs', async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ results: [{ feedUrl: '  https://feeds.example.com/podcast.rss  ' }] }),
      });
      await expect(fetchApplePodcastsFeedUrl('1234')).resolves.toBe(
        'https://feeds.example.com/podcast.rss'
      );

      for (const badUrl of [
        'javascript:alert(1)',
        'file:///etc/passwd',
        'ftp://feeds.example.com/podcast.rss',
        '//feeds.example.com/podcast.rss',
        'https://',
        'https://feeds.example.com/feed\t.rss',
        'https://feeds.example.com/feed\n.rss',
        'https://feeds.example.com/feed\r.rss',
        'https://feeds.example.com/feed\u0000.rss',
        'https://feeds.example.com/feed\u007f.rss',
        `https://feeds.example.com/${'a'.repeat(2048)}`,
      ]) {
        (global.fetch as jest.Mock).mockResolvedValueOnce({
          ok: true,
          json: async () => ({ results: [{ feedUrl: badUrl }] }),
        });
        await expect(fetchApplePodcastsFeedUrl('1234')).rejects.toThrow(
          'Feed URL not found in Apple Podcasts response'
        );
      }
    });
  });

  describe('fetchPodcastDetail', () => {
    beforeEach(() => {
      global.fetch = jest.fn();
    });

    it('resolves a podcast through the Podr worker', async () => {
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: async () => ({
          podcast: {
            trackName: 'The Daily',
            feedUrl: 'https://feeds.simplecast.com/the-daily',
            artworkUrl600: 'https://example.com/artwork-600.jpg',
          },
        }),
      });

      await expect(fetchPodcastDetail('1200361736')).resolves.toEqual({
        feedUrl: 'https://feeds.simplecast.com/the-daily',
        collectionName: 'The Daily',
        artworkUrl: 'https://example.com/artwork-600.jpg',
      });

      expect(global.fetch).toHaveBeenCalledWith(
        'https://podr-service.cascadiacollections.workers.dev/podcast/1200361736'
      );
    });

    it('throws when the worker has no feed URL for the podcast', async () => {
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: async () => ({ podcast: { trackName: 'No feed here' } }),
      });

      await expect(fetchPodcastDetail('123')).rejects.toThrow(
        'Feed URL not found in podcast detail response'
      );
    });

    it('rejects non-string or blank feed URLs and ignores non-string metadata', async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ podcast: { feedUrl: 42 } }),
      });
      await expect(fetchPodcastDetail('123')).rejects.toThrow(
        'Feed URL not found in podcast detail response'
      );

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ podcast: { feedUrl: '   ' } }),
      });
      await expect(fetchPodcastDetail('123')).rejects.toThrow(
        'Feed URL not found in podcast detail response'
      );

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          podcast: {
            feedUrl: 'https://feeds.simplecast.com/the-daily',
            trackName: 123,
            artworkUrl600: {},
          },
        }),
      });
      await expect(fetchPodcastDetail('123')).resolves.toEqual({
        feedUrl: 'https://feeds.simplecast.com/the-daily',
        collectionName: undefined,
        artworkUrl: undefined,
      });
    });

    it('trims valid feed URLs and rejects non-http(s) or malformed feed URLs', async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          podcast: { feedUrl: '  https://feeds.simplecast.com/the-daily  ' },
        }),
      });
      await expect(fetchPodcastDetail('123')).resolves.toEqual({
        feedUrl: 'https://feeds.simplecast.com/the-daily',
        collectionName: undefined,
        artworkUrl: undefined,
      });

      for (const badUrl of [
        'javascript:alert(1)',
        'file:///etc/passwd',
        'ftp://feeds.simplecast.com/the-daily',
        '//feeds.simplecast.com/the-daily',
        'https://',
        'https://feeds.simplecast.com/the\t-daily',
        'https://feeds.simplecast.com/the\n-daily',
        'https://feeds.simplecast.com/the\r-daily',
        'https://feeds.simplecast.com/the\u0000-daily',
        'https://feeds.simplecast.com/the\u007f-daily',
        `https://feeds.simplecast.com/${'a'.repeat(2048)}`,
      ]) {
        (global.fetch as jest.Mock).mockResolvedValueOnce({
          ok: true,
          json: async () => ({ podcast: { feedUrl: badUrl } }),
        });
        await expect(fetchPodcastDetail('123')).rejects.toThrow(
          'Feed URL not found in podcast detail response'
        );
      }
    });

    it('upgrades HTTP artwork and drops non-web or malformed artwork URLs', async () => {
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          podcast: {
            trackName: 'The Daily',
            feedUrl: 'https://feeds.simplecast.com/the-daily',
            artworkUrl600: 'http://cdn.example.com/art.jpg',
          },
        }),
      });
      await expect(fetchPodcastDetail('123')).resolves.toEqual({
        feedUrl: 'https://feeds.simplecast.com/the-daily',
        collectionName: 'The Daily',
        artworkUrl: 'https://cdn.example.com/art.jpg',
      });

      for (const badArtwork of [
        'javascript:alert(1)',
        '/relative/art.jpg',
        'not-a-url',
        'https://',
        'https://:80/art.jpg',
      ]) {
        (global.fetch as jest.Mock).mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            podcast: {
              trackName: 'The Daily',
              feedUrl: 'https://feeds.simplecast.com/the-daily',
              artworkUrl600: badArtwork,
            },
          }),
        });
        await expect(fetchPodcastDetail('123')).resolves.toEqual({
          feedUrl: 'https://feeds.simplecast.com/the-daily',
          collectionName: 'The Daily',
          artworkUrl: undefined,
        });
      }
    });

    it('throws on a failed request', async () => {
      (global.fetch as jest.Mock).mockResolvedValue({ ok: false, status: 502 });

      await expect(fetchPodcastDetail('123')).rejects.toThrow(
        'Podcast lookup failed with status: 502'
      );
    });
  });

  describe('resolveFeed', () => {
    beforeEach(() => {
      global.fetch = jest.fn();
    });

    it('returns a plain RSS URL untouched, without any request', async () => {
      await expect(resolveFeed('https://example.com/feed.rss')).resolves.toEqual({
        feedUrl: 'https://example.com/feed.rss',
      });

      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('prefers the worker for Apple Podcasts URLs, and reports its metadata', async () => {
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: async () => ({
          podcast: {
            trackName: 'The Daily',
            feedUrl: 'https://feeds.simplecast.com/the-daily',
            artworkUrl600: 'https://example.com/artwork-600.jpg',
          },
        }),
      });

      const resolved = await resolveFeed(
        'https://podcasts.apple.com/us/podcast/the-daily/id1200361736'
      );

      expect(resolved.collectionName).toBe('The Daily');
      expect(resolved.artworkUrl).toBe('https://example.com/artwork-600.jpg');
      // Only the worker was consulted; Apple was not contacted directly
      expect(
        (global.fetch as jest.Mock).mock.calls.every(([url]: [string]) =>
          String(url).includes('workers.dev')
        )
      ).toBe(true);
    });

    it('falls back to the iTunes lookup when the worker route fails', async () => {
      (global.fetch as jest.Mock).mockImplementation((url: string) =>
        String(url).includes('workers.dev')
          ? Promise.resolve({ ok: false, status: 404 })
          : Promise.resolve({
              ok: true,
              json: async () => ({
                results: [{ feedUrl: 'https://feeds.example.com/fallback.rss' }],
              }),
            })
      );

      await expect(
        resolveFeed('https://podcasts.apple.com/us/podcast/the-daily/id1200361736')
      ).resolves.toEqual({ feedUrl: 'https://feeds.example.com/fallback.rss' });

      expect((global.fetch as jest.Mock).mock.calls.map(([url]: [string]) => String(url))).toEqual([
        'https://podr-service.cascadiacollections.workers.dev/podcast/1200361736',
        'https://itunes.apple.com/lookup?id=1200361736&entity=podcast',
      ]);
    });

    it('resolves slugless and storefrontless Apple Podcasts URLs', async () => {
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: async () => ({
          podcast: {
            feedUrl: 'https://feeds.simplecast.com/the-daily',
          },
        }),
      });

      await expect(
        resolveFeed('https://podcasts.apple.com/us/podcast/id1200361736')
      ).resolves.toEqual({
        feedUrl: 'https://feeds.simplecast.com/the-daily',
        collectionName: undefined,
        artworkUrl: undefined,
      });
      await expect(resolveFeed('https://podcasts.apple.com/podcast/id1200361736')).resolves.toEqual(
        {
          feedUrl: 'https://feeds.simplecast.com/the-daily',
          collectionName: undefined,
          artworkUrl: undefined,
        }
      );
    });

    it('does not fall back to the iTunes lookup when the signal is aborted with a custom reason', async () => {
      const controller = new AbortController();
      const timeoutError = Object.assign(new Error('timed out'), { name: 'TimeoutError' });
      (global.fetch as jest.Mock).mockImplementationOnce(() => {
        controller.abort(timeoutError);
        return Promise.reject(timeoutError);
      });

      await expect(
        resolveFeed(
          'https://podcasts.apple.com/us/podcast/the-daily/id1200361736',
          controller.signal
        )
      ).rejects.toBe(timeoutError);

      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it('rejects an invalid feed URL', async () => {
      await expect(resolveFeed('')).rejects.toThrow('Invalid feed URL');
    });
  });

  describe('resolveFeedUrl', () => {
    beforeEach(() => {
      global.fetch = jest.fn();
    });

    it('should resolve Apple Podcasts URLs to RSS feed URLs', async () => {
      const mockResponse = {
        ok: true,
        json: async () => ({
          results: [
            {
              feedUrl: 'https://feeds.example.com/podcast.rss',
            },
          ],
        }),
      };

      (global.fetch as jest.Mock).mockResolvedValue(mockResponse);

      const result = await resolveFeedUrl(
        'https://podcasts.apple.com/us/podcast/adrift/id1834242268'
      );

      expect(result).toBe('https://feeds.example.com/podcast.rss');
    });

    it('should return non-Apple Podcasts URLs unchanged', async () => {
      const url = 'https://feeds.example.com/podcast.rss';
      const result = await resolveFeedUrl(url);

      expect(result).toBe(url);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('should throw error for invalid URLs', async () => {
      await expect(resolveFeedUrl('')).rejects.toThrow('Invalid feed URL');
      await expect(resolveFeedUrl(null as any)).rejects.toThrow('Invalid feed URL');
    });
  });

  describe('isWebFeedUrl', () => {
    it('accepts bounded http(s) feed URLs and rejects embedded ASCII control characters', () => {
      expect(isWebFeedUrl('https://feeds.example.com/podcast.rss')).toBe(true);
      expect(isWebFeedUrl('http://feeds.example.com/podcast.rss')).toBe(true);
      expect(isWebFeedUrl('https://feeds.example.com/feed\n.rss')).toBe(false);
      expect(isWebFeedUrl('https://feeds.example.com/feed\t.rss')).toBe(false);
      expect(isWebFeedUrl('https://feeds.example.com/feed\r.rss')).toBe(false);
      expect(isWebFeedUrl('https://feeds.example.com/feed\u0000.rss')).toBe(false);
      expect(isWebFeedUrl('https://feeds.example.com/feed\u007f.rss')).toBe(false);
    });
  });

  describe('toArray', () => {
    it('should convert Set to array', () => {
      const set = new Set([1, 2, 3]);
      const result = toArray(set.values());
      expect(result).toEqual([1, 2, 3]);
    });

    it('should convert Map keys to array', () => {
      const map = new Map([
        ['a', 1],
        ['b', 2],
      ]);
      const result = toArray(map.keys());
      expect(result).toEqual(['a', 'b']);
    });

    it('should handle empty iterator', () => {
      const set = new Set();
      const result = toArray(set.values());
      expect(result).toEqual([]);
    });
  });
});
