/**
 * Private feeds and premium episodes carry their credentials in the address:
 * `?token=`, `?auth=`, a key in the path, or a user and password. None of
 * that may leave the device in an analytics event.
 */
import { signal } from '@preact/signals';
import { renderHook } from '@testing-library/preact';

import { describeQueryFailure } from '../../query/queryClient';
import { INowPlaying } from '../../ui/PlayerBar';
import { IFeedItem } from '../../ui/Result';
import { useEpisodePlayer } from '../../ui/useEpisodePlayer';
import { usePodcastLibrary } from '../../ui/usePodcastLibrary';
import { trackEvent } from '../analytics';
import { IFeed } from '../AppContext';
import { redactUrl } from '../redactUrl';

jest.mock('../analytics', () => ({ trackEvent: jest.fn() }));

const trackEventMock = trackEvent as jest.MockedFunction<typeof trackEvent>;

const SECRET = 'S3cr3tT0k3nAbCdEfGhIjKlMn0p';

/** Everything sent to analytics so far, as one string to search. */
const reported = (): string => JSON.stringify(trackEventMock.mock.calls);

const privateFeed: IFeed = {
  collectionName: 'Members only',
  feedUrl: `https://user:hunter2@feeds.example.com/private/${SECRET}/rss.xml?auth=${SECRET}`,
  artworkUrl100: '',
  artworkUrl600: '',
};

const episode = (link: string, guid = 'g1'): IFeedItem => ({
  guid,
  title: 'Ep',
  description: '',
  pubDate: '',
  enclosure: { link, duration: 0 },
});

beforeEach(() => {
  trackEventMock.mockClear();
});

describe('redactUrl', () => {
  test.each([
    [`https://cdn.example.com/ep.mp3?token=${SECRET}`, 'https://cdn.example.com/ep.mp3?…'],
    [`https://cdn.example.com/ep.mp3#t=${SECRET}`, 'https://cdn.example.com/ep.mp3'],
    ['https://me:pw@cdn.example.com/ep.mp3', 'https://cdn.example.com/ep.mp3'],
    [`https://cdn.example.com/feeds/${SECRET}.rss`, 'https://cdn.example.com/feeds/….rss'],
    [
      'https://cdn.example.com/2026/12/episode-twelve-the-long-title.mp3',
      'https://cdn.example.com/2026/12/episode-twelve-the-long-title.mp3',
    ],
    ['https://example.com/feed.rss', 'https://example.com/feed.rss'],
    [
      'https://feeds.example.com/listener/0f8fad5b-d9cb-469f-a165-70867728950e/feed',
      'https://feeds.example.com/listener/…/feed',
    ],
    [
      `  https://me:pw@cdn.example.com/feeds/${SECRET}.rss?token=${SECRET}#frag`,
      'https://cdn.example.com/feeds/….rss?…',
    ],
    [
      `//me:pw@cdn.example.com/feeds/${SECRET}.rss?token=${SECRET}#frag`,
      '//cdn.example.com/feeds/….rss?…',
    ],
    [
      `http\t://me:pw@feeds.example.com/private/${SECRET}/rss.xml?token=${SECRET}`,
      'http://feeds.example.com/private/…/rss.xml?…',
    ],
    [
      `https\n://me:pw@feeds.example.com/private/${SECRET}/rss.xml?token=${SECRET}`,
      'https://feeds.example.com/private/…/rss.xml?…',
    ],
    [
      `\x01https\r://me:pw@feeds.example.com/private/${SECRET}/rss.xml?token=${SECRET}`,
      'https://feeds.example.com/private/…/rss.xml?…',
    ],
    [
      `\x01/\t/me:pw@feeds.example.com/private/${SECRET}/rss.xml?token=${SECRET}`,
      '//feeds.example.com/private/…/rss.xml?…',
    ],
    [
      `\x01\u00a0https://me:pw@feeds.example.com/private/${SECRET}/rss.xml?token=${SECRET}\u00a0\x01`,
      'https://feeds.example.com/private/…/rss.xml?…',
    ],
    [
      `https:\\\\me:pw@feeds.example.com/private/${SECRET}/rss.xml?token=${SECRET}`,
      'https://feeds.example.com/private/…/rss.xml?…',
    ],
    [
      `http:\\/me:pw@feeds.example.com/private/${SECRET}/rss.xml?token=${SECRET}`,
      'http://feeds.example.com/private/…/rss.xml?…',
    ],
    [
      `https:/me:pw@feeds.example.com/private/${SECRET}/rss.xml?token=${SECRET}`,
      'https://feeds.example.com/private/…/rss.xml?…',
    ],
    [
      `\\\\me:pw@feeds.example.com/private/${SECRET}/rss.xml?token=${SECRET}`,
      '//feeds.example.com/private/…/rss.xml?…',
    ],
    [
      `/\\me:pw@feeds.example.com/private/${SECRET}/rss.xml?token=${SECRET}`,
      '//feeds.example.com/private/…/rss.xml?…',
    ],
    [
      `https:me:pw@feeds.example.com/private/${SECRET}/rss.xml?token=${SECRET}`,
      'https://feeds.example.com/private/…/rss.xml?…',
    ],
    [
      `http:me:pw@feeds.example.com/private/${SECRET}/rss.xml?token=${SECRET}`,
      'http://feeds.example.com/private/…/rss.xml?…',
    ],
  ])('%s → %s', (input, expected) => {
    expect(redactUrl(input)).toBe(expected);
  });

  test('leaves something that is not a web address as it is', () => {
    expect(redactUrl('episode-42')).toBe('episode-42');
    expect(redactUrl('//')).toBe('//');
    expect(redactUrl('')).toBe('');
  });
});

