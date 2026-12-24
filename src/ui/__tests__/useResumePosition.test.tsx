import { act, cleanup, renderHook } from '@testing-library/preact';

import { PLAYED_EPISODES_KEY } from '../playedEpisodes';
import { INowPlaying } from '../PlayerBar';
import { episodeKey, RESUME_POSITIONS_KEY } from '../resumePositions';
import { RESUME_SAVE_INTERVAL_MS, useResumePosition } from '../useResumePosition';
import { createFakeAudio, IFakeAudio } from './fakeAudio';

const FEED = 'https://feeds.example/show';

const episode = (guid: string): INowPlaying => ({
  guid,
  feedUrl: FEED,
  title: `Episode ${guid}`,
  podcastName: 'The Show',
  artworkUrl: '',
});

const stored = (): Array<[string, number]> =>
  JSON.parse(localStorage.getItem(RESUME_POSITIONS_KEY) ?? '[]') as Array<[string, number]>;

const savedAt = (guid: string): number | undefined =>
  stored().find(([key]) => key === episodeKey(FEED, guid))?.[1];

const playedKeys = (): string[] =>
  JSON.parse(localStorage.getItem(PLAYED_EPISODES_KEY) ?? '[]') as string[];

const seed = (entries: Array<[string, number]>): void => {
  localStorage.setItem(
    RESUME_POSITIONS_KEY,
    JSON.stringify(entries.map(([guid, seconds]) => [episodeKey(FEED, guid), seconds]))
  );
};

