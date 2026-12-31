/**
 * Each podcast keeps its own playback speed: a fast-talking news show at 1×,
 * a slow interview show at 1.5×. A podcast without one plays at the last speed
 * chosen anywhere, as every podcast did before.
 */
import { act, renderHook } from '@testing-library/preact';

import { moveFeedState, resetFeedMovesForTests } from '../feedMoves';
import { PLAYBACK_SPEED_KEY } from '../playbackSpeed';
import {
  MAX_PODCAST_SPEEDS,
  moveFeedPodcastSpeed,
  parsePodcastSpeeds,
  PODCAST_SPEEDS_KEY,
  readPodcastSpeed,
  savePodcastSpeed,
} from '../podcastSpeeds';
import { usePlaybackSpeed } from '../usePlaybackSpeed';
import { createFakeAudio } from './fakeAudio';

const NEWS = 'https://news.example/rss';
const TALK = 'https://talk.example/rss';

const restores: Array<() => void> = [];

/** Swaps one method of the shared storage mock for this test only */
const replaceSetItem = (impl: (name: string, value: string) => void): void => {
  const original = Object.getOwnPropertyDescriptor(localStorage, 'setItem') as PropertyDescriptor;
  Object.defineProperty(localStorage, 'setItem', { ...original, value: impl });
  restores.push(() => Object.defineProperty(localStorage, 'setItem', original));
};

afterEach(() => {
  restores.splice(0).forEach((restore: () => void) => restore());
  localStorage.clear();
  resetFeedMovesForTests();
});

describe('podcast speeds in storage', () => {
  test('keeps valid entries, the newest copy of a repeated feed, and at most the cap', () => {
    expect(
      parsePodcastSpeeds([
        [NEWS, 1.5],
        ['', 1.5],
        [TALK, 'fast'],
        [TALK, 99],
        [TALK, 0.8],
        [NEWS, 2],
        'junk',
      ])
    ).toEqual([
      [TALK, 0.8],
      [NEWS, 2],
    ]);
    expect(parsePodcastSpeeds({ not: 'a list' })).toEqual([]);

    const many = Array.from({ length: MAX_PODCAST_SPEEDS + 5 }, (_, i) => [
      `https://f${i}.example`,
      1.2,
    ]);
    const kept = parsePodcastSpeeds(many);
    expect(kept).toHaveLength(MAX_PODCAST_SPEEDS);
    expect(kept[0][0]).toBe('https://f5.example');
  });

  test('saves, reads back and forgets the oldest first', () => {
    savePodcastSpeed(NEWS, 1.5);
    savePodcastSpeed(TALK, 0.8);
    savePodcastSpeed(NEWS, 2);

    expect(readPodcastSpeed(NEWS)).toBe(2);
    expect(readPodcastSpeed(TALK)).toBe(0.8);
    expect(readPodcastSpeed('https://other.example/rss')).toBeUndefined();
    expect(JSON.parse(localStorage.getItem(PODCAST_SPEEDS_KEY) ?? '[]')).toEqual([
      [TALK, 0.8],
      [NEWS, 2],
    ]);
  });

  test('a full disk drops the older half rather than the new speed', () => {
    for (let i = 0; i < 8; i++) {
      savePodcastSpeed(`https://f${i}.example`, 1.2);
    }

    const stored: string[] = [];
    let full = true;
    replaceSetItem((_key: string, value: string) => {
      if (full) {
        full = false;
        throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
      }
      stored.push(value);
    });

    savePodcastSpeed(NEWS, 1.75);

    const written = JSON.parse(stored[0]) as Array<[string, number]>;
    expect(written[written.length - 1]).toEqual([NEWS, 1.75]);
    expect(written.length).toBeLessThan(9);
  });

  test('a moved feed keeps its speed under the new address', () => {
    savePodcastSpeed(NEWS, 1.5);

    expect(moveFeedPodcastSpeed(NEWS, 'https://news.example/new-rss')).toBe(true);

    expect(readPodcastSpeed(NEWS)).toBeUndefined();
    expect(readPodcastSpeed('https://news.example/new-rss')).toBe(1.5);
  });

  test('moveFeedState moves the speed with the rest of the feed', () => {
    savePodcastSpeed(NEWS, 1.5);

    moveFeedState(NEWS, 'https://news.example/new-rss');

    expect(readPodcastSpeed('https://news.example/new-rss')).toBe(1.5);
  });
});

