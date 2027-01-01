/**
 * The up-next queue's storage: what is kept, how much, and what corrupt or
 * oversized data and a full, refused or missing localStorage do to it.
 */
import { episodeKey } from '../resumePositions';
import {
  addToQueue,
  IQueuedEpisode,
  MAX_UP_NEXT_ENTRIES,
  MAX_UP_NEXT_JSON_LENGTH,
  moveFeedInQueue,
  moveFeedUpNext,
  moveInQueue,
  parseUpNext,
  readUpNext,
  removeFromQueue,
  UP_NEXT_KEY,
  writeUpNext,
} from '../upNext';

const FEED = 'https://feeds.example/show';

const entry = (guid: string, feedUrl = FEED): IQueuedEpisode => ({
  key: episodeKey(feedUrl, guid),
  feedUrl,
  guid,
  title: `Episode ${guid}`,
  podcastName: 'The Show',
  artworkUrl: 'https://cdn.example/100.jpg',
  largeArtworkUrl: 'https://cdn.example/600.jpg',
  audioUrl: `https://cdn.example/${guid}.mp3`,
});

const stored = (): unknown => JSON.parse(localStorage.getItem(UP_NEXT_KEY) ?? 'null');
const keys = (queue: ReadonlyArray<IQueuedEpisode>): string[] =>
  queue.map((item: IQueuedEpisode) => item.guid);

