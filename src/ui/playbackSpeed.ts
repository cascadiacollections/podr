import { readStoredJson, writeStoredJson } from '../utils/storage';

/**
 * Playback speeds the player offers, slowest first. Below 0.8× speech drags,
 * and above 2× most voices stop being comfortable to follow.
 */
export const PLAYBACK_SPEEDS: ReadonlyArray<number> = [0.8, 1, 1.2, 1.5, 1.75, 2];

export const DEFAULT_PLAYBACK_SPEED = 1;

/** Where the chosen speed is kept, one for every podcast */
export const PLAYBACK_SPEED_KEY = 'podr_playback_speed';

/**
 * The widest speeds kept from storage or the browser's own controls (Chrome's
 * audio menu offers 0.25× to 2×). Anything else, such as a corrupt value or
 * one an older build wrote, plays at normal speed.
 */
const MIN_SPEED = 0.25;
const MAX_SPEED = 4;

/** A speed worth applying, or the default for anything else */
export const normalizeSpeed = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value >= MIN_SPEED && value <= MAX_SPEED
    ? value
    : DEFAULT_PLAYBACK_SPEED;

/**
 * The next speed up (1) or down (-1) the list, stopping at either end. A speed
 * that is not on the list (one set from the browser's own menu) moves to the
 * nearest listed speed in that direction.
 */
export const stepSpeed = (current: number, direction: 1 | -1): number => {
  if (direction > 0) {
    return PLAYBACK_SPEEDS.find((speed: number) => speed > current) ?? current;
  }

  return [...PLAYBACK_SPEEDS].reverse().find((speed: number) => speed < current) ?? current;
};

/** The speed a press of the speed button moves to: the next one up, then back to the slowest */
export const cycleSpeed = (current: number): number =>
  PLAYBACK_SPEEDS.find((speed: number) => speed > current) ?? PLAYBACK_SPEEDS[0];

/** "1.5" for 1.5×, "1" for 1×: at most two decimals, without trailing zeros */
export const formatSpeed = (speed: number): string => String(Math.round(speed * 100) / 100);

export const readStoredSpeed = (): number =>
  normalizeSpeed(readStoredJson<unknown>(PLAYBACK_SPEED_KEY, DEFAULT_PLAYBACK_SPEED));

export const writeStoredSpeed = (speed: number): void => {
  writeStoredJson(PLAYBACK_SPEED_KEY, speed);
};

/**
 * Plays the element at a speed, this episode and every one loaded after it:
 * loading a new source resets `playbackRate` to `defaultPlaybackRate`.
 * `preservesPitch` keeps its default, so voices do not change pitch.
 */
export const applySpeed = (audio: HTMLMediaElement, speed: number): void => {
  try {
    if (audio.defaultPlaybackRate !== speed) {
      audio.defaultPlaybackRate = speed;
    }

    if (audio.playbackRate !== speed) {
      audio.playbackRate = speed;
    }
  } catch {
    // A browser that cannot play at this speed throws NotSupportedError; it keeps its own
  }
};
