import { useEffect, useState } from 'preact/hooks';

import { INowPlaying } from './PlayerBar';
import { seekTo } from './playerControls';
import {
  clearResumePosition,
  episodeKey,
  readResumePosition,
  readResumePositions,
  saveResumePosition,
} from './resumePositions';

/** How often the position is saved while an episode plays */
export const RESUME_SAVE_INTERVAL_MS = 5000;

/** `HTMLMediaElement.HAVE_METADATA`, which jsdom's element does not define */
const HAVE_METADATA = 1;

const NO_POSITIONS: ReadonlyMap<string, number> = new Map();

/**
 * Remembers where each episode was left, and plays it from there next time.
 *
 * Once the episode's metadata has loaded, a saved position is restored unless
 * it is in the last half minute or past the end. The position is then saved
 * every few seconds while it plays, and at once on pause, when the page is
 * hidden or closed, and when another episode replaces it. Finishing the
 * episode forgets it. Storage that is full, refused or missing only means the
 * position is not kept; playback carries on.
 * @param listedFeedUrl - The podcast whose episodes are listed, if any
 * @returns Where that podcast's episodes were left, in seconds by guid. It is
 *   read again when the podcast changes and when a save changes what the list
 *   shows (pause, finishing, switching episodes), not on every periodic save.
 */
export const useResumePosition = (
  audioRef: { readonly current: HTMLAudioElement | null },
  nowPlaying: INowPlaying | undefined,
  listedFeedUrl = ''
): ReadonlyMap<string, number> => {
  // Counts the saves the list should see
  const [revision, setRevision] = useState(0);
  const [positions, setPositions] = useState<ReadonlyMap<string, number>>(NO_POSITIONS);

  // Read in an effect, whose dependencies are kept as written: the React
  // Compiler would drop `revision` from a useMemo whose body does not use it
  useEffect(() => {
    setPositions(listedFeedUrl ? readResumePositions(listedFeedUrl) : NO_POSITIONS);
  }, [listedFeedUrl, revision]);

  useEffect(() => {
    const audio = audioRef.current;
    const key = nowPlaying ? episodeKey(nowPlaying.feedUrl, nowPlaying.guid) : '';

    if (!audio || !key) {
      return undefined;
    }

    // Events from the next episode's source, which the click that chose it sets
    // before this effect is cleaned up, are not this episode's
    const src = audio.getAttribute('src');
    const isThisEpisode = (): boolean => audio.getAttribute('src') === src;

    // Nothing is saved until the saved position has been read and restored,
    // or the first moments of loading would overwrite it
    let restored = false;
    let lastTime = 0;
    let lastDuration = Number.NaN;
    let savedAt = 0;

    const track = (): boolean => {
      if (!restored || !isThisEpisode()) {
        return false;
      }

      lastTime = audio.currentTime;
      lastDuration = audio.duration;
      return true;
    };

    const save = (): void => {
      saveResumePosition(key, lastTime, lastDuration);
      savedAt = Date.now();
    };

    const restore = (): void => {
      if (restored || !isThisEpisode()) {
        return;
      }

      restored = true;
      const position = readResumePosition(key, audio.duration);

      if (position !== undefined) {
        seekTo(audio, position);
      }

      track();
      savedAt = Date.now();
    };

    const onTimeUpdate = (): void => {
      if (track() && Date.now() - savedAt >= RESUME_SAVE_INTERVAL_MS) {
        save();
      }
    };

    const onPause = (): void => {
      if (track()) {
        save();
        setRevision((value: number) => value + 1);
      }
    };

    const onEnded = (): void => {
      if (restored && isThisEpisode()) {
        lastTime = 0;
        clearResumePosition(key);
        setRevision((value: number) => value + 1);
      }
    };

    const onPageHide = (): void => {
      if (track()) {
        save();
      }
    };

    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'hidden') {
        onPageHide();
      }
    };

    audio.addEventListener('loadedmetadata', restore);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibilityChange);

    // A source that loaded before this effect ran (a cached file) has already
    // fired loadedmetadata
    if (audio.readyState >= HAVE_METADATA) {
      restore();
    }

    return () => {
      audio.removeEventListener('loadedmetadata', restore);
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibilityChange);

      // Another episode, or none: keep where this one got to. The element may
      // already hold the next source, so this is the last position it reported.
      if (restored) {
        save();
        setRevision((value: number) => value + 1);
      }
    };
  }, [audioRef, nowPlaying]);

  return positions;
};
