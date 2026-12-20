/**
 * The up-next queue with the hooks it plays alongside, called in the app's
 * order: an episode that ends hands over to the first queued one (from where
 * it was left), unless the sleep timer is waiting for that end, and the lock
 * screen's "next" button skips to it.
 */
import { signal } from '@preact/signals';
import { act, cleanup, renderHook } from '@testing-library/preact';

import { moveFeedState, resetFeedMovesForTests } from '../feedMoves';
import { PLAYED_EPISODES_KEY } from '../playedEpisodes';
import { INowPlaying } from '../PlayerBar';
import { episodeKey, RESUME_POSITIONS_KEY } from '../resumePositions';
import { IQueuedEpisode, MAX_UP_NEXT_ENTRIES, UP_NEXT_KEY } from '../upNext';
import { loadEpisode } from '../useEpisodePlayer';
import { useMediaSession } from '../useMediaSession';
import { useResumePosition } from '../useResumePosition';
import { useSleepTimer } from '../useSleepTimer';
import { QUEUE_FULL_MESSAGE, useUpNext } from '../useUpNext';
import { createFakeAudio, IFakeAudio } from './fakeAudio';

jest.mock('../../utils/analytics', () => ({ trackEvent: jest.fn() }));

const FEED = 'https://feeds.example/show';

const entry = (guid: string): IQueuedEpisode => ({
  key: episodeKey(FEED, guid),
  feedUrl: FEED,
  guid,
  title: `Episode ${guid}`,
  podcastName: 'The Show',
  artworkUrl: '',
  audioUrl: `https://cdn.example/${guid}.mp3`,
});

const storedQueue = (): string[] =>
  (JSON.parse(localStorage.getItem(UP_NEXT_KEY) ?? '[]') as IQueuedEpisode[]).map(
    (item: IQueuedEpisode) => item.guid
  );

const playedKeys = (): string[] =>
  JSON.parse(localStorage.getItem(PLAYED_EPISODES_KEY) ?? '[]') as string[];

interface IFakeSession {
  readonly handlers: Map<MediaSessionAction, MediaSessionActionHandler | null>;
}

const installSession = (): IFakeSession => {
  const handlers = new Map<MediaSessionAction, MediaSessionActionHandler | null>();
  Object.defineProperty(navigator, 'mediaSession', {
    configurable: true,
    value: {
      metadata: null,
      playbackState: 'none',
      setActionHandler: (action: MediaSessionAction, handler: MediaSessionActionHandler | null) =>
        handlers.set(action, handler),
      setPositionState: jest.fn(),
    },
  });
  return { handlers };
};

