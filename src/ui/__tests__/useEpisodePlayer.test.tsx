/**
 * Player identity. Guids are only unique within a feed ("1", "2", "ep-1" are
 * common in small feeds), so the episode in the player is identified by its
 * audio, not its guid: another podcast's episode "1" must play, not pause the
 * show that is playing.
 */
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

describe('useEpisodePlayer identity across podcasts', () => {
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
