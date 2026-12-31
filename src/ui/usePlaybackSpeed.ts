import { useCallback, useLayoutEffect, useRef, useState } from 'preact/hooks';

import { currentFeedUrl } from './feedMoves';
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
import { readPodcastSpeed, savePodcastSpeed } from './podcastSpeeds';

export interface IPlaybackSpeed {
  /** The speed the loaded episode plays at: its podcast's own, else the shared one */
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

/** "Playback speed 2 times for My Show, the fastest"; without a podcast, as it always was */
const describeSpeed = (speed: number, podcastName: string = ''): string => {
  const limit =
    speed >= PLAYBACK_SPEEDS[PLAYBACK_SPEEDS.length - 1]
      ? ', the fastest'
      : speed <= PLAYBACK_SPEEDS[0]
        ? ', the slowest'
        : '';

  const owner = podcastName ? ` for ${podcastName}` : '';

  return `Playback speed ${formatSpeed(speed)} times${owner}${limit}`;
};

/**
 * The playback speed, kept for each podcast. Choosing a speed (the button, the
 * keys, or the browser's own audio menu) saves it for the podcast whose episode
 * is loaded, and as the shared speed that a podcast without its own plays at.
 * Loading another podcast's episode switches to that podcast's speed, and says
 * so when it differs. The speed is applied to the audio element when the app
 * starts and again as each episode loads, so the button always shows the speed
 * that is playing.
 * @param feedUrl - The loaded episode's podcast; empty when nothing is loaded
 * @param podcastName - Its name, for what the status region says
 */
export const usePlaybackSpeed = (
  audioRef: {
    readonly current: HTMLMediaElement | null;
  },
  feedUrl: string = '',
  podcastName: string = ''
): IPlaybackSpeed => {
  const [speed, setSpeed] = useState<number>(
    () => readPodcastSpeed(currentFeedUrl(feedUrl)) ?? readStoredSpeed()
  );
  const [announcement, setAnnouncement] = useState('');
  // The handlers below read the speed and podcast when they run, not when they were made
  const speedRef = useRef(speed);
  const podcastRef = useRef({ feedUrl, podcastName });
  podcastRef.current = { feedUrl, podcastName };

  const choose = useCallback(
    (next: number) => {
      speedRef.current = next;
      setSpeed(next);
      writeStoredSpeed(next);

      // A feed that moved while its episode plays keeps its speed under the new address
      const playingFeed = podcastRef.current.feedUrl;
      if (playingFeed) {
        savePodcastSpeed(currentFeedUrl(playingFeed), next);
      }

      const audio = audioRef.current;
      if (audio) {
        applySpeed(audio, next);
      }
    },
    [audioRef]
  );

  const describeChoice = useCallback((next: number): string => {
    return describeSpeed(next, podcastRef.current.feedUrl ? podcastRef.current.podcastName : '');
  }, []);

  // Another podcast's episode: its own speed, else the shared one
  useLayoutEffect(() => {
    if (!feedUrl) {
      return;
    }

    const own = readPodcastSpeed(currentFeedUrl(feedUrl));
    const next = own ?? readStoredSpeed();

    if (next === speedRef.current) {
      return;
    }

    speedRef.current = next;
    setSpeed(next);

    const audio = audioRef.current;
    if (audio) {
      applySpeed(audio, next);
    }

    // Changed without a press: a listener who cannot see the button hears why
    if (own !== undefined && podcastRef.current.podcastName) {
      setAnnouncement(`${describeSpeed(next)}, as set for ${podcastRef.current.podcastName}`);
    }
  }, [audioRef, feedUrl]);

  const cycle = useCallback(() => {
    const next = cycleSpeed(speedRef.current);
    choose(next);
    setAnnouncement(describeChoice(next));
  }, [choose, describeChoice]);

  const step = useCallback(
    (direction: 1 | -1) => {
      const current = speedRef.current;
      const next = stepSpeed(current, direction);
      // At a limit, announce it without changing the shared speed or saving a preference.
      if (next !== current) {
        choose(next);
      }
      setAnnouncement(describeChoice(next));
    },
    [choose, describeChoice]
  );

  useLayoutEffect(() => {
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
