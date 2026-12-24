import { useCallback, useLayoutEffect, useRef, useState } from 'preact/hooks';

import {
  advanceSleepCountdown,
  announceChoice,
  fadeLevel,
  ISleepCountdown,
  readSleepClock,
  SLEEP_FADE_MS,
  SLEEP_TIMER_ENDED,
  SleepTimerChoice,
  startSleepCountdown,
  toMinutesLeft,
} from './sleepTimer';

export interface ISleepTimer {
  /** What the listener picked; back to 'off' once the timer has paused playback */
  readonly choice: SleepTimerChoice;
  /** Whole minutes left on a timed choice, rounded up; 0 otherwise */
  readonly minutesLeft: number;
  /** What the player's status region says after the timer is set, cleared or ends */
  readonly announcement: string;
  readonly choose: (choice: SleepTimerChoice) => void;
  /**
   * Whether an `ended` event is one the timer stops playback at: true while
   * "End of episode" is chosen, and for the event that ended the timer, which
   * by then is back to 'off'. Anything else that acts on an episode ending
   * (the up-next queue) asks first, whichever of them hears the event first.
   */
  readonly holdsEpisodeEnd: (event: Event) => boolean;
}

/** How often a running timer checks the clocks when nothing else asks it to */
const CHECK_INTERVAL_MS = 1_000;

const MINUTE_MS = 60_000;

const setVolume = (audio: HTMLMediaElement, volume: number): void => {
  try {
    audio.volume = Math.min(1, Math.max(0, volume));
  } catch {
    // A volume the browser refuses is not worth an error; the pause still comes
  }
};

/**
 * Pauses playback after a chosen number of minutes, or when the episode ends.
 *
 * The countdown is checked against two clocks (see ISleepCountdown) every
 * second, on every `timeupdate`, when playback starts and when the page is
 * shown again, so a throttled timer, a locked phone or a clock change cannot
 * make it late or let it run long. Over its last 10 seconds the player's own
 * volume fades out (never the device's), and is put back once it has paused,
 * ready for the next play. Browsers with a fixed element volume (iOS) just pause.
 *
 * Pausing goes through the audio element, so the Media Session's playback
 * state, the saved resume position and the play button all follow it.
 *
 * Not kept across reloads, like most podcast apps: a reload stops playback,
 * which only starts again from a tap, and a timer that came back would count
 * down over silence or cut short a session the listener chose to start again.
 *
 * "End of episode" pauses at the end of whatever episode is playing then,
 * and the up-next queue, which asks `holdsEpisodeEnd`, does not start the
 * next one.
 */
export const useSleepTimer = (audioRef: {
  readonly current: HTMLMediaElement | null;
}): ISleepTimer => {
  const [choice, setChoice] = useState<SleepTimerChoice>('off');
  const [minutesLeft, setMinutesLeft] = useState(0);
  const [announcement, setAnnouncement] = useState('');
  // Read by event handlers when they run, not when they were made
  const choiceRef = useRef<SleepTimerChoice>('off');
  const countdownRef = useRef<ISleepCountdown | null>(null);
  // The volume the fade started from, while one is under way
  const fadeFromRef = useRef<{ media: HTMLMediaElement; volume: number } | null>(null);
  // The `ended` event that ended an "End of episode" timer
  const heldEndRef = useRef<Event | null>(null);

  const restoreVolume = useCallback(() => {
    const from = fadeFromRef.current;
    fadeFromRef.current = null;

    if (from) {
      setVolume(from.media, from.volume);
    }
  }, []);

  const finish = useCallback(() => {
    const audio = audioRef.current;

    countdownRef.current = null;
    choiceRef.current = 'off';
    setChoice('off');
    setMinutesLeft(0);

    if (audio && !audio.paused) {
      audio.pause();
    }

    // After the pause, so the restored volume is not heard
    restoreVolume();
    setAnnouncement(SLEEP_TIMER_ENDED);
  }, [audioRef, restoreVolume]);

  const check = useCallback(() => {
    const countdown = countdownRef.current;

    if (!countdown) {
      return;
    }

    const remaining = advanceSleepCountdown(countdown, readSleepClock());

    if (remaining <= 0) {
      finish();
      return;
    }

    setMinutesLeft(toMinutesLeft(remaining));

    const audio = audioRef.current;

    if (!audio) {
      return;
    }

    if (remaining < SLEEP_FADE_MS && !audio.paused) {
      if (fadeFromRef.current?.media !== audio) {
        restoreVolume();
        fadeFromRef.current = { media: audio, volume: audio.volume };
      }

      setVolume(audio, fadeFromRef.current.volume * fadeLevel(remaining));
    }
  }, [audioRef, finish, restoreVolume]);

  const choose = useCallback(
    (next: SleepTimerChoice) => {
      const previous = choiceRef.current;

      restoreVolume();
      choiceRef.current = next;
      setChoice(next);

      if (typeof next === 'number') {
        countdownRef.current = startSleepCountdown(next * MINUTE_MS, readSleepClock());
        setMinutesLeft(next);
      } else {
        countdownRef.current = null;
        setMinutesLeft(0);
      }

      setAnnouncement(announceChoice(next, previous));
    },
    [restoreVolume]
  );

  const timed = typeof choice === 'number';
  const untilEpisodeEnds = choice === 'episode';

  useLayoutEffect(() => {
    const audio = audioRef.current;

    if (!timed) {
      return undefined;
    }

    // Never relied on alone: a hidden page's timers run late or not at all
    const interval = setInterval(check, CHECK_INTERVAL_MS);
    // Several times a second while playing, even in a background tab
    audio?.addEventListener('timeupdate', check);
    // Playing again after the time is up (from the lock screen, say) pauses at once
    audio?.addEventListener('play', check);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('pageshow', check);

    return () => {
      clearInterval(interval);
      audio?.removeEventListener('timeupdate', check);
      audio?.removeEventListener('play', check);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('pageshow', check);
      restoreVolume();
    };
  }, [audioRef, check, restoreVolume, timed]);

  useLayoutEffect(() => {
    const audio = audioRef.current;

    if (!untilEpisodeEnds || !audio) {
      return undefined;
    }

    const onEnded = (event: Event): void => {
      // An event from the previous source must not stop the new episode.
      if (!audio.ended) {
        return;
      }

      heldEndRef.current = event;
      finish();
    };

    audio.addEventListener('ended', onEnded);

    return () => audio.removeEventListener('ended', onEnded);
  }, [audioRef, finish, untilEpisodeEnds]);

  const holdsEpisodeEnd = useCallback(
    (event: Event): boolean => choiceRef.current === 'episode' || heldEndRef.current === event,
    []
  );

  return { choice, minutesLeft, announcement, choose, holdsEpisodeEnd };
};
