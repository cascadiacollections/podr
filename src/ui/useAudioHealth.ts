import { useCallback, useLayoutEffect, useRef, useState } from 'preact/hooks';

import { INowPlaying } from './PlayerBar';

/**
 * How long the player may try to start, or to resume after running out of
 * data, before the listener is told. Long enough for a slow link to fill a
 * buffer; short enough that nobody stares at a spinner wondering.
 */
export const AUDIO_STALL_TIMEOUT_MS = 30_000;

/* Short: on a phone they share the first line of the bar with three buttons */
export const STALL_MESSAGE = 'Not loading. Check your connection.';
export const NETWORK_MESSAGE = 'Stopped loading. Check your connection.';
export const UNPLAYABLE_MESSAGE = "This audio can't be played.";

/** HTMLMediaElement.HAVE_METADATA: the length, and so a place to seek to, is known */
const HAVE_METADATA = 1;
/** HTMLMediaElement.HAVE_FUTURE_DATA: enough to play on from here */
const HAVE_FUTURE_DATA = 3;
/** MediaError codes. MEDIA_ERR_ABORTED is the listener or the page stopping the load. */
const MEDIA_ERR_ABORTED = 1;
const MEDIA_ERR_NETWORK = 2;

/** A retry's place to carry on from, until its source's metadata arrives */
interface IPendingResume {
  readonly media: HTMLMediaElement;
  readonly src: string | null;
  readonly at: number;
  readonly onMetadata: () => void;
}

export interface IAudioHealth {
  /** What went wrong with the loaded episode, for the player bar; empty when nothing did */
  readonly problem: string;
  /** Loads the same episode again and plays it from where it stopped */
  readonly retry: () => void;
}

/**
 * Watches the persistent audio element for an episode that will not play: an
 * error, or a source that neither starts (or resumes) nor fails within
 * AUDIO_STALL_TIMEOUT_MS. The messages never include the episode's address,
 * which can carry a private feed's key.
 *
 * Nothing is retried on its own. A failed player stays stopped until the
 * listener chooses to try again, so audio never starts by surprise.
 */
export const useAudioHealth = (
  audioRef: { readonly current: HTMLMediaElement | null },
  nowPlaying: INowPlaying | undefined
): IAudioHealth => {
  const [problem, setProblem] = useState('');
  // Where a retry should carry on from. It outlives the reload, because a reload
  // that fails again leaves the element at 0 with nothing loaded, and the next
  // try has to know where the listener really was.
  const pendingResumeRef = useRef<IPendingResume | undefined>(undefined);

  useLayoutEffect(() => {
    const audio = audioRef.current;
    setProblem('');

    if (!audio) {
      return undefined;
    }

    let timer: number | undefined;

    const disarm = (): void => {
      if (timer !== undefined) {
        window.clearTimeout(timer);
        timer = undefined;
      }
    };

    const onStallTimeout = (): void => {
      timer = undefined;

      if (!audio.paused && !audio.ended && audio.readyState < HAVE_FUTURE_DATA && !audio.error) {
        setProblem(STALL_MESSAGE);
      }
    };

    // Playback was asked for, or ran out of data: it has this long to (re)start
    const arm = (): void => {
      if (timer === undefined && !audio.paused) {
        timer = window.setTimeout(onStallTimeout, AUDIO_STALL_TIMEOUT_MS);
      }
    };

    const onPlay = (): void => {
      setProblem('');
      arm();
    };

    const onPlaying = (): void => {
      disarm();
      setProblem('');
    };

    const onEmptied = (): void => {
      // Another source: what went wrong was the last one's. A play() already
      // asked for keeps its timer.
      setProblem('');
    };

    const onError = (): void => {
      disarm();
      const code = audio.error?.code;

      if (code === undefined || code === MEDIA_ERR_ABORTED) {
        return;
      }

      const unplayable =
        audio.tagName === 'VIDEO' ? "This video can't be played." : UNPLAYABLE_MESSAGE;
      setProblem(code === MEDIA_ERR_NETWORK ? NETWORK_MESSAGE : unplayable);
    };

    audio.addEventListener('play', onPlay);
    audio.addEventListener('waiting', arm);
    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('pause', disarm);
    audio.addEventListener('ended', disarm);
    audio.addEventListener('emptied', onEmptied);
    audio.addEventListener('error', onError);

    // Choosing an episode can call play() before this effect subscribes,
    // so sync the element's current error or in-flight playback state.
    if (audio.error) {
      onError();
    } else if (!audio.paused && !audio.ended && audio.readyState < HAVE_FUTURE_DATA) {
      arm();
    }

    return () => {
      disarm();
      // Two episodes can share the same element and enclosure URL. Clear the
      // retry when the episode changes, not just when the transport changes.
      const pending = pendingResumeRef.current;

      if (pending?.media === audio) {
        audio.removeEventListener('loadedmetadata', pending.onMetadata);
        pendingResumeRef.current = undefined;
      }

      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('waiting', arm);
      audio.removeEventListener('playing', onPlaying);
      audio.removeEventListener('pause', disarm);
      audio.removeEventListener('ended', disarm);
      audio.removeEventListener('emptied', onEmptied);
      audio.removeEventListener('error', onError);
    };
  }, [audioRef, nowPlaying]);

  const retry = useCallback(() => {
    const audio = audioRef.current;

    if (!audio) {
      return;
    }

    const src = audio.getAttribute('src');
    const previous = pendingResumeRef.current;

    if (previous) {
      previous.media.removeEventListener('loadedmetadata', previous.onMetadata);
      pendingResumeRef.current = undefined;
    }

    // A reload that never got its metadata has nothing to say about the position
    const loaded = audio.readyState >= HAVE_METADATA && audio.currentTime > 0;
    const resumeAt =
      loaded || previous?.media !== audio || previous.src !== src ? audio.currentTime : previous.at;
    setProblem('');

    // load() goes back to the start; the listener expects to carry on
    if (resumeAt > 0) {
      const onMetadata = (): void => {
        audio.removeEventListener('loadedmetadata', onMetadata);
        pendingResumeRef.current = undefined;

        // Only for this episode: another one chosen meanwhile starts where it should
        if (audio.getAttribute('src') === src) {
          audio.currentTime = resumeAt;
        }
      };

      pendingResumeRef.current = { media: audio, src, at: resumeAt, onMetadata };
      audio.addEventListener('loadedmetadata', onMetadata);
    }

    audio.load();
    void audio.play?.()?.catch(() => undefined);
  }, [audioRef]);

  return { problem, retry };
};
