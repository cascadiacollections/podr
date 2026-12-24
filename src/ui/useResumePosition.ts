import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';

import { currentFeedUrl } from './feedMoves';
import { isFinished, readPlayedEpisodes, setEpisodePlayed } from './playedEpisodes';
import { INowPlaying } from './PlayerBar';
import { seekTo } from './playerControls';
import {
  clearResumePosition,
  episodeKey,
  isResumable,
  readResumePosition,
  readResumePositions,
  saveResumePosition,
} from './resumePositions';

/** How often the position is saved while an episode plays */
export const RESUME_SAVE_INTERVAL_MS = 5000;

/** `HTMLMediaElement.HAVE_METADATA`, which jsdom's element does not define */
const HAVE_METADATA = 1;

const NO_POSITIONS: ReadonlyMap<string, number> = new Map();
const NO_PLAYED: ReadonlySet<string> = new Set();

/** How far the listed podcast's episodes have been heard */
export interface IEpisodeProgress {
  /** Where episodes were left, in seconds by guid */
  readonly positions: ReadonlyMap<string, number>;
  /** The guids of episodes finished or marked as played */
  readonly played: ReadonlySet<string>;
  /**
   * Marks one of the listed episodes as played or unplayed, by guid. Either
   * way its saved position is forgotten: a played episode is done, and an
   * unplayed one starts again from the beginning.
   */
  readonly setPlayed: (guid: string, played: boolean) => void;
}

/**
 * Remembers where each episode was left, and plays it from there next time.
 *
 * Once the episode's metadata has loaded, a saved position is restored unless
 * it is in the last half minute or past the end. The position is then saved
 * every few seconds while it plays, and at once on pause, when the page is
 * hidden or closed, and when another episode replaces it. Finishing the
 * episode, or leaving it in its last half minute, marks it as played and
 * forgets the position; getting past the first seconds of a played episode
 * again makes it unplayed. Storage that is full, refused or missing only means
 * none of this is kept; playback carries on.
 * @param listedFeedUrl - The podcast whose episodes are listed, if any
 * @returns Where that podcast's episodes were left and which were played. Both
 *   are read again when the podcast changes and when a save changes what the
 *   list shows (pause, finishing, switching episodes, marking one), not on
 *   every periodic save.
 */
