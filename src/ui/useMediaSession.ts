import { useEffect, useLayoutEffect } from 'preact/hooks';

import { toSecureWebUrl } from '../utils/helpers';
import { INowPlaying } from './PlayerBar';
import {
  clampSeekTime,
  hasEpisode,
  play,
  SKIP_BACK_SECONDS,
  SKIP_FORWARD_SECONDS,
  seekBy,
  seekTo,
} from './playerControls';

/**
 * The page's Media Session, or undefined where the browser has none (older
 * Safari and Firefox, jsdom). Every use is optional: without it the
 * notification and lock screen show the page title and a play/pause button.
 */
const getMediaSession = (): MediaSession | undefined => {
  try {
    return typeof navigator !== 'undefined' && 'mediaSession' in navigator
      ? (navigator.mediaSession ?? undefined)
      : undefined;
  } catch {
    return undefined;
  }
};

/**
 * Artwork for the lock screen and notification, largest last as the spec
 * lists it. Only web URLs are offered, upgraded to HTTPS like the player's
 * own image.
 */
export const toMediaArtwork = (nowPlaying: INowPlaying): MediaImage[] => {
  const small = toSecureWebUrl(nowPlaying.artworkUrl);
  const large = toSecureWebUrl(nowPlaying.largeArtworkUrl);

  if (small && large && small !== large) {
    return [
      { src: small, sizes: '100x100' },
      { src: large, sizes: '600x600' },
    ];
  }

  const only = large || small;
  return only ? [{ src: only }] : [];
};

const setActionHandler = (
  session: MediaSession,
  action: MediaSessionAction,
  handler: MediaSessionActionHandler | null
): void => {
  try {
    session.setActionHandler(action, handler);
  } catch {
    // A browser that does not know an action throws rather than ignoring it
  }
};

/**
 * Tells the operating system what is playing, so the lock screen, the
 * notification shade, headset buttons and a watch can show and control the
 * episode: title, podcast and artwork, play and pause, skips, and a scrubber
 * that follows the audio element's position.
 * @param onNextTrack - Plays the next queued episode. Given only while the
 *   up-next queue holds one, so the "next" button shows only then; the seek
 *   buttons stay either way.
 */
export const useMediaSession = (
  audioRef: { readonly current: HTMLMediaElement | null },
  nowPlaying: INowPlaying | undefined,
  onNextTrack?: () => void
): void => {
  useEffect(() => {
    const session = getMediaSession();

    if (!session || !onNextTrack) {
      return undefined;
    }

    setActionHandler(session, 'nexttrack', () => onNextTrack());

    return () => setActionHandler(session, 'nexttrack', null);
  }, [onNextTrack]);

  useEffect(() => {
    const session = getMediaSession();

    if (!session) {
      return;
    }

    try {
      session.metadata =
        nowPlaying && typeof MediaMetadata === 'function'
          ? new MediaMetadata({
              title: nowPlaying.title,
              artist: nowPlaying.podcastName,
              album: nowPlaying.podcastName,
              artwork: toMediaArtwork(nowPlaying),
            })
          : null;
    } catch {
      // Metadata is a nicety; a browser that rejects it still plays
    }
  }, [nowPlaying]);

  useLayoutEffect(() => {
    const session = getMediaSession();
    const audio = audioRef.current;

    if (!session || !audio) {
      return undefined;
    }

    const updatePosition = (): void => {
      if (typeof session.setPositionState !== 'function') {
        return;
      }

      const { duration, currentTime, playbackRate } = audio;

      try {
        if (hasEpisode(audio) && Number.isFinite(duration) && duration > 0) {
          session.setPositionState({
            duration,
            // setPositionState rejects a rate of 0, which a paused element never needs
            playbackRate: playbackRate || 1,
            position: Math.min(Math.max(0, currentTime), duration),
          });
        } else {
          // No known length (before the metadata loads, or a live stream): no scrubber
          session.setPositionState();
        }
      } catch {
        // A position the browser disagrees with is not worth an error
      }
    };

    const updatePlaybackState = (): void => {
      session.playbackState = !hasEpisode(audio) ? 'none' : audio.paused ? 'paused' : 'playing';
      updatePosition();
    };

    const handlers: ReadonlyArray<[MediaSessionAction, MediaSessionActionHandler]> = [
      ['play', () => play(audio)],
      ['pause', () => audio.pause()],
      ['seekbackward', details => seekBy(audio, -(details.seekOffset ?? SKIP_BACK_SECONDS))],
      ['seekforward', details => seekBy(audio, details.seekOffset ?? SKIP_FORWARD_SECONDS)],
      [
        'seekto',
        details => {
          const time = details.seekTime;

          if (time === undefined) {
            return;
          }

          // fastSeek trades accuracy for speed while a scrubber is being dragged
          if (details.fastSeek && typeof audio.fastSeek === 'function' && hasEpisode(audio)) {
            const clamped = clampSeekTime(audio, time);

            if (clamped !== undefined) {
              audio.fastSeek(clamped);
            }
          } else {
            seekTo(audio, time);
          }
        },
      ],
    ];

    updatePlaybackState();

    for (const [action, handler] of handlers) {
      setActionHandler(session, action, handler);
    }

    const stateEvents = ['play', 'pause', 'emptied'] as const;
    // The system scrubber can drift while playback buffers without pausing.
    const positionEvents = ['durationchange', 'ratechange', 'seeked', 'playing'] as const;

    for (const type of stateEvents) {
      audio.addEventListener(type, updatePlaybackState);
    }

    for (const type of positionEvents) {
      audio.addEventListener(type, updatePosition);
    }

    return () => {
      for (const [action] of handlers) {
        setActionHandler(session, action, null);
      }

      for (const type of stateEvents) {
        audio.removeEventListener(type, updatePlaybackState);
      }

      for (const type of positionEvents) {
        audio.removeEventListener(type, updatePosition);
      }
    };
  }, [audioRef]);
};