describe('useResumePosition', () => {
  let audio: IFakeAudio;

  beforeEach(() => {
    jest.useFakeTimers({ now: Date.parse('2026-12-15T12:00:00Z') });
    audio = createFakeAudio('https://cdn.example/a.mp3');
  });

  afterEach(async () => {
    // Unmounting saves the last position, so it goes before the storage is
    // cleared. Preact 11 runs an unmounted effect's cleanup after paint, which act flushes.
    await act(() => cleanup());
    jest.useRealTimers();
    localStorage.clear();
  });

  /** Renders the hook for an episode (null for none), loaded into the element as the player would */
  const setup = (nowPlaying: INowPlaying | null = episode('a'), listed = FEED) => {
    // As stable as the app's ref
    const audioRef = { current: audio };
    return renderHook(
      ({ playing, feedUrl }: { playing: INowPlaying | undefined; feedUrl: string }) =>
        useResumePosition(audioRef, playing, feedUrl),
      { initialProps: { playing: nowPlaying ?? undefined, feedUrl: listed } }
    );
  };

  it('plays a saved episode from where it was left, once its length is known', async () => {
    seed([['a', 754]]);
    setup();

    // Not before the metadata: the saved place could be past the end
    expect(audio.currentTime).toBe(0);

    await act(() => audio.loadMetadata(3600));
    expect(audio.currentTime).toBe(754);
  });

  it('restores at once when the metadata loaded before the hook ran', async () => {
    seed([['a', 754]]);
    audio.loadMetadata(3600);
    setup();

    expect(audio.currentTime).toBe(754);
  });

  it('starts from the beginning in the last half minute, or past the end', async () => {
    seed([['a', 3580]]);
    setup();
    await act(() => audio.loadMetadata(3600));
    expect(audio.currentTime).toBe(0);

    seed([['a', 754]]);
    const other = createFakeAudio('https://cdn.example/a.mp3');
    const otherRef = { current: other };
    const playing = episode('a');
    renderHook(() => useResumePosition(otherRef, playing));
    await act(() => other.loadMetadata(600));
    expect(other.currentTime).toBe(0);
  });

  it('saves every few seconds while playing, not on every time update', async () => {
    setup();
    await act(() => audio.loadMetadata(3600));

    await act(() => audio.playTo(100));
    expect(savedAt('a')).toBeUndefined();

    jest.advanceTimersByTime(RESUME_SAVE_INTERVAL_MS - 1);
    await act(() => audio.playTo(104));
    expect(savedAt('a')).toBeUndefined();

    jest.advanceTimersByTime(1);
    await act(() => audio.playTo(105));
    expect(savedAt('a')).toBe(105);

    jest.advanceTimersByTime(1000);
    await act(() => audio.playTo(106));
    expect(savedAt('a')).toBe(105);
  });

  it('keeps the saved place when the same episode reloads to try again', async () => {
    setup();
    await act(() => audio.loadMetadata(3600));
    jest.advanceTimersByTime(RESUME_SAVE_INTERVAL_MS);
    await act(() => audio.playTo(1500));
    expect(savedAt('a')).toBe(1500);

    // The host went away; Try again reloads the source, which reports 0
    // before anything has loaded
    jest.advanceTimersByTime(RESUME_SAVE_INTERVAL_MS * 4);
    await act(() => audio.changeSource('https://cdn.example/a.mp3'));
    await act(() => audio.pause());

    expect(savedAt('a')).toBe(1500);
  });

  it('saves at once on pause, and when the page is hidden or closed', async () => {
    setup();
    await act(() => audio.loadMetadata(3600));

    await act(() => {
      audio.playTo(200);
      audio.pause();
    });
    expect(savedAt('a')).toBe(200);

    await act(() => audio.playTo(300));
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    try {
      await act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
    } finally {
      delete (document as { visibilityState?: unknown }).visibilityState;
    }
    expect(savedAt('a')).toBe(300);

    // Becoming visible again is not a reason to save
    await act(() => audio.playTo(350));
    await act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(savedAt('a')).toBe(300);

    await act(() => audio.playTo(400));
    await act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(savedAt('a')).toBe(400);
  });

  it('saves immediately on seek and keeps the seeked place when another episode replaces it', async () => {
    const { result, rerender } = setup();
    await act(() => audio.loadMetadata(3600));
    await act(() => {
      audio.playTo(200);
      audio.pause();
    });
    expect(savedAt('a')).toBe(200);

    // Seeking while paused (arrow keys, scrubber, Media Session) must persist
    // and update lastTime before another episode replaces the source.
    await act(() => {
      audio.currentTime = 1800;
    });
    expect(savedAt('a')).toBe(1800);
    expect(result.current.positions.get('a')).toBe(1800);

    await act(() => {
      audio.changeSource('https://cdn.example/b.mp3');
    });
    rerender({ playing: episode('b'), feedUrl: FEED });
    expect(savedAt('a')).toBe(1800);
  });

  it('updates saved state when seeking to the start or into the outro while paused', async () => {
    const { result } = setup();
    await act(() => audio.loadMetadata(3600));
    await act(() => {
      audio.playTo(500);
      audio.pause();
    });
    expect(savedAt('a')).toBe(500);

    await act(() => {
      audio.currentTime = 0;
    });
    expect(savedAt('a')).toBeUndefined();
    expect(result.current.positions.has('a')).toBe(false);

    await act(() => {
      audio.currentTime = 3590;
    });
    expect(savedAt('a')).toBeUndefined();
    expect(playedKeys()).toEqual([episodeKey(FEED, 'a')]);
    expect(result.current.played.has('a')).toBe(true);
  });

  it('ignores seeked events before metadata loads or during a reload', async () => {
    seed([['a', 754]]);
    setup();

    await act(() => {
      audio.currentTime = 100;
    });
    expect(savedAt('a')).toBe(754);

    await act(() => audio.loadMetadata(3600));
    expect(audio.currentTime).toBe(754);

    await act(() => audio.changeSource('https://cdn.example/a.mp3'));
    await act(() => {
      audio.currentTime = 0;
    });
    expect(savedAt('a')).toBe(754);
  });

  it('forgets an episode that played to the end', async () => {
    seed([
      ['a', 754],
      ['b', 99],
    ]);
    setup();
    await act(() => audio.loadMetadata(3600));
    await act(() => audio.end());

    expect(savedAt('a')).toBeUndefined();
    expect(savedAt('b')).toBe(99);
  });

  it('keeps where an episode got to when another one replaces it', async () => {
    seed([['a', 754]]);
    const { rerender } = setup();
    await act(() => audio.loadMetadata(3600));
    await act(() => audio.playTo(800));

    // The click that chooses the next episode sets its source before the
    // effect for the first one is cleaned up. Its reset to 0 is not saved
    // as the first episode's position.
    await act(() => {
      audio.changeSource('https://cdn.example/b.mp3');
      audio.pause();
    });
    expect(savedAt('a')).toBe(754);

    rerender({ playing: episode('b'), feedUrl: FEED });
    expect(savedAt('a')).toBe(800);

    // The new episode is saved under its own key
    await act(() => audio.loadMetadata(1200));
    await act(() => {
      audio.playTo(60);
      audio.pause();
    });
    expect(savedAt('b')).toBe(60);
    expect(savedAt('a')).toBe(800);
  });

  it('does not overwrite a saved position before restoring it', async () => {
    seed([['a', 754]]);
    setup();

    // Loading fires a time update at 0 and may pause before the metadata
    await act(() => {
      audio.playTo(0);
      audio.pause();
    });
    jest.advanceTimersByTime(RESUME_SAVE_INTERVAL_MS);
    await act(() => audio.playTo(0));
    window.dispatchEvent(new Event('pagehide'));

    expect(savedAt('a')).toBe(754);
  });

  it('lists the positions of the open podcast, refreshed when one changes', async () => {
    localStorage.setItem(
      RESUME_POSITIONS_KEY,
      JSON.stringify([
        [episodeKey(FEED, 'a'), 754],
        [episodeKey('https://other.example/feed', 'z'), 42],
        [episodeKey(FEED, 'b'), 99],
      ])
    );
    const { result, rerender } = setup(null);

    expect([...result.current.positions]).toEqual([
      ['a', 754],
      ['b', 99],
    ]);

    rerender({ playing: undefined, feedUrl: '' });
    expect(result.current.positions.size).toBe(0);

    rerender({ playing: episode('a'), feedUrl: FEED });
    await act(() => audio.loadMetadata(3600));
    await act(() => {
      audio.playTo(900);
      audio.pause();
    });
    expect(result.current.positions.get('a')).toBe(900);
  });

  describe('played episodes', () => {
    it('marks an episode played when it ends, and lists it', async () => {
      const { result } = setup();
      await act(() => audio.loadMetadata(3600));
      await act(() => audio.playTo(1200));

      await act(() => audio.end());
      expect(playedKeys()).toEqual([episodeKey(FEED, 'a')]);
      expect(savedAt('a')).toBeUndefined();
      expect([...result.current.played]).toEqual(['a']);
    });

    it('keeps the new episode’s progress when a stale ended event arrives', async () => {
      seed([['b', 754]]);
      const { result, rerender } = setup();
      await act(() => audio.loadMetadata(3600));
      await act(() => audio.changeSource('https://cdn.example/b.mp3'));
      rerender({ playing: episode('b'), feedUrl: FEED });
      await act(() => audio.loadMetadata(3600));
      expect(audio.currentTime).toBe(754);

      // The previous source's queued event arrives after the new one is ready.
      await act(() => {
        audio.dispatchEvent(new Event('ended'));
      });

      expect(playedKeys()).toEqual([]);
      expect(result.current.played.has('b')).toBe(false);
      expect(savedAt('b')).toBe(754);
    });

    it('counts leaving an episode in its outro as finishing it', async () => {
      setup();
      await act(() => audio.loadMetadata(3600));
      await act(() => {
        audio.playTo(3590);
        audio.pause();
      });

      expect(playedKeys()).toEqual([episodeKey(FEED, 'a')]);
      expect(savedAt('a')).toBeUndefined();
    });

    it('makes a played episode unplayed once it is heard again past the start', async () => {
      localStorage.setItem(PLAYED_EPISODES_KEY, JSON.stringify([episodeKey(FEED, 'a')]));
      const { result } = setup();
      expect(result.current.played.has('a')).toBe(true);
      await act(() => audio.loadMetadata(3600));

      // The first seconds of a replay do not count
      await act(() => {
        audio.playTo(5);
        audio.pause();
      });
      expect(playedKeys()).toEqual([episodeKey(FEED, 'a')]);

      await act(() => {
        audio.playTo(60);
        audio.pause();
      });
      expect(playedKeys()).toEqual([]);
      expect(result.current.played.has('a')).toBe(false);
      expect(result.current.positions.get('a')).toBe(60);
    });

    it('does not read the played list on every periodic save', async () => {
      setup();
      await act(() => audio.loadMetadata(3600));
      // The stand-in's getItem is already a jest.fn, which keeps earlier calls
      const getItem = jest.spyOn(localStorage, 'getItem');
      getItem.mockClear();

      for (let second = 100; second <= 130; second += 5) {
        jest.advanceTimersByTime(RESUME_SAVE_INTERVAL_MS);
        await act(() => audio.playTo(second));
      }

      const playedReads = getItem.mock.calls.filter(
        ([name]: [string]) => name === PLAYED_EPISODES_KEY
      );
      expect(playedReads).toHaveLength(1);
    });

    it('marks a listed episode played or unplayed, forgetting where it was left', async () => {
      seed([
        ['b', 754],
        ['c', 99],
      ]);
      const { result } = setup(null);
      expect(result.current.positions.get('b')).toBe(754);

      await act(() => result.current.setPlayed('b', true));
      expect(playedKeys()).toEqual([episodeKey(FEED, 'b')]);
      expect(savedAt('b')).toBeUndefined();
      expect(result.current.played.has('b')).toBe(true);
      expect(result.current.positions.has('b')).toBe(false);
      expect(result.current.positions.get('c')).toBe(99);

      await act(() => result.current.setPlayed('b', false));
      expect(playedKeys()).toEqual([]);
      expect(result.current.played.size).toBe(0);
    });

    it('keeps a manual played mark on the loaded episode across pagehide and episode switch', async () => {
      const { result, rerender } = setup();
      await act(() => audio.loadMetadata(3600));
      await act(() => {
        audio.playTo(200);
        audio.pause();
      });
      expect(savedAt('a')).toBe(200);

      await act(() => result.current.setPlayed('a', true));
      expect(playedKeys()).toEqual([episodeKey(FEED, 'a')]);
      expect(savedAt('a')).toBeUndefined();

      // Hiding the page or switching episodes without playing again must not
      // resurrect the cleared position or undo the played mark.
      await act(() => {
        window.dispatchEvent(new Event('pagehide'));
      });
      expect(playedKeys()).toEqual([episodeKey(FEED, 'a')]);
      expect(savedAt('a')).toBeUndefined();

      await act(() => {
        audio.changeSource('https://cdn.example/b.mp3');
      });
      rerender({ playing: episode('b'), feedUrl: FEED });
      expect(playedKeys()).toEqual([episodeKey(FEED, 'a')]);
      expect(savedAt('a')).toBeUndefined();
      expect(result.current.played.has('a')).toBe(true);
      expect(result.current.positions.has('a')).toBe(false);
    });

    it('marks the loaded episode unplayed again if resumed after manually marking it played', async () => {
      const { result } = setup();
      await act(() => audio.loadMetadata(3600));
      await act(() => {
        audio.playTo(200);
        audio.pause();
      });

      await act(() => result.current.setPlayed('a', true));
      expect(playedKeys()).toEqual([episodeKey(FEED, 'a')]);
      expect(savedAt('a')).toBeUndefined();

      await act(async () => {
        await audio.play();
        audio.playTo(260);
        audio.pause();
      });
      expect(playedKeys()).toEqual([]);
      expect(savedAt('a')).toBe(260);
      expect(result.current.played.has('a')).toBe(false);
      expect(result.current.positions.get('a')).toBe(260);
    });

    it('keeps a manual unplayed mark when switching away from an episode paused in its outro', async () => {
      const { result, rerender } = setup();
      await act(() => audio.loadMetadata(3600));
      await act(() => {
        audio.playTo(3590);
      });

      await act(() => result.current.setPlayed('a', false));
      expect(playedKeys()).toEqual([]);

      await act(() => {
        audio.changeSource('https://cdn.example/b.mp3');
      });
      rerender({ playing: episode('b'), feedUrl: FEED });
      expect(playedKeys()).toEqual([]);
      expect(savedAt('a')).toBeUndefined();
      expect(result.current.played.has('a')).toBe(false);
    });

    it('marks nothing without a listed podcast or a guid', async () => {
      const { result, rerender } = setup(null, '');
      await act(() => result.current.setPlayed('b', true));
      rerender({ playing: undefined, feedUrl: FEED });
      await act(() => result.current.setPlayed('', true));

      expect(localStorage.getItem(PLAYED_EPISODES_KEY)).toBeNull();
    });

    it('lists only the open podcast, and nothing without one', async () => {
      localStorage.setItem(
        PLAYED_EPISODES_KEY,
        JSON.stringify([episodeKey(FEED, 'a'), episodeKey('https://other.example/feed', 'z')])
      );
      const { result, rerender } = setup(null);
      expect([...result.current.played]).toEqual(['a']);

      rerender({ playing: undefined, feedUrl: '' });
      expect(result.current.played.size).toBe(0);
    });
  });

  it('does nothing without an episode or an element', async () => {
    expect(() => setup(null)).not.toThrow();
    const noElement = { current: null };
    const playing = episode('a');
    expect(() => renderHook(() => useResumePosition(noElement, playing, FEED))).not.toThrow();
    expect(() => setup({ ...episode(''), guid: '' })).not.toThrow();
    await act(() => audio.loadMetadata(3600));
    await act(() => {
      audio.playTo(500);
      audio.pause();
    });
    expect(stored()).toEqual([]);
  });

  describe('storage that cannot be used', () => {
    const restores: Array<() => void> = [];

    afterEach(async () => {
      restores.splice(0).forEach((restore: () => void) => restore());
    });

    it('keeps playing on a full disk', async () => {
      const original = Object.getOwnPropertyDescriptor(
        localStorage,
        'setItem'
      ) as PropertyDescriptor;
      const setItem = jest.fn(() => {
        throw new DOMException('full', 'QuotaExceededError');
      });
      Object.defineProperty(localStorage, 'setItem', { ...original, value: setItem });
      restores.push(() => Object.defineProperty(localStorage, 'setItem', original));

      setup();
      await act(() => audio.loadMetadata(3600));
      await act(() => audio.play());

      // Neither a save nor a clear throws into the player
      await act(() => {
        audio.playTo(500);
        audio.pause();
      });
      expect(setItem).toHaveBeenCalled();
      expect(audio.currentTime).toBe(500);
    });

    it('keeps playing where the browser refuses storage', async () => {
      const descriptor = Object.getOwnPropertyDescriptor(global, 'localStorage');
      Object.defineProperty(global, 'localStorage', {
        get: () => {
          throw new DOMException('Access is denied for this document.', 'SecurityError');
        },
        configurable: true,
      });
      restores.push(() =>
        Object.defineProperty(global, 'localStorage', descriptor as PropertyDescriptor)
      );

      const { result } = setup();
      await act(() => audio.loadMetadata(3600));
      expect(audio.currentTime).toBe(0);

      // Neither a save nor a clear throws into the player
      await act(() => {
        audio.playTo(500);
        audio.pause();
        audio.end();
        window.dispatchEvent(new Event('pagehide'));
      });
      expect(result.current.positions.size).toBe(0);
    });
  });

  it('stops listening once unmounted, keeping the last position', async () => {
    const { unmount } = setup();
    await act(() => audio.loadMetadata(3600));
    await act(() => audio.playTo(321));

    await act(async () => unmount());
    expect(savedAt('a')).toBe(321);

    audio.playTo(500);
    audio.pause();
    window.dispatchEvent(new Event('pagehide'));
    expect(savedAt('a')).toBe(321);
  });
});
