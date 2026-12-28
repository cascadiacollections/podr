/**
 * Transport actions shared by the lock-screen controls and the keyboard
 * shortcuts, so both skip by the same amounts and treat an empty player alike.
 */

/** Seconds a "skip back" moves: enough to replay a missed sentence */
export const SKIP_BACK_SECONDS = 15;

/** Seconds a "skip forward" moves: the length of a typical ad read */
export const SKIP_FORWARD_SECONDS = 30;

/** Whether an episode is loaded. Before the first one, there is nothing to control. */
export const hasEpisode = (audio: HTMLMediaElement): boolean => Boolean(audio.getAttribute('src'));

export const play = (audio: HTMLMediaElement): void => {
  // A refused play() (autoplay policy, a source that failed) is the
  // browser's call to make, not an unhandled rejection
  void audio.play?.()?.catch(() => undefined);
};

export const togglePlayback = (audio: HTMLMediaElement): void => {
  if (!hasEpisode(audio)) {
    return;
  }

  if (audio.paused) {
    play(audio);
  } else {
    audio.pause();
  }
};

/**
 * Clamps a seek target within the loaded episode. Returns undefined when
 * nothing is loaded or the target is non-finite. A duration that is not finite
 * (NaN before metadata loads, Infinity for a stream) bounds nothing.
 */
export const clampSeekTime = (audio: HTMLMediaElement, seconds: number): number | undefined => {
  if (!hasEpisode(audio) || !Number.isFinite(seconds)) {
    return undefined;
  }

  const duration = audio.duration;
  const end = Number.isFinite(duration) ? duration : Number.POSITIVE_INFINITY;

  return Math.min(Math.max(0, seconds), end);
};

/**
 * Moves playback to a time, kept within the episode. A duration that is not
 * finite (NaN before the metadata loads, Infinity for a stream) bounds nothing.
 */
export const seekTo = (audio: HTMLMediaElement, seconds: number): void => {
  const clamped = clampSeekTime(audio, seconds);

  if (clamped !== undefined) {
    audio.currentTime = clamped;
  }
};

/** Skips forward (positive) or back (negative) from the current position */
export const seekBy = (audio: HTMLMediaElement, seconds: number): void => {
  seekTo(audio, audio.currentTime + seconds);
};
