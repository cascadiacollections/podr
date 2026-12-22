import {
  advanceSleepCountdown,
  announceChoice,
  describeChoice,
  fadeLevel,
  SLEEP_FADE_MS,
  SLEEP_TIMER_CHOICES,
  startSleepCountdown,
  toMinutesLeft,
} from '../sleepTimer';

const MINUTE = 60_000;

describe('sleep timer countdown', () => {
  it('counts the monotonic clock while both clocks agree', () => {
    const countdown = startSleepCountdown(15 * MINUTE, { wall: 1_000_000, mono: 500 });

    expect(advanceSleepCountdown(countdown, { wall: 1_060_000, mono: 60_500 })).toBe(14 * MINUTE);
    expect(advanceSleepCountdown(countdown, { wall: 1_060_250, mono: 60_750 })).toBe(
      14 * MINUTE - 250
    );
  });

  it('counts time the device slept, which only the wall clock saw', () => {
    const countdown = startSleepCountdown(30 * MINUTE, { wall: 0, mono: 0 });

    // 20 minutes asleep: performance.now() barely moved
    expect(advanceSleepCountdown(countdown, { wall: 20 * MINUTE, mono: 10 })).toBe(10 * MINUTE);
    expect(advanceSleepCountdown(countdown, { wall: 31 * MINUTE, mono: 20 })).toBe(0);
  });

  it('does not run long when the clock is set back', () => {
    const countdown = startSleepCountdown(15 * MINUTE, { wall: 10 * MINUTE, mono: 0 });

    // The clock goes back an hour while a minute passes
    expect(advanceSleepCountdown(countdown, { wall: -50 * MINUTE, mono: MINUTE })).toBe(
      14 * MINUTE
    );
    // and from there both run on together
    expect(advanceSleepCountdown(countdown, { wall: -36 * MINUTE, mono: 15 * MINUTE })).toBe(0);
  });

  it('counts a sleep after the clock was set back', () => {
    const countdown = startSleepCountdown(30 * MINUTE, { wall: 0, mono: 0 });

    advanceSleepCountdown(countdown, { wall: -60 * MINUTE, mono: MINUTE });
    // 20 minutes asleep on the new, earlier clock
    expect(advanceSleepCountdown(countdown, { wall: -40 * MINUTE, mono: MINUTE + 5 })).toBe(
      9 * MINUTE
    );
  });

  it('ignores a little drift between the clocks', () => {
    const countdown = startSleepCountdown(MINUTE, { wall: 0, mono: 0 });

    expect(advanceSleepCountdown(countdown, { wall: 30_400, mono: 30_000 })).toBe(30_000);
  });

  it('never counts backwards', () => {
    const countdown = startSleepCountdown(MINUTE, { wall: 0, mono: 1_000 });

    expect(advanceSleepCountdown(countdown, { wall: 0, mono: 500 })).toBe(MINUTE);
  });
});

describe('sleep timer labels', () => {
  it('rounds minutes up', () => {
    expect(toMinutesLeft(15 * MINUTE)).toBe(15);
    expect(toMinutesLeft(15 * MINUTE - 1)).toBe(15);
    expect(toMinutesLeft(14 * MINUTE)).toBe(14);
    expect(toMinutesLeft(1)).toBe(1);
    expect(toMinutesLeft(0)).toBe(0);
  });

  it('lists off, the four times and the end of the episode', () => {
    expect(SLEEP_TIMER_CHOICES.map(describeChoice)).toEqual([
      'Off',
      '15 minutes',
      '30 minutes',
      '45 minutes',
      '60 minutes',
      'End of episode',
    ]);
  });

  it('says what changed, and that a repeat started over', () => {
    expect(announceChoice(30, 'off')).toBe('Sleep timer set for 30 minutes');
    expect(announceChoice(30, 15)).toBe('Sleep timer set for 30 minutes');
    expect(announceChoice(30, 30)).toBe('Sleep timer restarted for 30 minutes');
    expect(announceChoice('episode', 30)).toBe('Sleep timer set for the end of this episode');
    expect(announceChoice('episode', 'episode')).toBe(
      'Sleep timer still set for the end of this episode'
    );
    expect(announceChoice('off', 30)).toBe('Sleep timer off');
  });
});

describe('fadeLevel', () => {
  it('stays at full volume until the last seconds, then falls to silence', () => {
    expect(fadeLevel(MINUTE)).toBe(1);
    expect(fadeLevel(SLEEP_FADE_MS)).toBe(1);
    expect(fadeLevel(SLEEP_FADE_MS / 2)).toBeCloseTo(0.25);
    expect(fadeLevel(0)).toBe(0);
    expect(fadeLevel(-5)).toBe(0);
  });
});
