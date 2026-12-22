/**
 * The sleep timer against Jest's fake clock. `jest.advanceTimersByTime` moves
 * Date.now(), performance.now() and the timers together, as time passing
 * normally does. `jest.setSystemTime` moves only Date.now(), which is what a
 * device waking from sleep (forward) or a clock set by hand (back) looks like
 * to the page: performance.now() stopped, and no timer ran in between.
 */
import { act, renderHook } from '@testing-library/preact';

import { useMediaSession } from '../useMediaSession';
import { useSleepTimer } from '../useSleepTimer';
import { createFakeAudio, IFakeAudio } from './fakeAudio';

const MINUTE = 60_000;

describe('useSleepTimer', () => {
  let audio: IFakeAudio;
  let pause: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-15T23:00:00Z'));
    audio = createFakeAudio('https://a.example/1.mp3');
    audio.loadMetadata(3 * 60 * 60);
    pause = jest.spyOn(audio, 'pause');
  });

  afterEach(() => {
    jest.useRealTimers();
    delete (navigator as { mediaSession?: unknown }).mediaSession;
  });

  const setup = () => {
    // As stable as the app's ref
    const audioRef = { current: audio };
    return renderHook(() => useSleepTimer(audioRef));
  };

  const advance = async (ms: number): Promise<void> => {
    await act(() => {
      jest.advanceTimersByTime(ms);
    });
  };

  /** Date.now() jumps; performance.now() and the timers stand still */
  const jumpWallClock = (ms: number): void => {
    jest.setSystemTime(Date.now() + ms);
  };

  const startPlaying = async (): Promise<void> => {
    await act(async () => {
      await audio.play();
    });
  };

  it('starts off, saying nothing', () => {
    const { result } = setup();

    expect(result.current.choice).toBe('off');
    expect(result.current.minutesLeft).toBe(0);
    expect(result.current.announcement).toBe('');
    expect(jest.getTimerCount()).toBe(0);
  });

  it('shows the minutes picked, rounded up, then counts down', async () => {
    const { result } = setup();
    await startPlaying();

    await act(() => result.current.choose(15));
    expect(result.current.choice).toBe(15);
    expect(result.current.minutesLeft).toBe(15);
    expect(result.current.announcement).toBe('Sleep timer set for 15 minutes');

    await advance(1_000);
    expect(result.current.minutesLeft).toBe(15);

    await advance(59_000);
    expect(result.current.minutesLeft).toBe(14);

    await advance(13 * MINUTE + 30_000);
    expect(result.current.minutesLeft).toBe(1);
    expect(audio.paused).toBe(false);
  });

  it('pauses when the time is up and goes back to off', async () => {
    const { result } = setup();
    await startPlaying();

    await act(() => result.current.choose(15));
    await advance(15 * MINUTE);

    expect(pause).toHaveBeenCalledTimes(1);
    expect(audio.paused).toBe(true);
    expect(result.current.choice).toBe('off');
    expect(result.current.minutesLeft).toBe(0);
    expect(result.current.announcement).toBe('Sleep timer ended');
    // Nothing left running
    expect(jest.getTimerCount()).toBe(0);
  });

  it('tells the lock screen playback paused', async () => {
    const session = { playbackState: 'none', setActionHandler: jest.fn() };
    Object.defineProperty(navigator, 'mediaSession', { value: session, configurable: true });

    const audioRef = { current: audio };
    const { result } = renderHook(() => {
      useMediaSession(audioRef, undefined);
      return useSleepTimer(audioRef);
    });

    await startPlaying();
    expect(session.playbackState).toBe('playing');

    await act(() => result.current.choose(30));
    await advance(30 * MINUTE);

    expect(session.playbackState).toBe('paused');
  });

  it('pauses as soon as the page wakes after the device slept past the time', async () => {
    const { result } = setup();
    await startPlaying();
    await act(() => result.current.choose(15));
    await advance(5 * MINUTE);

    // Asleep for 20 minutes: no timer ran, and performance.now() stood still
    jumpWallClock(20 * MINUTE);
    expect(audio.paused).toBe(false);

    await act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(audio.paused).toBe(true);
    expect(result.current.announcement).toBe('Sleep timer ended');
  });

  it('notices the time is up from playback progress alone', async () => {
    const { result } = setup();
    await startPlaying();
    await act(() => result.current.choose(30));

    jumpWallClock(31 * MINUTE);
    await act(() => audio.playTo(120));

    expect(audio.paused).toBe(true);
    expect(result.current.choice).toBe('off');
  });

  it('counts the sleep but keeps the rest of the time', async () => {
    const { result } = setup();
    await startPlaying();
    await act(() => result.current.choose(30));

    jumpWallClock(20 * MINUTE);
    await act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(audio.paused).toBe(false);
    expect(result.current.minutesLeft).toBe(10);
  });

  it('does not run long when the clock is set back', async () => {
    const { result } = setup();
    await startPlaying();
    await act(() => result.current.choose(15));

    jumpWallClock(-60 * MINUTE);
    await advance(14 * MINUTE);

    expect(audio.paused).toBe(false);
    expect(result.current.minutesLeft).toBe(1);

    await advance(MINUTE);
    expect(audio.paused).toBe(true);
    expect(result.current.announcement).toBe('Sleep timer ended');
  });

  it('pauses again at once if played after the time ran out', async () => {
    const { result } = setup();
    await startPlaying();
    await act(() => result.current.choose(15));

    // Paused by hand, then the phone slept past the time
    await act(() => audio.pause());
    jumpWallClock(16 * MINUTE);
    pause.mockClear();

    // Play from the lock screen
    await startPlaying();

    expect(pause).toHaveBeenCalledTimes(1);
    expect(audio.paused).toBe(true);
    expect(result.current.choice).toBe('off');
  });

  it('ends quietly when the time runs out while paused', async () => {
    const { result } = setup();
    await startPlaying();
    await act(() => result.current.choose(15));
    await act(() => audio.pause());
    pause.mockClear();

    await advance(15 * MINUTE);

    expect(pause).not.toHaveBeenCalled();
    expect(result.current.choice).toBe('off');
    expect(result.current.announcement).toBe('Sleep timer ended');
  });

  it('fades the player volume over the last seconds and puts it back after pausing', async () => {
    const { result } = setup();
    audio.volume = 0.8;
    await startPlaying();
    await act(() => result.current.choose(15));

    await advance(15 * MINUTE - 11_000);
    expect(audio.volume).toBe(0.8);

    await advance(6_000);
    // 5 s left: a quarter of the starting volume
    expect(audio.volume).toBeCloseTo(0.2);

    await advance(5_000);
    expect(audio.paused).toBe(true);
    expect(audio.volume).toBe(0.8);
  });

  it('cancels: Off stops the countdown and puts the volume back', async () => {
    const { result } = setup();
    await startPlaying();
    await act(() => result.current.choose(15));
    await advance(15 * MINUTE - 4_000);
    expect(audio.volume).toBeLessThan(1);

    await act(() => result.current.choose('off'));

    expect(audio.volume).toBe(1);
    expect(result.current.choice).toBe('off');
    expect(result.current.announcement).toBe('Sleep timer off');
    expect(jest.getTimerCount()).toBe(0);

    await advance(60 * MINUTE);
    jumpWallClock(60 * MINUTE);
    await act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      audio.playTo(600);
    });
    expect(audio.paused).toBe(false);
  });

  it('starts over when another time, or the same one, is picked', async () => {
    const { result } = setup();
    await startPlaying();
    await act(() => result.current.choose(15));
    await advance(10 * MINUTE);

    await act(() => result.current.choose(15));
    expect(result.current.minutesLeft).toBe(15);
    expect(result.current.announcement).toBe('Sleep timer restarted for 15 minutes');

    await act(() => result.current.choose(45));
    expect(result.current.announcement).toBe('Sleep timer set for 45 minutes');
    await advance(44 * MINUTE);
    expect(audio.paused).toBe(false);
    await advance(MINUTE);
    expect(audio.paused).toBe(true);
  });

  it('end of episode: waits for the episode to end, however long that takes', async () => {
    const { result } = setup();
    await startPlaying();
    await act(() => result.current.choose('episode'));

    expect(result.current.announcement).toBe('Sleep timer set for the end of this episode');
    expect(result.current.minutesLeft).toBe(0);
    // No countdown to check
    expect(jest.getTimerCount()).toBe(0);

    await advance(120 * MINUTE);
    expect(audio.paused).toBe(false);
    expect(result.current.choice).toBe('episode');

    await act(() => audio.end());

    expect(result.current.choice).toBe('off');
    expect(result.current.announcement).toBe('Sleep timer ended');
  });

  it('end of episode: ignores a stale ended event after switching sources', async () => {
    const { result } = setup();
    await startPlaying();
    await act(() => result.current.choose('episode'));

    await act(() => {
      audio.changeSource('https://a.example/2.mp3');
      audio.loadMetadata(600);
    });
    await startPlaying();
    await act(() => {
      audio.dispatchEvent(new Event('ended'));
    });

    expect(audio.paused).toBe(false);
    expect(result.current.choice).toBe('episode');

    await act(() => audio.end());

    expect(result.current.choice).toBe('off');
    expect(result.current.announcement).toBe('Sleep timer ended');
  });

  it('end of episode: cancelled, the next ending says nothing', async () => {
    const { result } = setup();
    await startPlaying();
    await act(() => result.current.choose('episode'));
    await act(() => result.current.choose('off'));

    await act(() => audio.end());

    expect(result.current.announcement).toBe('Sleep timer off');
  });

  it('stops listening when unmounted', async () => {
    const { result, unmount } = setup();
    await act(() => result.current.choose(15));
    expect(jest.getTimerCount()).toBe(1);

    await act(() => unmount());

    expect(jest.getTimerCount()).toBe(0);
  });

  it('restores volume if unmounted during the fade', async () => {
    const { result, unmount } = setup();
    audio.volume = 0.8;
    await startPlaying();
    await act(() => result.current.choose(15));

    await advance(15 * MINUTE - 5_000);
    expect(audio.volume).toBeCloseTo(0.2);

    await act(() => unmount());

    expect(audio.volume).toBe(0.8);
  });

  it('restores the previous media element volume when switching transports during a fade', async () => {
    const video = createFakeAudio('https://a.example/video.mp4');
    video.loadMetadata(3600);
    audio.volume = 0.8;
    video.volume = 0.6;

    const audioRef = { current: audio };
    const videoRef = { current: video };
    const { result, rerender } = renderHook(
      ({ mediaRef }: { mediaRef: { readonly current: HTMLMediaElement | null } }) =>
        useSleepTimer(mediaRef),
      { initialProps: { mediaRef: audioRef } }
    );

    await startPlaying();
    await act(() => result.current.choose(15));
    await advance(15 * MINUTE - 5_000);
    expect(audio.volume).toBeCloseTo(0.2);

    rerender({ mediaRef: videoRef });

    expect(audio.volume).toBe(0.8);
    expect(video.volume).toBe(0.6);
  });
});