describe('usePlaybackSpeed per podcast', () => {
  const setup = (feedUrl: string, podcastName: string) => {
    const audio = createFakeAudio('https://cdn.example/1.mp3');
    const audioRef = { current: audio };
    const hook = renderHook(
      ({ url, name }: { url: string; name: string }) => usePlaybackSpeed(audioRef, url, name),
      { initialProps: { url: feedUrl, name: podcastName } }
    );
    return { audio, ...hook };
  };

  test('remembers the speed chosen for each podcast and plays it there again', async () => {
    const { audio, result, rerender } = setup(NEWS, 'The News');

    await act(() => result.current.cycle());
    expect(result.current.speed).toBe(1.2);
    expect(result.current.announcement).toBe('Playback speed 1.2 times for The News');

    // A podcast with no speed of its own starts at the last one chosen
    rerender({ url: TALK, name: 'Long Talks' });
    expect(result.current.speed).toBe(1.2);

    await act(() => result.current.step(1));
    expect(result.current.speed).toBe(1.5);

    rerender({ url: NEWS, name: 'The News' });
    expect(result.current.speed).toBe(1.2);
    expect(audio.playbackRate).toBe(1.2);
    expect(audio.defaultPlaybackRate).toBe(1.2);
    // Changed without a press, so it is said
    expect(result.current.announcement).toBe('Playback speed 1.2 times, as set for The News');

    rerender({ url: TALK, name: 'Long Talks' });
    expect(result.current.speed).toBe(1.5);
  });

  test.each([
    [2, 1],
    [0.8, -1],
  ] as const)('stepping past %s leaves the shared speed alone', async (speed, direction) => {
    localStorage.setItem(PLAYBACK_SPEED_KEY, '1');
    savePodcastSpeed(NEWS, speed);
    const { audio, result, rerender } = setup(NEWS, 'The News');

    await act(() => result.current.step(direction));

    expect(audio.playbackRate).toBe(speed);
    expect(localStorage.getItem(PLAYBACK_SPEED_KEY)).toBe('1');
    rerender({ url: TALK, name: 'Long Talks' });
    expect(audio.playbackRate).toBe(1);
  });

  test('a reload plays each podcast at its own speed', () => {
    localStorage.setItem(PLAYBACK_SPEED_KEY, '1');
    savePodcastSpeed(TALK, 1.75);

    const { result, audio } = setup(TALK, 'Long Talks');

    expect(result.current.speed).toBe(1.75);
    expect(audio.playbackRate).toBe(1.75);
  });

  test('a speed from the browser menu is kept for the podcast playing', async () => {
    const { audio, result } = setup(NEWS, 'The News');
    audio.loadMetadata(600);

    await act(async () => {
      audio.playbackRate = 1.25;
      await new Promise(resolve => setTimeout(resolve, 0));
    });

    expect(result.current.speed).toBe(1.25);
    expect(readPodcastSpeed(NEWS)).toBe(1.25);
  });

  test('with nothing loaded the speed is the shared one, as before', async () => {
    const { result } = setup('', '');

    await act(() => result.current.cycle());

    expect(result.current.announcement).toBe('Playback speed 1.2 times');
    expect(localStorage.getItem(PODCAST_SPEEDS_KEY)).toBeNull();
    expect(localStorage.getItem(PLAYBACK_SPEED_KEY)).toBe('1.2');
  });
});