describe('upNext', () => {
  // The localStorage stand-in in config/jest.setup.js is built of jest.fn, so
  // swap a method and put the original back, as storage.test.ts does
  const restores: Array<() => void> = [];
  const replaceStorageMethod = (
    name: 'getItem' | 'setItem' | 'removeItem',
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

  describe('parseUpNext', () => {
    it('keeps what was stored, in order', () => {
      const queue = [entry('a'), entry('b'), entry('c')];
      expect(parseUpNext(JSON.parse(JSON.stringify(queue)))).toEqual(queue);
    });

    it('reads anything but a list as an empty queue', () => {
      for (const value of [null, undefined, 1, 'a', { 0: entry('a') }, true]) {
        expect(parseUpNext(value)).toEqual([]);
      }
    });

    it('drops entries it could not play and keeps the rest', () => {
      const good = entry('good');
      const queue = parseUpNext([
        null,
        'a string',
        [good.key, good.audioUrl],
        { ...entry('x'), key: 'forged' },
        { ...entry('x'), key: undefined },
        { ...entry('x'), guid: '' },
        { ...entry('x'), feedUrl: 42 },
        { ...entry('x'), title: { text: 'not a string' } },
        { ...entry('x'), audioUrl: 'javascript:alert(1)' },
        { ...entry('x'), audioUrl: 'data:audio/mp3;base64,AAAA' },
        { ...entry('x'), audioUrl: '/relative/audio.mp3' },
        { ...entry('x'), audioUrl: 'not-a-url' },
        { ...entry('x', 'javascript:alert(1)'), audioUrl: 'https://cdn.example/x.mp3' },
        { ...entry('x', 'https://'), audioUrl: 'https://cdn.example/x.mp3' },
        { ...entry('x', 'http://:80/feed.xml'), audioUrl: 'https://cdn.example/x.mp3' },
        { ...entry('x', 'https://[oops/feed.xml'), audioUrl: 'https://cdn.example/x.mp3' },
        { ...entry('x', '/relative/feed.xml'), audioUrl: 'https://cdn.example/x.mp3' },
        { ...entry('x'), audioUrl: `https://cdn.example/${'a'.repeat(3000)}.mp3` },
        good,
      ]);

      expect(queue).toEqual([good]);
    });

    it('upgrades http audio and drops artwork that is not a web URL', () => {
      const [item] = parseUpNext([
        {
          ...entry('a'),
          audioUrl: 'http://cdn.example/a.mp3',
          artworkUrl: 'javascript:alert(1)',
          largeArtworkUrl: 7,
        },
      ]);

      expect(item.audioUrl).toBe('https://cdn.example/a.mp3');
      expect(item.artworkUrl).toBe('');
      expect(item).not.toHaveProperty('largeArtworkUrl');
    });

    it('drops relative or scheme-less artwork URLs while keeping protocol-relative audio', () => {
      const [item] = parseUpNext([
        {
          ...entry('b'),
          audioUrl: '//cdn.example/b.mp3',
          artworkUrl: '/relative/art.jpg',
          largeArtworkUrl: 'not-a-url',
        },
      ]);

      expect(item.audioUrl).toBe('https://cdn.example/b.mp3');
      expect(item.artworkUrl).toBe('');
      expect(item).not.toHaveProperty('largeArtworkUrl');
    });

    it('keeps the first copy of a repeated episode', () => {
      const queue = parseUpNext([entry('a'), entry('b'), { ...entry('a'), title: 'Later copy' }]);
      expect(keys(queue)).toEqual(['a', 'b']);
      expect(queue[0].title).toBe('Episode a');
    });

    it('tells the same guid in two podcasts apart', () => {
      const queue = parseUpNext([entry('1'), entry('1', 'https://feeds.example/other')]);
      expect(queue).toHaveLength(2);
    });

    it(`keeps the first ${MAX_UP_NEXT_ENTRIES} episodes, the ones that play soonest`, () => {
      const many = Array.from({ length: MAX_UP_NEXT_ENTRIES + 20 }, (_, i) => entry(String(i)));
      const queue = parseUpNext(many);

      expect(queue).toHaveLength(MAX_UP_NEXT_ENTRIES);
      expect(queue[0].guid).toBe('0');
      expect(queue[MAX_UP_NEXT_ENTRIES - 1].guid).toBe(String(MAX_UP_NEXT_ENTRIES - 1));
    });

    it('cuts a very long title rather than storing it whole', () => {
      const [item] = parseUpNext([{ ...entry('a'), title: 'x'.repeat(10_000) }]);
      expect(item.title.length).toBeLessThanOrEqual(300);
    });

    it('does not split an emoji when trimming a saved title', () => {
      const prefix = 'x'.repeat(299);
      const [item] = parseUpNext([{ ...entry('a'), title: `${prefix}🎙️` }]);

      expect(item.title).toBe(prefix);
    });
  });

  describe('readUpNext', () => {
    it('reads the stored queue', () => {
      localStorage.setItem(UP_NEXT_KEY, JSON.stringify([entry('a'), entry('b')]));
      expect(keys(readUpNext())).toEqual(['a', 'b']);
    });

    it('reads nothing from corrupt JSON', () => {
      localStorage.setItem(UP_NEXT_KEY, '[{"key": ');
      expect(readUpNext()).toEqual([]);
    });

    it('does not parse stored text far larger than any queue it writes', () => {
      const padded = JSON.stringify([
        { ...entry('a'), padding: 'x'.repeat(MAX_UP_NEXT_JSON_LENGTH) },
      ]);
      localStorage.setItem(UP_NEXT_KEY, padded);
      const parse = jest.spyOn(JSON, 'parse');

      expect(readUpNext()).toEqual([]);
      expect(parse).not.toHaveBeenCalled();
      parse.mockRestore();
    });

    it('reads an empty queue when getItem throws', () => {
      replaceStorageMethod('getItem', () => {
        throw new DOMException('denied', 'SecurityError');
      });
      expect(readUpNext()).toEqual([]);
    });

    it('reads an empty queue, and writes nothing, where storage is refused outright', () => {
      const descriptor = Object.getOwnPropertyDescriptor(global, 'localStorage');
      Object.defineProperty(global, 'localStorage', {
        configurable: true,
        get: () => {
          throw new DOMException('Access is denied for this document.', 'SecurityError');
        },
      });

      try {
        expect(readUpNext()).toEqual([]);
        expect(() => writeUpNext([entry('a')])).not.toThrow();
        expect(() => writeUpNext([])).not.toThrow();
      } finally {
        Object.defineProperty(global, 'localStorage', descriptor as PropertyDescriptor);
      }
    });
  });

  const longQueue = (feedUrl: string): IQueuedEpisode[] =>
    Array.from({ length: MAX_UP_NEXT_ENTRIES }, (_, i) => ({
      ...entry(String(i), feedUrl),
      audioUrl: `https://cdn.example/${i}.mp3?token=${'a'.repeat(1800)}`,
      artworkUrl: `https://cdn.example/art.jpg?token=${'b'.repeat(1800)}`,
    }));
  const longFeedUrl = `https://feeds.example/show?token=${'c'.repeat(1800)}`;

  describe('moveFeedUpNext', () => {
    it('keeps the stored queue intact if a longer feed address makes it unreadable', () => {
      const queue = longQueue(FEED);
      writeUpNext(queue);
      expect(readUpNext()).toEqual(queue);

      expect(moveFeedUpNext(FEED, longFeedUrl)).toBe(false);
      expect(readUpNext()).toEqual(queue);
    });

    it('keeps the stored queue intact when the target feed URL exceeds MAX_URL_LENGTH or is not a valid web URL', () => {
      const queue = [entry('a'), entry('b')];
      const tooLongFeedUrl = `https://feeds.example/show?token=${'c'.repeat(2048)}`;
      const invalidTargets = [
        tooLongFeedUrl,
        'javascript:alert(1)',
        'https://',
        'http://:80/feed.xml',
        '/relative/feed.xml',
      ];

      writeUpNext(queue);
      expect(readUpNext()).toEqual(queue);

      for (const target of invalidTargets) {
        expect(moveFeedInQueue(queue, FEED, target)).toBe(queue);
        expect(moveFeedUpNext(FEED, target)).toBe(false);
        expect(readUpNext()).toEqual(queue);
      }
    });
  });

  describe('writeUpNext', () => {
    const quotaError = (): DOMException => new DOMException('full', 'QuotaExceededError');

    it('stores the queue with its keys, and removes an empty one', () => {
      writeUpNext([entry('a'), entry('b')]);
      expect(stored()).toEqual([entry('a'), entry('b')]);
      expect((stored() as IQueuedEpisode[])[0].key).toBe(`${FEED} a`);

      writeUpNext([]);
      expect(localStorage.getItem(UP_NEXT_KEY)).toBeNull();
    });

    it('trims episode and podcast titles before applying the storage budget', () => {
      const title = 't'.repeat(MAX_UP_NEXT_JSON_LENGTH);
      const podcastName = 'p'.repeat(1000);
      const first = { ...entry('a'), title, podcastName };
      const second = entry('b');

      writeUpNext([first, second]);

      const expected = [{ ...first, title: 't'.repeat(300), podcastName: 'p'.repeat(300) }, second];
      expect(readUpNext()).toEqual(expected);
      expect(stored()).toEqual(expected);
    });

    it('keeps whole Unicode code points when storing episode and podcast titles', () => {
      const title = 't'.repeat(299);
      const podcastName = `${'p'.repeat(298)}🎧`;
      const first = { ...entry('a'), title: `${title}🎧`, podcastName: `${podcastName} extra` };

      writeUpNext([first]);

      expect(stored()).toEqual([{ ...first, title, podcastName }]);
    });

    it('keeps a readable prefix when the entire queue exceeds the read limit', () => {
      const queue = longQueue(longFeedUrl);
      expect(JSON.stringify(queue).length).toBeGreaterThan(MAX_UP_NEXT_JSON_LENGTH);

      writeUpNext(queue);

      const saved = readUpNext();
      expect(saved.length).toBeGreaterThan(0);
      expect(saved).toEqual(queue.slice(0, saved.length));
    });

    it('on a full disk keeps the front of the queue, which plays soonest', () => {
      const queue = Array.from({ length: 8 }, (_, i) => entry(String(i)));
      const original = localStorage.setItem.bind(localStorage);
      replaceStorageMethod('setItem', (key: string, value: string) => {
        // Room for three entries, not more
        if ((JSON.parse(value) as unknown[]).length > 3) {
          throw quotaError();
        }
        original(key, value);
      });

      writeUpNext(queue);
      expect(keys(stored() as IQueuedEpisode[])).toEqual(['0', '1']);
    });

    it('gives up on a disk too full even for one entry, keeping what was there', () => {
      writeUpNext([entry('old')]);
      const setItem = jest.fn(() => {
        throw quotaError();
      });
      replaceStorageMethod('setItem', setItem);

      expect(() => writeUpNext([entry('a'), entry('b'), entry('c'), entry('d')])).not.toThrow();
      expect(keys(stored() as IQueuedEpisode[])).toEqual(['old']);
      // Halved down to one entry, then given up on: a bounded number of tries
      expect(setItem.mock.calls.length).toBeLessThanOrEqual(8);
    });

    it('does not retry an error that is not about room', () => {
      const setItem = jest.fn(() => {
        throw new DOMException('denied', 'SecurityError');
      });
      replaceStorageMethod('setItem', setItem);

      expect(() => writeUpNext([entry('a'), entry('b')])).not.toThrow();
      expect(setItem).toHaveBeenCalledTimes(1);
    });

    it('survives a removeItem that throws', () => {
      replaceStorageMethod('removeItem', () => {
        throw new DOMException('denied', 'SecurityError');
      });
      expect(() => writeUpNext([])).not.toThrow();
    });

    it(`never stores more than ${MAX_UP_NEXT_ENTRIES}`, () => {
      writeUpNext(Array.from({ length: MAX_UP_NEXT_ENTRIES + 5 }, (_, i) => entry(String(i))));
      expect(stored()).toHaveLength(MAX_UP_NEXT_ENTRIES);
    });
  });

  describe('queue operations', () => {
    const queue = [entry('a'), entry('b'), entry('c')];

    it('adds to the end, or to the front to play next', () => {
      expect(keys(addToQueue(queue, entry('d'), 'last'))).toEqual(['a', 'b', 'c', 'd']);
      expect(keys(addToQueue(queue, entry('d'), 'next'))).toEqual(['d', 'a', 'b', 'c']);
    });

    it('moves a queued episode to the front to play next, and leaves it for the end', () => {
      expect(keys(addToQueue(queue, entry('c'), 'next'))).toEqual(['c', 'a', 'b']);
      expect(addToQueue(queue, entry('b'), 'last')).toBe(queue);
      expect(addToQueue(queue, entry('a'), 'next')).toBe(queue);
    });

    it('takes nothing new when full', () => {
      const full = Array.from({ length: MAX_UP_NEXT_ENTRIES }, (_, i) => entry(String(i)));
      expect(addToQueue(full, entry('new'), 'last')).toBe(full);
      expect(addToQueue(full, entry('new'), 'next')).toBe(full);
      // Reordering a full queue still works
      expect(keys(addToQueue(full, entry('5'), 'next'))[0]).toBe('5');
    });

    it('removes an episode, and returns the same queue when it was not there', () => {
      expect(keys(removeFromQueue(queue, entry('b').key))).toEqual(['a', 'c']);
      expect(removeFromQueue(queue, 'missing')).toBe(queue);
    });

    it('moves an episode one place, and not past either end', () => {
      expect(keys(moveInQueue(queue, entry('b').key, -1))).toEqual(['b', 'a', 'c']);
      expect(keys(moveInQueue(queue, entry('b').key, 1))).toEqual(['a', 'c', 'b']);
      expect(moveInQueue(queue, entry('a').key, -1)).toBe(queue);
      expect(moveInQueue(queue, entry('c').key, 1)).toBe(queue);
      expect(moveInQueue(queue, 'missing', 1)).toBe(queue);
    });
  });
});
