import { signal } from '@preact/signals';
import { renderHook } from '@testing-library/preact';

import { IFeed } from '../../utils/AppContext';
import { parseFeedResponse } from '../../utils/feed';
import { INowPlaying } from '../PlayerBar';
import { IFeedItem } from '../Result';
import { useEpisodePlayer } from '../useEpisodePlayer';

jest.mock('../../utils/analytics', () => ({ trackEvent: jest.fn() }));

const feedA: IFeed = {
  collectionName: 'Show A',
  feedUrl: 'https://a.example/rss',
  artworkUrl100: '',
  artworkUrl600: '',
};
const feedB: IFeed = {
  collectionName: 'Show B',
  feedUrl: 'https://b.example/rss',
  artworkUrl100: '',
  artworkUrl600: '',
};

function fakeAudio(): HTMLAudioElement {
  const audio = document.createElement('audio');
  let paused = true;
  Object.defineProperty(audio, 'paused', { get: () => paused });
  audio.play = jest.fn(() => {
    paused = false;
    return Promise.resolve();
  });
  audio.pause = jest.fn(() => {
    paused = true;
  });
  return audio;
}

describe('useEpisodePlayer episode identity', () => {
  it('plays podcast B episode "1" while podcast A episode "1" is playing', () => {
    const [episodeA] = parseFeedResponse({
      items: [{ guid: '1', title: 'A1', enclosure: { link: 'https://a.example/1.mp3' } }],
    });
    const [episodeB] = parseFeedResponse({
      items: [{ guid: '1', title: 'B1', enclosure: { link: 'https://b.example/1.mp3' } }],
    });

    const audio = fakeAudio();
    const selectedFeed = signal<IFeed | null>(feedA);
    const nowPlaying = signal<INowPlaying | undefined>(undefined);
    const { result } = renderHook(() =>
      useEpisodePlayer({ current: audio }, selectedFeed, nowPlaying)
    );

    result.current(episodeA as IFeedItem);
    expect(audio.getAttribute('src')).toBe('https://a.example/1.mp3');

    // Listener opens podcast B and taps its first episode
    selectedFeed.value = feedB;
    result.current(episodeB as IFeedItem);

    expect(audio.getAttribute('src')).toBe('https://b.example/1.mp3');
    expect(nowPlaying.value?.title).toBe('B1');
    expect(audio.paused).toBe(false);
  });

  it('plays the second of two episodes that share a guid inside one feed', () => {
    // Feeds that reuse a guid (re-uploads, copy-pasted items) are common enough
    const episodes = parseFeedResponse({
      items: [
        { guid: 'same', title: 'Ep 2', enclosure: { link: 'https://a.example/2.mp3' } },
        { guid: 'same', title: 'Ep 1', enclosure: { link: 'https://a.example/1.mp3' } },
      ],
    });
    const audio = fakeAudio();
    const nowPlaying = signal<INowPlaying | undefined>(undefined);
    const { result } = renderHook(() =>
      useEpisodePlayer({ current: audio }, signal<IFeed | null>(feedA), nowPlaying)
    );

    result.current(episodes[0]);
    result.current(episodes[1]);

    expect(audio.getAttribute('src')).toBe('https://a.example/1.mp3');
  });

  it.each([
    ['different guids in the same feed', feedA, '2'],
    ['the same guid in different feeds', feedB, '1'],
  ] as const)('plays a shared enclosure for %s', (_description, secondFeed, secondGuid) => {
    const enclosure = { link: 'https://cdn.example/shared.mp3' };
    const [first] = parseFeedResponse({ items: [{ guid: '1', title: 'First', enclosure }] });
    const [second] = parseFeedResponse({
      items: [{ guid: secondGuid, title: 'Second', enclosure }],
    });
    const audio = fakeAudio();
    const selectedFeed = signal<IFeed | null>(feedA);
    const nowPlaying = signal<INowPlaying | undefined>(undefined);
    const { result } = renderHook(() =>
      useEpisodePlayer({ current: audio }, selectedFeed, nowPlaying)
    );

    result.current(first);
    selectedFeed.value = secondFeed;
    result.current(second);

    expect(nowPlaying.value).toMatchObject({
      guid: secondGuid,
      feedUrl: secondFeed.feedUrl,
      title: 'Second',
    });
    expect(audio.paused).toBe(false);
  });

  it('still pauses and resumes when the same episode is chosen again', () => {
    const [episode] = parseFeedResponse({
      items: [{ guid: '1', title: 'A1', enclosure: { link: 'https://a.example/1.mp3' } }],
    });
    const audio = fakeAudio();
    const nowPlaying = signal<INowPlaying | undefined>(undefined);
    const { result } = renderHook(() =>
      useEpisodePlayer({ current: audio }, signal<IFeed | null>(feedA), nowPlaying)
    );

    result.current(episode);
    expect(audio.paused).toBe(false);
    expect(nowPlaying.value?.feedUrl).toBe(feedA.feedUrl);

    result.current(episode);
    expect(audio.paused).toBe(true);

    result.current(episode);
    expect(audio.paused).toBe(false);
  });
});

