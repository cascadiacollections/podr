import { act, renderHook } from '@testing-library/preact';

import { PLAYBACK_SPEED_KEY } from '../playbackSpeed';
import { usePlaybackSpeed } from '../usePlaybackSpeed';
import { createFakeAudio, IFakeAudio } from './fakeAudio';

describe('usePlaybackSpeed', () => {
  let audio: IFakeAudio;

  beforeEach(() => {
    audio = createFakeAudio('https://a.example/1.mp3');
  });

  afterEach(async () => {
    localStorage.clear();
  });

  const setup = () => {
    // As stable as the app's ref
    const audioRef = { current: audio };
    return renderHook(() => usePlaybackSpeed(audioRef));
  };

  it('starts at normal speed, saying nothing', async () => {
    const { result } = setup();

    expect(result.current.speed).toBe(1);
    expect(result.current.announcement).toBe('');
    expect(audio.playbackRate).toBe(1);
  });

  it('plays at the saved speed from the start', async () => {
    localStorage.setItem(PLAYBACK_SPEED_KEY, '1.5');
    const { result } = setup();

    expect(result.current.speed).toBe(1.5);
    expect(audio.playbackRate).toBe(1.5);
    expect(audio.defaultPlaybackRate).toBe(1.5);
  });

  it('cycles through the speeds from the button, saving and announcing each', async () => {
    const { result } = setup();
    const seen: number[] = [];

    for (let i = 0; i < 6; i++) {
      await act(() => result.current.cycle());
      seen.push(result.current.speed);
      expect(audio.playbackRate).toBe(result.current.speed);
      expect(localStorage.getItem(PLAYBACK_SPEED_KEY)).toBe(String(result.current.speed));
    }

    expect(seen).toEqual([1.2, 1.5, 1.75, 2, 0.8, 1]);
    expect(result.current.announcement).toBe('Playback speed 1 times');
  });

  it('steps with the keys, stopping at either end and saying so', async () => {
    const { result } = setup();

    await act(() => result.current.step(-1));
    expect(result.current.speed).toBe(0.8);
    expect(result.current.announcement).toBe('Playback speed 0.8 times, the slowest');

    await act(() => result.current.step(-1));
    expect(result.current.speed).toBe(0.8);

    for (let i = 0; i < 6; i++) {
      await act(() => result.current.step(1));
    }
    expect(result.current.speed).toBe(2);
    expect(audio.playbackRate).toBe(2);
    expect(result.current.announcement).toBe('Playback speed 2 times, the fastest');
  });

  it('plays each new episode at the chosen speed', async () => {
    const { result } = setup();
    await act(() => result.current.cycle());

    // A browser that does not keep defaultPlaybackRate across a new source
    audio.changeSource('https://a.example/2.mp3');
    audio.playbackRate = 1;
    await act(() => audio.loadMetadata(600));

    expect(audio.playbackRate).toBe(1.2);
    expect(result.current.speed).toBe(1.2);
  });

  it("adopts a speed chosen from the browser's own audio menu", async () => {
    const { result } = setup();
    await act(() => audio.loadMetadata(600));

    await act(async () => {
      audio.playbackRate = 1.25;
      // jsdom fires ratechange on a later task
      await new Promise(resolve => setTimeout(resolve, 0));
    });

    expect(result.current.speed).toBe(1.25);
    expect(audio.defaultPlaybackRate).toBe(1.25);
    expect(localStorage.getItem(PLAYBACK_SPEED_KEY)).toBe('1.25');
    // The browser's menu speaks for itself
    expect(result.current.announcement).toBe('');
  });

  it('ignores a rate change while a source loads, and a rate it would not keep', async () => {
    localStorage.setItem(PLAYBACK_SPEED_KEY, '1.5');
    const { result } = setup();

    await act(async () => {
      // Still loading: the browser's reset, not a choice
      audio.playbackRate = 1;
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expect(result.current.speed).toBe(1.5);

    await act(() => audio.loadMetadata(600));
    expect(audio.playbackRate).toBe(1.5);

    await act(async () => {
      audio.playbackRate = 16;
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expect(result.current.speed).toBe(1.5);
    expect(localStorage.getItem(PLAYBACK_SPEED_KEY)).toBe('1.5');
  });

  it('still changes speed where storage is refused', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(global, 'localStorage');
    Object.defineProperty(global, 'localStorage', {
      get: () => {
        throw new DOMException('Access is denied for this document.', 'SecurityError');
      },
      configurable: true,
    });

    try {
      const { result } = setup();
      expect(result.current.speed).toBe(1);

      await act(() => result.current.cycle());
      expect(result.current.speed).toBe(1.2);
      expect(audio.playbackRate).toBe(1.2);
    } finally {
      Object.defineProperty(global, 'localStorage', descriptor as PropertyDescriptor);
    }
  });

  it('still changes speed on a full disk', async () => {
    const original = Object.getOwnPropertyDescriptor(localStorage, 'setItem') as PropertyDescriptor;
    Object.defineProperty(localStorage, 'setItem', {
      ...original,
      value: () => {
        throw new DOMException('full', 'QuotaExceededError');
      },
    });

    try {
      const { result } = setup();
      await act(() => result.current.cycle());
      expect(result.current.speed).toBe(1.2);
      expect(audio.playbackRate).toBe(1.2);
    } finally {
      Object.defineProperty(localStorage, 'setItem', original);
    }
  });

  it('stops listening to the element once unmounted', async () => {
    const { result, unmount } = setup();
    await act(async () => unmount());
    audio.loadMetadata(600);

    audio.playbackRate = 1.25;
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(result.current.speed).toBe(1);
  });
});