describe('analytics never carry credentials from an address', () => {
  test('playing and pausing an episode with a token in its audio URL', () => {
    const audio = document.createElement('audio');
    audio.play = jest.fn(() => Promise.resolve());
    const nowPlaying = signal<INowPlaying | undefined>(undefined);
    const { result } = renderHook(() =>
      useEpisodePlayer({ current: audio }, signal<IFeed | null>(privateFeed), nowPlaying)
    );

    result.current(episode(`https://cdn.example.com/ep.mp3?token=${SECRET}`));
    result.current(episode(`https://cdn.example.com/ep.mp3?token=${SECRET}`));

    expect(trackEventMock).toHaveBeenCalledWith(
      'Audio',
      expect.objectContaining({ eventLabel: 'https://cdn.example.com/ep.mp3?…' })
    );
    expect(reported()).not.toContain(SECRET);
  });

  test('an episode whose guid is its private audio URL and cannot be played', () => {
    const { result } = renderHook(() =>
      useEpisodePlayer(
        { current: document.createElement('audio') },
        signal<IFeed | null>(privateFeed),
        signal<INowPlaying | undefined>(undefined)
      )
    );

    result.current(episode('', `https://cdn.example.com/ep.mp3?token=${SECRET}`));
    result.current(episode('javascript:alert(1)', `https://cdn.example.com/ep.mp3?k=${SECRET}`));

    expect(trackEventMock).toHaveBeenCalledTimes(2);
    expect(reported()).not.toContain(SECRET);
  });

  test('saving and removing a private feed', () => {
    const favorited = signal<ReadonlySet<IFeed>>(new Set());
    const { result } = renderHook(() => usePodcastLibrary(favorited));

    result.current(privateFeed);
    result.current(privateFeed);

    expect(trackEventMock).toHaveBeenCalledTimes(2);
    expect(reported()).not.toContain(SECRET);
    expect(reported()).not.toContain('hunter2');
  });

  test('a private feed that failed to load', () => {
    const description = describeQueryFailure(['feed', privateFeed.feedUrl]);

    expect(description).toBe('feed_fetch_https://feeds.example.com/private/…/rss.xml?…');
  });
});