describe('useEpisodePlayer with episodes it cannot play', () => {
  const { trackEvent } = jest.requireMock('../../utils/analytics') as { trackEvent: jest.Mock };

  beforeEach(() => {
    trackEvent.mockClear();
  });

  const setup = (audio: HTMLAudioElement | null, feed: IFeed | null = feedA) => {
    const nowPlaying = signal<INowPlaying | undefined>(undefined);
    const { result } = renderHook(() =>
      useEpisodePlayer({ current: audio }, signal<IFeed | null>(feed), nowPlaying)
    );
    return { play: result.current, nowPlaying };
  };

  const item = (link: string): IFeedItem => ({
    guid: 'g1',
    title: 'Ep',
    description: '',
    pubDate: '',
    enclosure: { link } as IFeedItem['enclosure'],
  });

  it('reports an episode with no audio and leaves the player alone', () => {
    const audio = fakeAudio();
    const { play, nowPlaying } = setup(audio);

    play(item(''));

    expect(nowPlaying.value).toBeUndefined();
    expect(audio.getAttribute('src')).toBeNull();
    expect(trackEvent).toHaveBeenCalledWith('exception', {
      description: 'audio_missing_enclosure_g1',
      fatal: false,
    });
  });

  it.each(['javascript:alert(1)', 'data:audio/mp3;base64,AAAA', 'file:///etc/passwd'])(
    'refuses a %s enclosure',
    link => {
      const audio = fakeAudio();
      const audioPlay = jest.fn();
      audio.play = audioPlay;
      const { play, nowPlaying } = setup(audio);

      play(item(link));

      expect(nowPlaying.value).toBeUndefined();
      expect(audio.getAttribute('src')).toBeNull();
      expect(audioPlay).not.toHaveBeenCalled();
      expect(trackEvent).toHaveBeenCalledWith('exception', {
        description: 'audio_unsafe_enclosure_g1',
        fatal: false,
      });
    }
  );

  it('upgrades an http enclosure and still pauses it on a second tap', () => {
    const audio = fakeAudio();
    const { play } = setup(audio);

    play(item('http://a.example/1.mp3'));
    expect(audio.getAttribute('src')).toBe('https://a.example/1.mp3');

    play(item('http://a.example/1.mp3'));
    expect(audio.paused).toBe(true);
  });

  it('records what is playing even before the audio element mounts', () => {
    const { play, nowPlaying } = setup(null, null);

    play(item('https://a.example/1.mp3'));

    expect(nowPlaying.value).toEqual({
      guid: 'g1',
      feedUrl: '',
      title: 'Ep',
      podcastName: '',
      artworkUrl: '',
      largeArtworkUrl: '',
    });
  });

  it('swallows a refused play() rather than leaving an unhandled rejection', async () => {
    const audio = fakeAudio();
    audio.play = jest.fn(() => Promise.reject(new DOMException('blocked', 'NotAllowedError')));
    const { play, nowPlaying } = setup(audio);

    play(item('https://a.example/1.mp3'));
    await Promise.resolve();

    expect(nowPlaying.value?.guid).toBe('g1');
  });
});
