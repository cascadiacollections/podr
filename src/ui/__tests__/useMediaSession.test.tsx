/**
 * Lock-screen and notification controls. jsdom has no Media Session, so each
 * test installs a recording stand-in on navigator and removes it afterwards.
 */
import { act, renderHook } from '@testing-library/preact';

import { INowPlaying } from '../PlayerBar';
import { toMediaArtwork, useMediaSession } from '../useMediaSession';
import { usePlaybackSpeed } from '../usePlaybackSpeed';
import { createFakeAudio } from './fakeAudio';

class FakeMediaMetadata {
  public readonly title: string;
  public readonly artist: string;
  public readonly album: string;
  public readonly artwork: ReadonlyArray<MediaImage>;

  public constructor(init: MediaMetadataInit) {
    this.title = init.title ?? '';
    this.artist = init.artist ?? '';
    this.album = init.album ?? '';
    this.artwork = init.artwork ?? [];
  }
}

interface IFakeSession {
  metadata: FakeMediaMetadata | null;
  playbackState: MediaSessionPlaybackState;
  readonly handlers: Map<MediaSessionAction, MediaSessionActionHandler | null>;
  readonly setActionHandler: jest.Mock;
  readonly setPositionState: jest.Mock;
}

const episode: INowPlaying = {
  guid: 'episode-1',
  feedUrl: 'https://feeds.example/history',
  title: 'The Great Fire of London',
  podcastName: 'The Rest Is History',
  artworkUrl: 'http://cdn.example.com/100.jpg',
  largeArtworkUrl: 'https://cdn.example.com/600.jpg',
};

function installSession(unsupported: ReadonlyArray<MediaSessionAction> = []): IFakeSession {
  const handlers = new Map<MediaSessionAction, MediaSessionActionHandler | null>();
  const session: IFakeSession = {
    metadata: null,
    playbackState: 'none',
    handlers,
    setActionHandler: jest.fn(
      (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
        if (unsupported.includes(action)) {
          throw new TypeError(`"${action}" is not a valid MediaSessionAction`);
        }
        handlers.set(action, handler);
      }
    ),
    setPositionState: jest.fn(),
  };

  Object.defineProperty(navigator, 'mediaSession', { value: session, configurable: true });
  Object.defineProperty(window, 'MediaMetadata', {
    value: FakeMediaMetadata,
    configurable: true,
    writable: true,
  });

  return session;
}

const run = (
  session: IFakeSession,
  action: MediaSessionAction,
  details: Partial<MediaSessionActionDetails> = {}
): void => {
  session.handlers.get(action)?.({ action, ...details } as MediaSessionActionDetails);
};

afterEach(() => {
  delete (navigator as { mediaSession?: unknown }).mediaSession;
  delete (window as { MediaMetadata?: unknown }).MediaMetadata;
});

