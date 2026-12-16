import {
  applySpeed,
  cycleSpeed,
  DEFAULT_PLAYBACK_SPEED,
  formatSpeed,
  normalizeSpeed,
  PLAYBACK_SPEED_KEY,
  PLAYBACK_SPEEDS,
  readStoredSpeed,
  stepSpeed,
  writeStoredSpeed,
} from '../playbackSpeed';

describe('playbackSpeed', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('offers 0.8× to 2×, slowest first, with normal speed among them', () => {
    expect(PLAYBACK_SPEEDS).toEqual([0.8, 1, 1.2, 1.5, 1.75, 2]);
    expect(PLAYBACK_SPEEDS).toContain(DEFAULT_PLAYBACK_SPEED);
  });

  it('cycles up the list and back to the slowest', () => {
    const seen = [DEFAULT_PLAYBACK_SPEED];
    for (let i = 0; i < PLAYBACK_SPEEDS.length; i++) {
      seen.push(cycleSpeed(seen[seen.length - 1]));
    }
    expect(seen).toEqual([1, 1.2, 1.5, 1.75, 2, 0.8, 1]);
  });

  it('steps one speed at a time and stops at either end', () => {
    expect(stepSpeed(1, 1)).toBe(1.2);
    expect(stepSpeed(1, -1)).toBe(0.8);
    expect(stepSpeed(2, 1)).toBe(2);
    expect(stepSpeed(0.8, -1)).toBe(0.8);
  });

  it('moves a speed from the browser menu to the nearest listed one', () => {
    expect(stepSpeed(1.25, 1)).toBe(1.5);
    expect(stepSpeed(1.25, -1)).toBe(1.2);
    expect(stepSpeed(0.5, -1)).toBe(0.5);
    expect(stepSpeed(0.5, 1)).toBe(0.8);
    expect(cycleSpeed(1.25)).toBe(1.5);
    expect(cycleSpeed(3)).toBe(0.8);
  });

  it('formats a speed without trailing zeros', () => {
    expect(PLAYBACK_SPEEDS.map(formatSpeed)).toEqual(['0.8', '1', '1.2', '1.5', '1.75', '2']);
    expect(formatSpeed(1.3333)).toBe('1.33');
  });

  it.each([
    [1.5, 1.5],
    [0.25, 0.25],
    [4, 4],
    [0, DEFAULT_PLAYBACK_SPEED],
    [-1, DEFAULT_PLAYBACK_SPEED],
    [16, DEFAULT_PLAYBACK_SPEED],
    [Number.NaN, DEFAULT_PLAYBACK_SPEED],
    [Number.POSITIVE_INFINITY, DEFAULT_PLAYBACK_SPEED],
    ['1.5', DEFAULT_PLAYBACK_SPEED],
    [null, DEFAULT_PLAYBACK_SPEED],
    [{}, DEFAULT_PLAYBACK_SPEED],
  ])('keeps %p as %p', (value, expected) => {
    expect(normalizeSpeed(value)).toBe(expected);
  });

  it('keeps one speed in storage, and reads anything else there as normal speed', () => {
    expect(readStoredSpeed()).toBe(1);

    writeStoredSpeed(1.75);
    expect(localStorage.getItem(PLAYBACK_SPEED_KEY)).toBe('1.75');
    expect(readStoredSpeed()).toBe(1.75);

    localStorage.setItem(PLAYBACK_SPEED_KEY, '"fast"');
    expect(readStoredSpeed()).toBe(1);
    localStorage.setItem(PLAYBACK_SPEED_KEY, '{not json');
    expect(readStoredSpeed()).toBe(1);
    localStorage.setItem(PLAYBACK_SPEED_KEY, '100');
    expect(readStoredSpeed()).toBe(1);
  });

  it('plays the current source and the next ones at the speed, keeping the pitch', () => {
    const audio = document.createElement('audio');
    const preservesPitch = audio.preservesPitch;

    applySpeed(audio, 1.5);

    expect(audio.playbackRate).toBe(1.5);
    // Loading a new source resets playbackRate to this
    expect(audio.defaultPlaybackRate).toBe(1.5);
    expect(audio.preservesPitch).toBe(preservesPitch);
  });

  it('leaves the speed alone where the browser refuses it', () => {
    const audio = document.createElement('audio');
    Object.defineProperty(audio, 'playbackRate', {
      get: () => 1,
      set: () => {
        throw new DOMException('Unsupported', 'NotSupportedError');
      },
    });

    expect(() => applySpeed(audio, 2)).not.toThrow();
    expect(audio.playbackRate).toBe(1);
  });
});
