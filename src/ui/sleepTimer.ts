/**
 * The sleep timer's choices and its countdown, kept apart from the hook so the
 * clock arithmetic can be tested on its own.
 */

/** Off, a number of minutes, or the end of the episode that is playing */
export type SleepTimerChoice = 'off' | number | 'episode';

/** The choices the player offers, in the order it lists them */
export const SLEEP_TIMER_CHOICES: ReadonlyArray<SleepTimerChoice> = [
  'off',
  15,
  30,
  45,
  60,
  'episode',
];

/** The last seconds of a timed sleep, over which the player's volume fades out */
export const SLEEP_FADE_MS = 10_000;

/**
 * How far the wall clock has to run ahead of the monotonic clock between two
 * readings before the difference counts as time the device spent asleep.
 * Ordinary drift between the two is a few milliseconds a minute.
 */
export const SLEEP_GAP_MS = 1_000;

const MINUTE_MS = 60_000;

/** A reading of both clocks at one moment */
export interface ISleepClockReading {
  /** `Date.now()`: keeps counting while the device sleeps, but can be set back */
  readonly wall: number;
  /** `performance.now()`: never goes back, but on most systems stops while the device sleeps */
  readonly mono: number;
}

export const readSleepClock = (): ISleepClockReading => {
  const wall = Date.now();
  const mono =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : wall;

  return { wall, mono };
};

/**
 * A countdown that survives what a single `setTimeout` does not: timers that a
 * background tab or a locked phone throttles or freezes, a device that sleeps
 * (`performance.now()` stops, `Date.now()` keeps going) and a clock that is set
 * back (`Date.now()` jumps back, `performance.now()` does not).
 *
 * It adds up elapsed time between readings rather than comparing against a
 * deadline on one clock: each step counts the monotonic clock's time, unless the
 * wall clock moved more than a second further, which is time the monotonic clock
 * missed while the device slept. A wall clock set back counts as no time at all,
 * so a timer never runs longer than chosen.
 */
export interface ISleepCountdown {
  readonly durationMs: number;
  elapsedMs: number;
  last: ISleepClockReading;
}

export const startSleepCountdown = (
  durationMs: number,
  now: ISleepClockReading
): ISleepCountdown => ({ durationMs, elapsedMs: 0, last: now });

/** Counts the time since the last reading and returns the milliseconds left, 0 once it is up */
export const advanceSleepCountdown = (
  countdown: ISleepCountdown,
  now: ISleepClockReading
): number => {
  const monoStep = Math.max(0, now.mono - countdown.last.mono);
  const wallStep = now.wall - countdown.last.wall;
  const step = wallStep - monoStep > SLEEP_GAP_MS ? wallStep : monoStep;

  countdown.elapsedMs += step;
  countdown.last = now;

  return Math.max(0, countdown.durationMs - countdown.elapsedMs);
};

/**
 * Whole minutes left, rounded up: "15 min" right after choosing 15, and "1 min"
 * for the last minute, never "0 min" while the timer is still running.
 */
export const toMinutesLeft = (remainingMs: number): number =>
  remainingMs > 0 ? Math.ceil(remainingMs / MINUTE_MS) : 0;

/**
 * The share of the starting volume to play at with this long left: full until
 * the last seconds, then down to silence. Squared, because hearing is closer to
 * logarithmic than linear and a straight line sounds like it drops at the end.
 */
export const fadeLevel = (remainingMs: number): number => {
  if (remainingMs >= SLEEP_FADE_MS) {
    return 1;
  }

  const share = Math.max(0, remainingMs) / SLEEP_FADE_MS;
  return share * share;
};

/** How a choice is listed in the menu */
export const describeChoice = (choice: SleepTimerChoice): string =>
  choice === 'off' ? 'Off' : choice === 'episode' ? 'End of episode' : `${choice} minutes`;

/** What the status region says when the listener picks a choice */
export const announceChoice = (choice: SleepTimerChoice, previous: SleepTimerChoice): string => {
  if (choice === 'off') {
    return 'Sleep timer off';
  }

  if (choice === 'episode') {
    // The same text twice in a row would not be read out again
    return choice === previous
      ? 'Sleep timer still set for the end of this episode'
      : 'Sleep timer set for the end of this episode';
  }

  // Picking the running time again starts it over
  return choice === previous
    ? `Sleep timer restarted for ${choice} minutes`
    : `Sleep timer set for ${choice} minutes`;
};

export const SLEEP_TIMER_ENDED = 'Sleep timer ended';
