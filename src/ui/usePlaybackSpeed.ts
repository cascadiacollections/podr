import { useCallback, useEffect, useRef, useState } from 'preact/hooks';

import {
  applySpeed,
  cycleSpeed,
  formatSpeed,
  normalizeSpeed,
  PLAYBACK_SPEEDS,
  readStoredSpeed,
  stepSpeed,
  writeStoredSpeed,
} from './playbackSpeed';

export interface IPlaybackSpeed {
  /** The speed every episode plays at */
  readonly speed: number;
  /** What the player's status region says after the listener changes speed; empty before */
  readonly announcement: string;
  /** The speed button: the next speed up, then back to the slowest */
  readonly cycle: () => void;
  /** The `<` and `>` keys: one speed down or up, stopping at either end */
  readonly step: (direction: 1 | -1) => void;
}

/** `HTMLMediaElement.HAVE_METADATA`, which jsdom's element does not define */
const HAVE_METADATA = 1;

const describeSpeed = (speed: number): string => {
  const limit =
    speed >= PLAYBACK_SPEEDS[PLAYBACK_SPEEDS.length - 1]
      ? ', the fastest'
      : speed <= PLAYBACK_SPEEDS[0]
        ? ', the slowest'
        : '';

  return `Playback speed ${formatSpeed(speed)} times${limit}`;
};

/**
 * One playback speed for every episode and podcast, kept in storage. It is
 * applied to the audio element when the app starts and again as each episode
 * loads, and a speed chosen from the browser's own audio menu is adopted, so
 * the button always shows the speed that is playing.
 */
export const usePlaybackSpeed = (audioRef: {
  readonly current: HTMLAudioElement | null;
}): IPlaybackSpeed => {
  const [speed, setSpeed] = useState<number>(readStoredSpeed);
  const [announcement, setAnnouncement] = useState('');
  // The handlers below read the speed when they run, not when they were made
  const speedRef = useRef(speed);

  const choose = useCallback(
    (next: number) => {
      speedRef.current = next;
      setSpeed(next);
      writeStoredSpeed(next);

      const audio = audioRef.current;
      if (audio) {
        applySpeed(audio, next);
      }
    },
    [audioRef]
  );

  const cycle = useCallback(() => {
    const next = cycleSpeed(speedRef.current);
    choose(next);
    setAnnouncement(describeSpeed(next));
  }, [choose]);

  const step = useCallback(
    (direction: 1 | -1) => {
      const next = stepSpeed(speedRef.current, direction);
      choose(next);
      setAnnouncement(describeSpeed(next));
    },
    [choose]
  );

  useEffect(() => {
    const audio = audioRef.current;

    if (!audio) {
      return undefined;
    }

    applySpeed(audio, speedRef.current);

    // A browser that resets the rate on a new source still plays at the chosen one
    const onLoadedMetadata = (): void => applySpeed(audio, speedRef.current);

    const onRateChange = (): void => {
      const rate = audio.playbackRate;

      // While a source loads, a change is the browser's reset, not the
      // listener's choice. After that it came from the native controls' menu.
      if (
        audio.readyState >= HAVE_METADATA &&
        rate !== speedRef.current &&
        normalizeSpeed(rate) === rate
      ) {
        choose(rate);
      }
    };

    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('ratechange', onRateChange);

    return () => {
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('ratechange', onRateChange);
    };
  }, [audioRef, choose]);

  return { speed, announcement, cycle, step };
};
