/**
 * Where each episode was left: what is kept, for how many episodes, and what a
 * full, refused or corrupt localStorage does to it.
 */
import {
  clearResumePosition,
  END_MARGIN_SECONDS,
  episodeKey,
  isResumable,
  MAX_RESUME_ENTRIES,
  MIN_RESUME_SECONDS,
  parseResumeEntries,
  readResumePosition,
  readResumePositions,
  RESUME_POSITIONS_KEY,
  saveResumePosition,
} from '../resumePositions';

const FEED = 'https://feeds.example/show';
const key = (guid: string): string => episodeKey(FEED, guid);
const stored = (): Array<[string, number]> =>
  JSON.parse(localStorage.getItem(RESUME_POSITIONS_KEY) ?? 'null') as Array<[string, number]>;

describe('resumePositions', () => {
  // The localStorage stand-in in config/jest.setup.js is built of jest.fn, so
  // swap a method and put the original back, as storage.test.ts does
  const restores: Array<() => void> = [];
  const replaceStorageMethod = (
    name: 'getItem' | 'setItem',
    impl: (...args: string[]) => unknown
  ): void => {
    const original = Object.getOwnPropertyDescriptor(localStorage, name) as PropertyDescriptor;
    Object.defineProperty(localStorage, name, { ...original, value: impl });
    restores.push(() => Object.defineProperty(localStorage, name, original));
  };

  afterEach(() => {
    restores.splice(0).forEach((restore: () => void) => restore());
    localStorage.clear();
  });

  it('identifies an episode by its guid within its podcast', () => {
    expect(episodeKey(FEED, 'ep-1')).toBe(`${FEED} ep-1`);
    expect(episodeKey('https://other.example/feed', 'ep-1')).not.toBe(episodeKey(FEED, 'ep-1'));
    expect(episodeKey(FEED, '')).toBe('');
  });

  describe('isResumable', () => {
    it('skips the first seconds', () => {
      expect(isResumable(MIN_RESUME_SECONDS - 1, 600)).toBe(false);
      expect(isResumable(MIN_RESUME_SECONDS, 600)).toBe(true);
    });

    it('skips the last half minute and anything past the end', () => {
      expect(isResumable(600 - END_MARGIN_SECONDS - 1, 600)).toBe(true);
      expect(isResumable(600 - END_MARGIN_SECONDS, 600)).toBe(false);
      expect(isResumable(599, 600)).toBe(false);
      expect(isResumable(900, 600)).toBe(false);
    });

    it('only rules out the start when the length is unknown', () => {
      expect(isResumable(5000, Number.NaN)).toBe(true);
      expect(isResumable(5000, Number.POSITIVE_INFINITY)).toBe(true);
      expect(isResumable(5000, 0)).toBe(true);
      expect(isResumable(5, Number.NaN)).toBe(false);
      expect(isResumable(Number.NaN, 600)).toBe(false);
    });
  });

  it('saves a position in whole seconds and reads it back', () => {
    saveResumePosition(key('a'), 125.9, 3600);

    expect(stored()).toEqual([[key('a'), 125]]);
    expect(readResumePosition(key('a'), 3600)).toBe(125);
    expect(readResumePosition(key('b'), 3600)).toBeUndefined();
    expect(readResumePosition('', 3600)).toBeUndefined();
  });

  it('does not resume in the last half minute, or past the length', () => {
    localStorage.setItem(RESUME_POSITIONS_KEY, JSON.stringify([[key('a'), 590]]));

    expect(readResumePosition(key('a'), 600)).toBeUndefined();
    expect(readResumePosition(key('a'), 500)).toBeUndefined();
    expect(readResumePosition(key('a'), 3600)).toBe(590);
    expect(readResumePosition(key('a'), Number.NaN)).toBe(590);
  });

  it('resumes a short episode before halfway, but not once it counts as played', () => {
    const trailer = key('trailer');

    saveResumePosition(trailer, 11, 24);
    expect(readResumePosition(trailer, 24)).toBe(11);

    saveResumePosition(trailer, 12, 24);
    expect(readResumePosition(trailer, 24)).toBeUndefined();
    expect(stored()).toEqual([]);
  });

  it('forgets an episode saved near its start or end, or cleared', () => {
    saveResumePosition(key('a'), 300, 3600);
    saveResumePosition(key('b'), 300, 3600);

    saveResumePosition(key('a'), 3, 3600);
    expect(stored()).toEqual([[key('b'), 300]]);

    saveResumePosition(key('b'), 3590, 3600);
    expect(stored()).toEqual([]);

    saveResumePosition(key('c'), 300, 3600);
    clearResumePosition(key('c'));
    expect(stored()).toEqual([]);
  });

  it('does not write when there is nothing to forget', () => {
    saveResumePosition(key('a'), 300, 3600);
    const setItem = jest.fn();
    replaceStorageMethod('setItem', setItem);

    clearResumePosition(key('missing'));
    saveResumePosition(key('other'), 2, 3600);
    clearResumePosition('');

    expect(setItem).not.toHaveBeenCalled();
  });

  describe('bounded to the most recently saved episodes', () => {
    it(`keeps the newest ${MAX_RESUME_ENTRIES}, dropping the least recently saved`, () => {
      for (let i = 0; i <= MAX_RESUME_ENTRIES; i++) {
        saveResumePosition(key(`ep-${i}`), 100 + i, 3600);
      }

      const entries = stored();
      expect(entries).toHaveLength(MAX_RESUME_ENTRIES);
      expect(entries[0]).toEqual([key('ep-1'), 101]);
      expect(entries[entries.length - 1]).toEqual([
        key(`ep-${MAX_RESUME_ENTRIES}`),
        100 + MAX_RESUME_ENTRIES,
      ]);
      expect(readResumePosition(key('ep-0'), 3600)).toBeUndefined();
    });

    it('moves an episode saved again to the newest place', () => {
      for (let i = 0; i < MAX_RESUME_ENTRIES; i++) {
        saveResumePosition(key(`ep-${i}`), 100, 3600);
      }

      // The oldest is played again, so it is the one kept
      saveResumePosition(key('ep-0'), 200, 3600);
      saveResumePosition(key('new'), 100, 3600);

      expect(readResumePosition(key('ep-0'), 3600)).toBe(200);
      expect(readResumePosition(key('ep-1'), 3600)).toBeUndefined();
      expect(stored()).toHaveLength(MAX_RESUME_ENTRIES);
    });
  });

  it('drops what another build or tab left there that is not an entry', () => {
    expect(parseResumeEntries({ a: 1 })).toEqual([]);
    expect(parseResumeEntries(null)).toEqual([]);
    expect(
      parseResumeEntries([
        ['a', 10],
        ['b', 20],
        ['a', 30],
        ['', 40],
        ['c', -1],
        ['d', 'x'],
        ['e', null],
        ['f', 1, 2],
        'g',
        null,
      ])
    ).toEqual([
      ['b', 20],
      ['a', 30],
    ]);

    const tooMany = Array.from({ length: MAX_RESUME_ENTRIES + 5 }, (_, i) => [`k${i}`, i]);
    const parsed = parseResumeEntries(tooMany);
    expect(parsed).toHaveLength(MAX_RESUME_ENTRIES);
    expect(parsed[0]).toEqual(['k5', 5]);

    localStorage.setItem(RESUME_POSITIONS_KEY, '{not json');
    expect(readResumePosition(key('a'), 3600)).toBeUndefined();
    saveResumePosition(key('a'), 300, 3600);
    expect(stored()).toEqual([[key('a'), 300]]);
  });

  it("lists one podcast's positions by guid", () => {
    saveResumePosition(key('a'), 300, 3600);
    saveResumePosition(key('with space'), 400, 3600);
    saveResumePosition(episodeKey('https://feeds.example/show2', 'b'), 500, 3600);
    saveResumePosition(episodeKey(`${FEED}/more`, 'c'), 600, 3600);

    expect([...readResumePositions(FEED)]).toEqual([
      ['a', 300],
      ['with space', 400],
    ]);
    expect(readResumePositions('https://none.example/feed').size).toBe(0);
  });

  describe('a full disk', () => {
    const quotaError = (): DOMException => new DOMException('full', 'QuotaExceededError');

    beforeEach(() => {
      for (let i = 0; i < 100; i++) {
        saveResumePosition(key(`ep-${i}`), 100 + i, 3600);
      }
    });

    it('drops the oldest positions until the newest fit', () => {
      const original = localStorage.setItem.bind(localStorage);
      const attempts: number[] = [];
      // Room for 30 entries at most
      replaceStorageMethod('setItem', (name: string, value: string) => {
        const count = (JSON.parse(value) as unknown[]).length;
        attempts.push(count);
        if (count > 30) {
          throw quotaError();
        }
        original(name, value);
      });

      expect(() => saveResumePosition(key('now'), 999, 3600)).not.toThrow();

      // 101 → 50 → 25: halving settles it in a few writes, not one per entry
      expect(attempts).toEqual([101, 50, 25]);
      const entries = stored();
      expect(entries).toHaveLength(25);
      expect(entries[entries.length - 1]).toEqual([key('now'), 999]);
      expect(readResumePosition(key('ep-99'), 3600)).toBe(199);
      expect(readResumePosition(key('ep-0'), 3600)).toBeUndefined();
    });

    it('gives up quietly when not even the newest fits, leaving storage as it was', () => {
      const before = localStorage.getItem(RESUME_POSITIONS_KEY);
      const attempts: number[] = [];
      replaceStorageMethod('setItem', (_name: string, value: string) => {
        attempts.push((JSON.parse(value) as unknown[]).length);
        throw quotaError();
      });

      expect(() => saveResumePosition(key('now'), 999, 3600)).not.toThrow();
      expect(() => clearResumePosition(key('ep-5'))).not.toThrow();

      // Bounded: halving down to the newest entry alone, then nothing more
      expect(attempts.slice(0, 7)).toEqual([101, 50, 25, 12, 6, 3, 1]);
      expect(attempts.length).toBeLessThanOrEqual(16);
      expect(localStorage.getItem(RESUME_POSITIONS_KEY)).toBe(before);
    });

    it('does not retry a failure that is not a full disk', () => {
      const setItem = jest.fn(() => {
        throw new DOMException('denied', 'SecurityError');
      });
      replaceStorageMethod('setItem', setItem);

      expect(() => saveResumePosition(key('now'), 999, 3600)).not.toThrow();
      expect(setItem).toHaveBeenCalledTimes(1);
    });
  });

  describe('storage the browser refuses', () => {
    it('neither throws nor remembers when reads fail', () => {
      replaceStorageMethod('getItem', () => {
        throw new DOMException('denied', 'SecurityError');
      });

      expect(readResumePosition(key('a'), 3600)).toBeUndefined();
      expect(readResumePositions(FEED).size).toBe(0);
      expect(() => saveResumePosition(key('a'), 300, 3600)).not.toThrow();
    });

    it('does nothing where there is no localStorage at all', () => {
      const descriptor = Object.getOwnPropertyDescriptor(global, 'localStorage');
      Object.defineProperty(global, 'localStorage', {
        get: () => {
          throw new DOMException('Access is denied for this document.', 'SecurityError');
        },
        configurable: true,
      });

      try {
        expect(() => saveResumePosition(key('a'), 300, 3600)).not.toThrow();
        expect(() => clearResumePosition(key('a'))).not.toThrow();
        expect(readResumePosition(key('a'), 3600)).toBeUndefined();
        expect(readResumePositions(FEED).size).toBe(0);
      } finally {
        Object.defineProperty(global, 'localStorage', descriptor as PropertyDescriptor);
      }
    });
  });
});