export const useResumePosition = (
  audioRef: { readonly current: HTMLMediaElement | null },
  nowPlaying: INowPlaying | undefined,
  listedFeedUrl = ''
): IEpisodeProgress => {
  // Counts the saves the list should see
  const [revision, setRevision] = useState(0);
  const [positions, setPositions] = useState<ReadonlyMap<string, number>>(NO_POSITIONS);
  const [played, setPlayedGuids] = useState<ReadonlySet<string>>(NO_PLAYED);
  // Syncs manual setPlayed() calls with the active episode's closure so stale
  // pause/pagehide/cleanup saves cannot undo them or resurrect cleared progress
  const activeEpisodeRef = useRef<{
    readonly keyNow: () => string;
    readonly onManualSetPlayed: (isPlayed: boolean) => void;
  } | null>(null);

  // Read in an effect, whose dependencies are kept as written: the React
  // Compiler would drop `revision` from a useMemo whose body does not use it
  useEffect(() => {
    setPositions(listedFeedUrl ? readResumePositions(listedFeedUrl) : NO_POSITIONS);
    setPlayedGuids(listedFeedUrl ? readPlayedEpisodes(listedFeedUrl) : NO_PLAYED);
  }, [listedFeedUrl, revision]);

  const setPlayed = useCallback(
    (guid: string, isPlayed: boolean): void => {
      const key = listedFeedUrl ? episodeKey(listedFeedUrl, guid) : '';

      if (!key) {
        return;
      }

      setEpisodePlayed(key, isPlayed);
      clearResumePosition(key);

      if (activeEpisodeRef.current?.keyNow() === key) {
        activeEpisodeRef.current.onManualSetPlayed(isPlayed);
      }

      setRevision((value: number) => value + 1);
    },
    [listedFeedUrl]
  );

  useLayoutEffect(() => {
    const audio = audioRef.current;

    if (!audio || !nowPlaying || !episodeKey(nowPlaying.feedUrl, nowPlaying.guid)) {
      return undefined;
    }

    // Read at each save: the feed can move to a new address while it plays,
    // and its saved state moves with it (feedMoves.ts)
    const { feedUrl, guid } = nowPlaying;
    const keyNow = (): string => episodeKey(currentFeedUrl(feedUrl), guid);

    // Events from the next episode's source, which the click that chose it sets
    // before this effect is cleaned up, are not this episode's
    const src = audio.getAttribute('src');
    const isThisEpisode = (): boolean => audio.getAttribute('src') === src;

    // Nothing is saved until the saved position has been read and restored,
    // or the first moments of loading would overwrite it
    let restored = false;
    // This same source loading again (Try again after a failure). The element
    // reports 0 until the new load's metadata arrives; that 0 is not where the
    // listener got to, and saving it would forget the place.
    let reloading = false;
    let lastTime = 0;
    let lastDuration = Number.NaN;
    let savedAt = 0;
    // What this effect last stored about the episode being played, so the
    // periodic saves do not read the played list every few seconds
    let markedPlayed: boolean | undefined;
    // Set when the listener explicitly toggles played/unplayed on this loaded
    // episode; prevents stale pause/pagehide/unmount saves until playback or
    // seeking moves on again
    let manuallyOverridden = false;
    let manualPosition = 0;

    const onManualSetPlayed = (isPlayed: boolean): void => {
      markedPlayed = isPlayed;
      lastTime = 0;
      manuallyOverridden = true;
      manualPosition = audio.currentTime;
    };

    activeEpisodeRef.current = { keyNow, onManualSetPlayed };

    const markPlayed = (isPlayed: boolean): void => {
      if (markedPlayed !== isPlayed) {
        markedPlayed = isPlayed;
        setEpisodePlayed(keyNow(), isPlayed);
      }
    };

    const track = (): boolean => {
      if (!restored || reloading || !isThisEpisode()) {
        return false;
      }

      lastTime = audio.currentTime;
      lastDuration = audio.duration;
      return true;
    };

    const save = (): void => {
      saveResumePosition(keyNow(), lastTime, lastDuration);

      if (isFinished(lastTime, lastDuration)) {
        markPlayed(true);
      } else if (isResumable(lastTime, lastDuration)) {
        // Heard again past the first seconds: no longer done with
        markPlayed(false);
      }

      savedAt = Date.now();
    };

    const restore = (): void => {
      if (restored || !isThisEpisode()) {
        return;
      }

      const position = readResumePosition(keyNow(), audio.duration);

      if (position !== undefined) {
        seekTo(audio, position);
      }

      restored = true;
      track();
      savedAt = Date.now();
    };

    const onEmptied = (): void => {
      if (restored && isThisEpisode()) {
        reloading = true;
      }
    };

    const onLoadedMetadata = (): void => {
      reloading = false;
      restore();
    };

    const onPlay = (): void => {
      if (restored && isThisEpisode()) {
        manuallyOverridden = false;
      }
    };

    const onTimeUpdate = (): void => {
      if (manuallyOverridden && !audio.paused && audio.currentTime !== manualPosition) {
        manuallyOverridden = false;
      }

      if (!manuallyOverridden && track() && Date.now() - savedAt >= RESUME_SAVE_INTERVAL_MS) {
        save();
      }
    };

    const onPause = (): void => {
      if (!manuallyOverridden && track()) {
        save();
        setRevision((value: number) => value + 1);
      }
    };

    const onSeeked = (): void => {
      if (restored && !reloading && isThisEpisode()) {
        manuallyOverridden = false;
      }

      if (!manuallyOverridden && track()) {
        save();
        setRevision((value: number) => value + 1);
      }
    };

    const onEnded = (): void => {
      // A queued event from a previous source does not mean this one ended.
      if (restored && isThisEpisode() && audio.ended) {
        manuallyOverridden = false;
        lastTime = 0;
        clearResumePosition(keyNow());
        markPlayed(true);
        setRevision((value: number) => value + 1);
      }
    };

    const onPageHide = (): void => {
      if (!manuallyOverridden && track()) {
        save();
      }
    };

    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'hidden') {
        onPageHide();
      }
    };

    audio.addEventListener('emptied', onEmptied);
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('seeked', onSeeked);
    audio.addEventListener('ended', onEnded);
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibilityChange);

    // A source that loaded before this effect ran (a cached file) has already
    // fired loadedmetadata
    if (audio.readyState >= HAVE_METADATA) {
      restore();
    }

    return () => {
      if (activeEpisodeRef.current?.onManualSetPlayed === onManualSetPlayed) {
        activeEpisodeRef.current = null;
      }

      audio.removeEventListener('emptied', onEmptied);
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('seeked', onSeeked);
      audio.removeEventListener('ended', onEnded);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibilityChange);

      // Another episode, or none: keep where this one got to. The element may
      // already hold the next source, so this is the last position it reported.
      if (restored && !manuallyOverridden) {
        save();
        setRevision((value: number) => value + 1);
      }
    };
  }, [audioRef, nowPlaying]);

  return { positions, played, setPlayed };
};