describe('useUpNext', () => {
  let audio: IFakeAudio;
  let nowPlaying: ReturnType<typeof signal<INowPlaying | undefined>>;

  beforeEach(() => {
    jest.useFakeTimers({ now: Date.parse('2026-12-15T23:00:00Z') });
    audio = createFakeAudio();
    // Setting src loads a new source, as a browser's element does
    Object.defineProperty(audio, 'src', {
      configurable: true,
      get: () => audio.getAttribute('src') ?? '',
      set: (value: string) => {
        audio.changeSource(value);
      },
    });
    nowPlaying = signal<INowPlaying | undefined>(undefined);
  });

  afterEach(async () => {
    await act(() => cleanup());
    jest.useRealTimers();
    localStorage.clear();
    resetFeedMovesForTests();
    delete (navigator as { mediaSession?: unknown }).mediaSession;
  });

  /** The player's hooks, in AppShell's order */
  const setup = () => {
    const audioRef = { current: audio as HTMLAudioElement };
    return renderHook(() => {
      const sleep = useSleepTimer(audioRef);
      const playing = nowPlaying.value;
      const progress = useResumePosition(audioRef, playing, FEED);
      const upNext = useUpNext(audioRef, nowPlaying, sleep.holdsEpisodeEnd);
      useMediaSession(audioRef, playing, upNext.queue.length > 0 ? upNext.skipToNext : undefined);
      return { sleep, progress, upNext };
    });
  };

  /** Plays an episode as a tap on its row does, and lets its metadata arrive */
  const startEpisode = async (guid: string, duration = 600): Promise<void> => {
    await act(() => loadEpisode(audio, nowPlaying, entry(guid)));
    await act(() => audio.loadMetadata(duration));
  };

  const endEpisode = async (): Promise<void> => {
    await act(() => audio.end());
  };

  it('starts empty, then keeps what is queued across a reload', async () => {
    const first = setup();
    expect(first.result.current.upNext.queue).toEqual([]);

    await act(() => first.result.current.upNext.enqueue(entry('a'), 'last'));
    await act(() => first.result.current.upNext.enqueue(entry('b'), 'next'));
    expect(storedQueue()).toEqual(['b', 'a']);
    await act(() => cleanup());

    const second = setup();
    expect(second.result.current.upNext.queue.map((item: IQueuedEpisode) => item.guid)).toEqual([
      'b',
      'a',
    ]);
  });

  it('announces what it does', async () => {
    const { result } = setup();

    await act(() => result.current.upNext.enqueue(entry('a'), 'last'));
    expect(result.current.upNext.announcement).toBe('Added Episode a to the queue');

    await act(() => result.current.upNext.enqueue(entry('b'), 'next'));
    expect(result.current.upNext.announcement).toBe('Playing next: Episode b');

    await act(() => result.current.upNext.move(entry('a').key, -1));
    expect(result.current.upNext.announcement).toBe('Moved Episode a up, 1 of 2');

    await act(() => result.current.upNext.remove(entry('b').key));
    expect(result.current.upNext.announcement).toBe('Removed Episode b from the queue');

    await act(() => result.current.upNext.clear());
    expect(result.current.upNext.announcement).toBe('Cleared the queue');
    expect(localStorage.getItem(UP_NEXT_KEY)).toBeNull();
  });

  it('says when the queue is full instead of dropping anything', async () => {
    const { result } = setup();

    for (let i = 0; i < MAX_UP_NEXT_ENTRIES; i++) {
      await act(() => result.current.upNext.enqueue(entry(String(i)), 'last'));
    }

    await act(() => result.current.upNext.enqueue(entry('one more'), 'next'));
    expect(result.current.upNext.queue).toHaveLength(MAX_UP_NEXT_ENTRIES);
    expect(result.current.upNext.queue[0].guid).toBe('0');
    expect(result.current.upNext.announcement).toBe(QUEUE_FULL_MESSAGE);
  });

  it('does not queue the episode that is playing, and drops one once it starts', async () => {
    const { result } = setup();
    await startEpisode('a');

    await act(() => result.current.upNext.enqueue(entry('a'), 'last'));
    expect(result.current.upNext.queue).toEqual([]);

    await act(() => result.current.upNext.enqueue(entry('b'), 'last'));
    await act(() => result.current.upNext.enqueue(entry('c'), 'last'));
    // Played from its row rather than the queue
    await startEpisode('c');
    expect(result.current.upNext.queue.map((item: IQueuedEpisode) => item.guid)).toEqual(['b']);
    expect(storedQueue()).toEqual(['b']);
  });

  it('plays the next queued episode when one ends, and marks the ended one played', async () => {
    const { result } = setup();
    await startEpisode('a');
    await act(() => result.current.upNext.enqueue(entry('b'), 'last'));
    await act(() => result.current.upNext.enqueue(entry('c'), 'last'));
    const play = jest.spyOn(audio, 'play');
    play.mockClear();

    await endEpisode();

    expect(nowPlaying.value?.guid).toBe('b');
    expect(audio.getAttribute('src')).toBe('https://cdn.example/b.mp3');
    expect(play).toHaveBeenCalledTimes(1);
    expect(result.current.upNext.queue.map((item: IQueuedEpisode) => item.guid)).toEqual(['c']);
    expect(playedKeys()).toEqual([episodeKey(FEED, 'a')]);
    expect(result.current.progress.played.has('a')).toBe(true);
  });

  it('ignores an ended event after the audio source has changed', async () => {
    const { result } = setup();
    await startEpisode('a');
    await act(() => result.current.upNext.enqueue(entry('b'), 'last'));
    await act(() => result.current.upNext.enqueue(entry('c'), 'last'));

    await endEpisode();
    await act(() => {
      audio.dispatchEvent(new Event('ended'));
    });

    expect(nowPlaying.value?.guid).toBe('b');
    expect(storedQueue()).toEqual(['c']);
    expect(playedKeys()).toEqual([episodeKey(FEED, 'a')]);
  });

  it('resumes the next episode from where it was left', async () => {
    localStorage.setItem(RESUME_POSITIONS_KEY, JSON.stringify([[episodeKey(FEED, 'b'), 125]]));
    const { result } = setup();
    await startEpisode('a');
    await act(() => result.current.upNext.enqueue(entry('b'), 'last'));

    await endEpisode();
    await act(() => audio.loadMetadata(1800));

    expect(nowPlaying.value?.guid).toBe('b');
    expect(audio.currentTime).toBe(125);
  });

  it('stops at the end with nothing queued', async () => {
    setup();
    await startEpisode('a');
    const play = jest.spyOn(audio, 'play');
    play.mockClear();

    await endEpisode();

    expect(nowPlaying.value?.guid).toBe('a');
    expect(play).not.toHaveBeenCalled();
    expect(playedKeys()).toEqual([episodeKey(FEED, 'a')]);
  });

  describe('with the sleep timer on "End of episode"', () => {
    it('pauses at the end and does not advance, then advances at the next end', async () => {
      const { result } = setup();
      await startEpisode('a');
      await act(() => result.current.upNext.enqueue(entry('b'), 'last'));
      // Chosen after the episode started: the timer hears `ended` after the queue
      await act(() => result.current.sleep.choose('episode'));
      const play = jest.spyOn(audio, 'play');
      play.mockClear();

      await endEpisode();

      expect(nowPlaying.value?.guid).toBe('a');
      expect(play).not.toHaveBeenCalled();
      expect(audio.paused).toBe(true);
      expect(result.current.sleep.choice).toBe('off');
      expect(result.current.upNext.queue.map((item: IQueuedEpisode) => item.guid)).toEqual(['b']);
      // Finishing still counts
      expect(playedKeys()).toEqual([episodeKey(FEED, 'a')]);

      // The timer is spent: played again to its end, the episode hands over
      await act(() => audio.play());
      await endEpisode();
      expect(nowPlaying.value?.guid).toBe('b');
    });

    it('holds the end whichever of them hears the event first', async () => {
      const { result } = setup();
      // Chosen before the episode started: the queue subscribes after the timer
      await act(() => result.current.sleep.choose('episode'));
      await startEpisode('a');
      await act(() => result.current.upNext.enqueue(entry('b'), 'last'));

      await endEpisode();

      expect(nowPlaying.value?.guid).toBe('a');
      expect(result.current.sleep.choice).toBe('off');
      expect(result.current.upNext.queue).toHaveLength(1);
    });

    it('a timed sleep does not stop the queue at an episode end', async () => {
      const { result } = setup();
      await startEpisode('a');
      await act(() => result.current.upNext.enqueue(entry('b'), 'last'));
      await act(() => result.current.sleep.choose(30));

      await endEpisode();

      expect(nowPlaying.value?.guid).toBe('b');
      expect(result.current.sleep.choice).toBe(30);
    });
  });

  describe('Media Session', () => {
    it('offers "next" only while something is queued, and keeps the seek buttons', async () => {
      const session = installSession();
      const { result } = setup();
      await startEpisode('a');

      expect(session.handlers.get('nexttrack') ?? null).toBeNull();
      expect(session.handlers.get('seekforward')).toEqual(expect.any(Function));

      await act(() => result.current.upNext.enqueue(entry('b'), 'last'));
      expect(session.handlers.get('nexttrack')).toEqual(expect.any(Function));

      await act(() =>
        session.handlers.get('nexttrack')?.({ action: 'nexttrack' } as MediaSessionActionDetails)
      );

      expect(nowPlaying.value?.guid).toBe('b');
      expect(result.current.upNext.queue).toEqual([]);
      expect(session.handlers.get('nexttrack')).toBeNull();
      expect(session.handlers.get('seekforward')).toEqual(expect.any(Function));
      expect(session.handlers.get('seekbackward')).toEqual(expect.any(Function));
      expect(session.handlers.get('seekto')).toEqual(expect.any(Function));
    });

    it('skipping keeps where the skipped episode got to, and does not mark it played', async () => {
      installSession();
      const { result } = setup();
      await startEpisode('a');
      await act(() => result.current.upNext.enqueue(entry('b'), 'last'));
      await act(() => audio.playTo(200));

      await act(() => result.current.upNext.skipToNext());

      expect(nowPlaying.value?.guid).toBe('b');
      expect(playedKeys()).toEqual([]);
      expect(JSON.parse(localStorage.getItem(RESUME_POSITIONS_KEY) ?? '[]')).toEqual([
        [episodeKey(FEED, 'a'), 200],
      ]);
    });
  });

  describe('when the feed permanently moves', () => {
    const MOVED = 'https://moved.example/show';

    it('takes the queued episodes along, and never writes the old keys back', async () => {
      const { result } = setup();
      await act(() => result.current.upNext.enqueue(entry('a'), 'last'));
      await act(() => result.current.upNext.enqueue(entry('b'), 'last'));

      await act(() => moveFeedState(FEED, MOVED));

      expect(result.current.upNext.queue.map((item: IQueuedEpisode) => item.key)).toEqual([
        episodeKey(MOVED, 'a'),
        episodeKey(MOVED, 'b'),
      ]);

      // A later change writes the moved queue, not the one from before the move
      await act(() => result.current.upNext.remove(episodeKey(MOVED, 'b')));
      expect(
        (JSON.parse(localStorage.getItem(UP_NEXT_KEY) ?? '[]') as IQueuedEpisode[]).map(
          (item: IQueuedEpisode) => item.key
        )
      ).toEqual([episodeKey(MOVED, 'a')]);
    });

    it('saves the episode playing under the new address, without seeking it', async () => {
      setup();
      await startEpisode('a', 1800);
      await act(() => audio.playTo(200));

      await act(() => moveFeedState(FEED, MOVED));
      await act(() => audio.playTo(400));
      expect(audio.currentTime).toBe(400);
      await act(() => audio.pause());

      expect(JSON.parse(localStorage.getItem(RESUME_POSITIONS_KEY) ?? '[]')).toEqual([
        [episodeKey(MOVED, 'a'), 400],
      ]);
    });

    it('marks an episode that ends after the move as played under the new address', async () => {
      const { result } = setup();
      await startEpisode('a');
      await act(() => result.current.upNext.enqueue(entry('b'), 'last'));

      await act(() => moveFeedState(FEED, MOVED));
      await endEpisode();

      expect(playedKeys()).toEqual([episodeKey(MOVED, 'a')]);
      expect(nowPlaying.value?.guid).toBe('b');
      expect(result.current.upNext.queue).toEqual([]);
    });
  });
});
