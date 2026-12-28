/**
 * Which episodes were played: what is kept, for how many episodes, and what a
 * full, refused or corrupt localStorage does to it.
 */
import {
  isFinished,
  MAX_PLAYED_ENTRIES,
  parsePlayedKeys,
  PLAYED_EPISODES_KEY,
  readPlayedEpisodes,
  setEpisodePlayed,
} from '../playedEpisodes';
import { END_MARGIN_SECONDS, episodeKey } from '../resumePositions';

const FEED = 'https://feeds.example/show';
const key = (guid: string): string => episodeKey(FEED, guid);
const stored = (): string[] =>
  JSON.parse(localStorage.getItem(PLAYED_EPISODES_KEY) ?? 'null') as string[];

describe('playedEpisodes', () => {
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

  describe('isFinished', () => {
    it('counts the last half minute of a known length as finished', () => {
      expect(isFinished(3600 - END_MARGIN_SECONDS, 3600)).toBe(true);
      expect(isFinished(3600, 3600)).toBe(true);
      expect(isFinished(3600 - END_MARGIN_SECONDS - 1, 3600)).toBe(false);
    });

    it('needs more than half of a trailer shorter than a minute', () => {
      expect(isFinished(5, 40)).toBe(false);
      expect(isFinished(19, 40)).toBe(false);
      expect(isFinished(20, 40)).toBe(true);
    });

    it('never counts a position in an episode of unknown length', () => {
      expect(isFinished(5000, Number.NaN)).toBe(false);
      expect(isFinished(5000, Number.POSITIVE_INFINITY)).toBe(false);
      expect(isFinished(5000, 0)).toBe(false);
      expect(isFinished(Number.NaN, 3600)).toBe(false);
    });
  });

  it('marks an episode played and unplayed', () => {
    setEpisodePlayed(key('a'), true);
    setEpisodePlayed(key('b'), true);
    expect(stored()).toEqual([key('a'), key('b')]);

    setEpisodePlayed(key('a'), false);
    expect(stored()).toEqual([key('b')]);
  });

  it('does not write when nothing changes', () => {
    setEpisodePlayed(key('a'), true);
    const setItem = jest.fn();
    replaceStorageMethod('setItem', setItem);

    setEpisodePlayed(key('a'), true);
    setEpisodePlayed(key('never'), false);
    setEpisodePlayed('', true);
    expect(setItem).not.toHaveBeenCalled();
  });

  it("lists one podcast's played episodes by guid", () => {
    setEpisodePlayed(key('a'), true);
    setEpisodePlayed(episodeKey('https://other.example/feed', 'z'), true);
    setEpisodePlayed(key('b c'), true);

    expect([...readPlayedEpisodes(FEED)]).toEqual(['a', 'b c']);
    expect(readPlayedEpisodes('').size).toBe(0);
  });

  describe('bounded to the most recently marked episodes', () => {
    it(`keeps the newest ${MAX_PLAYED_ENTRIES}, dropping the least recently marked`, () => {
      localStorage.setItem(
        PLAYED_EPISODES_KEY,
        JSON.stringify(Array.from({ length: MAX_PLAYED_ENTRIES }, (_, i: number) => key(`ep-${i}`)))
      );

      setEpisodePlayed(key('new'), true);

      const keys = stored();
      expect(keys).toHaveLength(MAX_PLAYED_ENTRIES);
      expect(keys[0]).toBe(key('ep-1'));
      expect(keys[keys.length - 1]).toBe(key('new'));
    });

    it('moves an episode marked again to the newest place', () => {
      setEpisodePlayed(key('a'), true);
      setEpisodePlayed(key('b'), true);
      setEpisodePlayed(key('a'), true);

      expect(stored()).toEqual([key('b'), key('a')]);
    });
  });

  it('drops what another build or tab left there that is not a key', () => {
    expect(parsePlayedKeys(null)).toEqual([]);
    expect(parsePlayedKeys({ a: 1 })).toEqual([]);
    expect(parsePlayedKeys([key('a'), '', 3, null, ['x'], key('b'), key('a')])).toEqual([
      key('b'),
      key('a'),
    ]);

    localStorage.setItem(PLAYED_EPISODES_KEY, '{not json');
    expect(readPlayedEpisodes(FEED).size).toBe(0);
    setEpisodePlayed(key('a'), true);
    expect(stored()).toEqual([key('a')]);
  });

  describe('a full disk', () => {
    const quotaError = (): DOMException => new DOMException('full', 'QuotaExceededError');

    beforeEach(() => {
      for (let i = 0; i < 100; i++) {
        setEpisodePlayed(key(`ep-${i}`), true);
      }
    });

    it('drops the oldest marks until the newest fit', () => {
      const original = localStorage.setItem.bind(localStorage);
      const attempts: number[] = [];
      // Room for 30 keys at most
      replaceStorageMethod('setItem', (name: string, value: string) => {
        const count = (JSON.parse(value) as unknown[]).length;
        attempts.push(count);
        if (count > 30) {
          throw quotaError();
        }
        original(name, value);
      });

      expect(() => setEpisodePlayed(key('now'), true)).not.toThrow();

      // 101 → 50 → 25: halving settles it in a few writes, not one per key
      expect(attempts).toEqual([101, 50, 25]);
      const keys = stored();
      expect(keys).toHaveLength(25);
      expect(keys[keys.length - 1]).toBe(key('now'));
      expect(readPlayedEpisodes(FEED).has('ep-99')).toBe(true);
      expect(readPlayedEpisodes(FEED).has('ep-0')).toBe(false);
    });

    it('saves the newest mark when only one fits and the played list was at capacity', () => {
      localStorage.setItem(
        PLAYED_EPISODES_KEY,
        JSON.stringify(Array.from({ length: MAX_PLAYED_ENTRIES }, (_, i: number) => key(`ep-${i}`)))
      );

      const original = localStorage.setItem.bind(localStorage);
      replaceStorageMethod('setItem', (name: string, value: string) => {
        if ((JSON.parse(value) as unknown[]).length > 1) {
          throw quotaError();
        }
        original(name, value);
      });

      setEpisodePlayed(key('now'), true);

      expect(stored()).toEqual([key('now')]);
    });

    it('gives up quietly when not even the newest fits, leaving storage as it was', () => {
      const before = localStorage.getItem(PLAYED_EPISODES_KEY);
      const attempts: number[] = [];
      replaceStorageMethod('setItem', (_name: string, value: string) => {
        attempts.push((JSON.parse(value) as unknown[]).length);
        throw quotaError();
      });

      expect(() => setEpisodePlayed(key('now'), true)).not.toThrow();
      expect(() => setEpisodePlayed(key('ep-5'), false)).not.toThrow();

      expect(attempts.slice(0, 7)).toEqual([101, 50, 25, 12, 6, 3, 1]);
      expect(attempts.length).toBeLessThanOrEqual(16);
      expect(localStorage.getItem(PLAYED_EPISODES_KEY)).toBe(before);
    });

    it('does not retry a failure that is not a full disk', () => {
      const setItem = jest.fn(() => {
        throw new DOMException('denied', 'SecurityError');
      });
      replaceStorageMethod('setItem', setItem);

      expect(() => setEpisodePlayed(key('now'), true)).not.toThrow();
      expect(setItem).toHaveBeenCalledTimes(1);
    });
  });

  describe('storage the browser refuses', () => {
    it('neither throws nor remembers when reads fail', () => {
      replaceStorageMethod('getItem', () => {
        throw new DOMException('denied', 'SecurityError');
      });

      expect(readPlayedEpisodes(FEED).size).toBe(0);
      expect(() => setEpisodePlayed(key('a'), true)).not.toThrow();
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
        expect(() => setEpisodePlayed(key('a'), true)).not.toThrow();
        expect(() => setEpisodePlayed(key('a'), false)).not.toThrow();
        expect(readPlayedEpisodes(FEED).size).toBe(0);
      } finally {
        Object.defineProperty(global, 'localStorage', descriptor as PropertyDescriptor);
      }
    });
  });
});
