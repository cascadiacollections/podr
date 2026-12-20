import { Signal } from '@preact/signals';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';

import { currentFeedUrl, subscribeFeedMoves } from './feedMoves';
import { setEpisodePlayed } from './playedEpisodes';
import { INowPlaying } from './PlayerBar';
import { episodeTitle } from './Result';
import { clearResumePosition, episodeKey } from './resumePositions';
import {
  addToQueue,
  IQueuedEpisode,
  MAX_UP_NEXT_ENTRIES,
  moveFeedInQueue,
  moveInQueue,
  QueuePlacement,
  readUpNext,
  removeFromQueue,
  writeUpNext,
} from './upNext';
import { loadEpisode } from './useEpisodePlayer';

export interface IUpNext {
  /** The queued episodes, in the order they will play */
  readonly queue: ReadonlyArray<IQueuedEpisode>;
  /** What the queue's status region says after the last change */
  readonly announcement: string;
  /** Queues an episode to play next, or after everything queued */
  readonly enqueue: (episode: IQueuedEpisode, placement: QueuePlacement) => void;
  readonly remove: (key: string) => void;
  /** Moves an episode one place earlier (-1) or later (1) */
  readonly move: (key: string, offset: -1 | 1) => void;
  readonly clear: () => void;
  /** Plays a queued episode now, taking it out of the queue */
  readonly playNow: (key: string) => void;
  /** Plays the first queued episode now; nothing when the queue is empty */
  readonly skipToNext: () => void;
}

/** Said when an episode does not fit */
export const QUEUE_FULL_MESSAGE = `The queue is full at ${MAX_UP_NEXT_ENTRIES} episodes. Remove one to add another.`;

const NOT_HELD = (): boolean => false;

// Under its feed's current address, should the feed have moved while it played
const keyOf = (playing: INowPlaying | undefined): string =>
  playing ? episodeKey(currentFeedUrl(playing.feedUrl), playing.guid) : '';

const findIn = (queue: ReadonlyArray<IQueuedEpisode>, key: string): IQueuedEpisode | undefined =>
  queue.find((entry: IQueuedEpisode) => entry.key === key);

/**
 * The up-next queue: episodes lined up to play after the current one, kept
 * across visits (see upNext.ts).
 *
 * When an episode plays to its end, the first queued one starts, from where
 * it was left if it was started before (useResumePosition restores it), and
 * leaves the queue. The one that ended is marked as played, as it always is.
 * The sleep timer's "End of episode" comes first: it pauses, and the queue
 * waits. An episode that starts playing any other way also leaves the queue.
 * @param holdsEpisodeEnd - The sleep timer's say over an `ended` event
 */
export const useUpNext = (
  audioRef: { readonly current: HTMLAudioElement | null },
  nowPlaying: Signal<INowPlaying | undefined>,
  holdsEpisodeEnd: (event: Event) => boolean = NOT_HELD,
  videoRef?: { readonly current: HTMLVideoElement | null }
): IUpNext => {
  // Handlers read the queue and the signal when they run, not when made
  'use no memo';

  const [queue, setQueue] = useState<ReadonlyArray<IQueuedEpisode>>(readUpNext);
  const [announcement, setAnnouncement] = useState('');
  const queueRef = useRef(queue);

  const commit = useCallback((next: ReadonlyArray<IQueuedEpisode>): boolean => {
    if (next === queueRef.current) {
      return false;
    }

    queueRef.current = next;
    setQueue(next);
    writeUpNext(next);
    return true;
  }, []);

  const enqueue = useCallback(
    (episode: IQueuedEpisode, placement: QueuePlacement) => {
      // The player already holds it, and a key needs a podcast to belong to
      if (!episode.key || !episode.feedUrl || episode.key === keyOf(nowPlaying.value)) {
        return;
      }

      const title = episodeTitle(episode.title);
      const before = queueRef.current;
      const next = addToQueue(before, episode, placement);
      const wasQueued = before.some((entry: IQueuedEpisode) => entry.key === episode.key);

      if (next === before && !wasQueued) {
        setAnnouncement(QUEUE_FULL_MESSAGE);
        return;
      }

      commit(next);

      if (placement === 'next') {
        setAnnouncement(`Playing next: ${title}`);
      } else {
        setAnnouncement(
          wasQueued ? `${title} is already in the queue` : `Added ${title} to the queue`
        );
      }
    },
    [commit, nowPlaying]
  );

  const remove = useCallback(
    (key: string) => {
      const entry = findIn(queueRef.current, key);

      if (entry && commit(removeFromQueue(queueRef.current, key))) {
        setAnnouncement(`Removed ${episodeTitle(entry.title)} from the queue`);
      }
    },
    [commit]
  );

  const move = useCallback(
    (key: string, offset: -1 | 1) => {
      const entry = findIn(queueRef.current, key);
      const next = moveInQueue(queueRef.current, key, offset);

      if (entry && commit(next)) {
        const place = next.indexOf(entry) + 1;
        setAnnouncement(
          `Moved ${episodeTitle(entry.title)} ${offset < 0 ? 'up' : 'down'}, ${place} of ${next.length}`
        );
      }
    },
    [commit]
  );

  const clear = useCallback(() => {
    if (commit([])) {
      setAnnouncement('Cleared the queue');
    }
  }, [commit]);

  const playNow = useCallback(
    (key: string) => {
      const entry = findIn(queueRef.current, key);

      if (!entry) {
        return;
      }

      commit(removeFromQueue(queueRef.current, key));
      loadEpisode(audioRef.current, nowPlaying, entry, videoRef?.current);
    },
    [audioRef, commit, nowPlaying, videoRef]
  );

  const skipToNext = useCallback(() => {
    const first = queueRef.current[0];

    if (first) {
      playNow(first.key);
    }
  }, [playNow]);

  // A feed that moved to a new address takes its queued episodes along.
  // Storage has already been moved (feedMoves.ts), so this only follows it.
  useEffect(
    () =>
      subscribeFeedMoves((from: string, to: string) => {
        const next = moveFeedInQueue(queueRef.current, from, to);

        if (next !== queueRef.current) {
          queueRef.current = next;
          setQueue(next);
        }
      }),
    []
  );

  const playing = nowPlaying.value;

  // However it started (a row, the queue, a link), the episode playing is no
  // longer up next
  useEffect(() => {
    const key = keyOf(playing);

    if (key) {
      commit(removeFromQueue(queueRef.current, key));
    }
  }, [commit, playing]);

  // Subscribed again for every episode, after useResumePosition (called
  // before this hook) has subscribed for it, so its own `ended` handler
  // normally runs first. The finished episode is marked here too, since
  // loading the next source makes that handler ignore the event if it comes
  // second.
  useLayoutEffect(() => {
    const media = playing?.isVideo ? videoRef?.current : audioRef.current;

    if (!media || !keyOf(playing)) {
      return undefined;
    }

    const onEnded = (event: Event): void => {
      // A queued event can arrive after a source change. Only advance if
      // the current source actually ended and this listener owns it.
      if (
        !media.ended ||
        nowPlaying.value !== playing ||
        holdsEpisodeEnd(event) ||
        queueRef.current.length === 0
      ) {
        return;
      }

      const endedKey = keyOf(playing);

      setEpisodePlayed(endedKey, true);
      clearResumePosition(endedKey);
      skipToNext();
    };

    media.addEventListener('ended', onEnded);

    return () => media.removeEventListener('ended', onEnded);
  }, [audioRef, holdsEpisodeEnd, nowPlaying, playing, skipToNext, videoRef]);

  return { queue, announcement, enqueue, remove, move, clear, playNow, skipToNext };
};