describe('useMediaSession', () => {
  it('names the episode, the podcast and its artwork for the lock screen', () => {
    const session = installSession();
    const audio = createFakeAudio('https://a.example/1.mp3');

    renderHook(() => useMediaSession({ current: audio }, episode));

    expect(session.metadata).toEqual({
      title: 'The Great Fire of London',
      artist: 'The Rest Is History',
      album: 'The Rest Is History',
      artwork: [
        { src: 'https://cdn.example.com/100.jpg', sizes: '100x100' },
        { src: 'https://cdn.example.com/600.jpg', sizes: '600x600' },
      ],
    });
  });

  it('follows the episode in the player, and clears when there is none', () => {
    const session = installSession();
    const audio = createFakeAudio('https://a.example/1.mp3');

    const { rerender } = renderHook(
      ({ playing }: { playing?: INowPlaying }) => useMediaSession({ current: audio }, playing),
      { initialProps: { playing: episode as INowPlaying | undefined } }
    );

    rerender({ playing: { ...episode, title: 'The Plague' } });
    expect(session.metadata?.title).toBe('The Plague');

    rerender({ playing: undefined });
    expect(session.metadata).toBeNull();
  });

  it('plays, pauses and skips from the lock screen', () => {
    const session = installSession();
    const audio = createFakeAudio('https://a.example/1.mp3');
    audio.setDuration(3600);

    renderHook(() => useMediaSession({ current: audio }, episode));

    run(session, 'play');
    expect(audio.paused).toBe(false);
    expect(session.playbackState).toBe('playing');

    run(session, 'pause');
    expect(audio.paused).toBe(true);
    expect(session.playbackState).toBe('paused');

    run(session, 'seekforward');
    expect(audio.currentTime).toBe(30);

    run(session, 'seekbackward');
    expect(audio.currentTime).toBe(15);

    // A headset or watch can ask for its own skip length
    run(session, 'seekforward', { seekOffset: 10 });
    expect(audio.currentTime).toBe(25);

    run(session, 'seekto', { seekTime: 1200 });
    expect(audio.currentTime).toBe(1200);

    run(session, 'seekto', {});
    expect(audio.currentTime).toBe(1200);
  });

  it('uses fastSeek while the lock-screen scrubber is dragged', () => {
    const session = installSession();
    const audio = createFakeAudio('https://a.example/1.mp3');
    const fastSeek = jest.fn();
    audio.fastSeek = fastSeek;

    renderHook(() => useMediaSession({ current: audio }, episode));
    run(session, 'seekto', { seekTime: 90, fastSeek: true });

    expect(fastSeek).toHaveBeenCalledWith(90);
  });

  it('clamps finite times and ignores non-finite times for fastSeek', () => {
    const session = installSession();
    const audio = createFakeAudio('https://a.example/1.mp3');
    audio.setDuration(600);
    const fastSeek = jest.fn();
    audio.fastSeek = fastSeek;

    renderHook(() => useMediaSession({ current: audio }, episode));

    run(session, 'seekto', { seekTime: Number.NaN, fastSeek: true });
    run(session, 'seekto', { seekTime: Number.POSITIVE_INFINITY, fastSeek: true });
    expect(fastSeek).not.toHaveBeenCalled();

    run(session, 'seekto', { seekTime: -15, fastSeek: true });
    expect(fastSeek).toHaveBeenLastCalledWith(0);

    run(session, 'seekto', { seekTime: 999, fastSeek: true });
    expect(fastSeek).toHaveBeenLastCalledWith(600);
  });

  it('reports the position, so the lock screen shows a scrubber', () => {
    const session = installSession();
    const audio = createFakeAudio('https://a.example/1.mp3');

    renderHook(() => useMediaSession({ current: audio }, episode));

    audio.setDuration(600);
    expect(session.setPositionState).toHaveBeenLastCalledWith({
      duration: 600,
      playbackRate: 1,
      position: 0,
    });

    audio.currentTime = 120;
    expect(session.setPositionState).toHaveBeenLastCalledWith({
      duration: 600,
      playbackRate: 1,
      position: 120,
    });

    // A stream has no length to scrub through
    audio.setDuration(Number.POSITIVE_INFINITY);
    expect(session.setPositionState).toHaveBeenLastCalledWith();
  });

  it('resyncs the lock-screen scrubber when playback resumes after buffering', () => {
    const session = installSession();
    const audio = createFakeAudio('https://a.example/1.mp3');
    audio.setDuration(600);

    renderHook(() => useMediaSession({ current: audio }, episode));

    run(session, 'play');
    audio.playTo(120);
    audio.dispatchEvent(new Event('waiting'));

    // Recovering from a stall fires `playing` without another `play` event.
    audio.dispatchEvent(new Event('playing'));

    expect(session.setPositionState).toHaveBeenLastCalledWith({
      duration: 600,
      playbackRate: 1,
      position: 120,
    });
  });

  it('reports the playback speed with the position, and follows a change of speed', async () => {
    const session = installSession();
    const audio = createFakeAudio('https://a.example/1.mp3');
    const audioRef = { current: audio };

    const { result } = renderHook(() => {
      useMediaSession(audioRef, episode);
      return usePlaybackSpeed(audioRef);
    });
    audio.setDuration(600);
    audio.currentTime = 120;

    await act(async () => {
      result.current.cycle();
      // jsdom fires ratechange on a later task
      await new Promise(resolve => setTimeout(resolve, 0));
    });

    // The lock screen's scrubber moves at the speed the audio plays at
    expect(session.setPositionState).toHaveBeenLastCalledWith({
      duration: 600,
      playbackRate: 1.2,
      position: 120,
    });

    audio.currentTime = 300;
    expect(session.setPositionState).toHaveBeenLastCalledWith({
      duration: 600,
      playbackRate: 1.2,
      position: 300,
    });
    localStorage.clear();
  });

  it('carries on when the browser refuses an action or a position', () => {
    const session = installSession(['seekto']);
    session.setPositionState.mockImplementation(() => {
      throw new TypeError('position exceeds duration');
    });
    const audio = createFakeAudio('https://a.example/1.mp3');

    renderHook(() => useMediaSession({ current: audio }, episode));
    audio.setDuration(600);

    expect(session.handlers.has('seekto')).toBe(false);
    run(session, 'play');
    expect(audio.paused).toBe(false);
  });

  it('releases the controls when the player unmounts', async () => {
    const session = installSession();
    const audio = createFakeAudio('https://a.example/1.mp3');

    const { unmount } = renderHook(() => useMediaSession({ current: audio }, episode));
    expect(session.handlers.size).toBe(5);
    // Preact runs an unmounted component's effect cleanups after paint; act flushes them
    await act(() => unmount());

    expect([...session.handlers.values()].every(handler => handler === null)).toBe(true);

    session.setPositionState.mockClear();
    audio.setDuration(600);
    expect(session.setPositionState).not.toHaveBeenCalled();
  });

  it('does nothing, without errors, where the browser has no Media Session', async () => {
    const audio = createFakeAudio('https://a.example/1.mp3');

    expect('mediaSession' in navigator).toBe(false);

    const { rerender, unmount } = renderHook(
      ({ playing }: { playing?: INowPlaying }) => useMediaSession({ current: audio }, playing),
      { initialProps: { playing: episode as INowPlaying | undefined } }
    );
    rerender({ playing: undefined });
    audio.setDuration(600);
    await act(() => unmount());
  });

  it('shows no artwork rather than an unsafe or non-web one', () => {
    expect(toMediaArtwork({ ...episode, artworkUrl: 'javascript:alert(1)' })).toEqual([
      { src: 'https://cdn.example.com/600.jpg' },
    ]);
    expect(
      toMediaArtwork({ ...episode, artworkUrl: '', largeArtworkUrl: 'data:image/png;base64,AA' })
    ).toEqual([]);
    expect(
      toMediaArtwork({
        ...episode,
        artworkUrl: '/relative/100.jpg',
        largeArtworkUrl: 'not-a-url',
      })
    ).toEqual([]);
    expect(
      toMediaArtwork({
        ...episode,
        artworkUrl: '/relative/100.jpg',
        largeArtworkUrl: 'http://cdn.example.com/600.jpg',
      })
    ).toEqual([{ src: 'https://cdn.example.com/600.jpg' }]);
    expect(
      toMediaArtwork({
        ...episode,
        artworkUrl: 'https://cdn.example.com/a.jpg',
        largeArtworkUrl: 'https://cdn.example.com/a.jpg',
      })
    ).toEqual([{ src: 'https://cdn.example.com/a.jpg' }]);
  });
});
