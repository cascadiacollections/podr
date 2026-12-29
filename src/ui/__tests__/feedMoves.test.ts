/**
 * A feed that permanently moves takes its episodes' played marks, resume
 * positions and queue places along: all three stores, conflicts with state
 * already under the new address, a disk too full to take the move, repeats,
 * and a chain of moves.
 */
import {
  currentFeedUrl,
  FEED_MOVES_KEY,
  moveFeedState,
  parsePendingMoves,
  resetFeedMovesForTests,
  retryFeedMoves,
  subscribeFeedMoves,
} from '../feedMoves';
import { moveFeedPlayedKeys, PLAYED_EPISODES_KEY, readPlayedEpisodes } from '../playedEpisodes';
import {
  episodeKey,
  moveFeedEntries,
  movedEpisodeKey,
  readResumePositions,
  RESUME_POSITIONS_KEY,
} from '../resumePositions';
import { IQueuedEpisode, moveFeedInQueue, readUpNext, UP_NEXT_KEY } from '../upNext';

const A = 'https://old.example/feed';
const B = 'https://new.example/feed';
const C = 'https://newest.example/rss';
const OTHER = 'https://other.example/feed';

const queued = (feedUrl: string, guid: string): IQueuedEpisode => ({
  key: episodeKey(feedUrl, guid),
  feedUrl,
  guid,
  title: `Episode ${guid}`,
  podcastName: 'The Show',
  artworkUrl: '',
  audioUrl: `https://cdn.example/${guid}.mp3`,
});

const store = (key: string, value: unknown): void =>
  localStorage.setItem(key, JSON.stringify(value));
const stored = (key: string): unknown => JSON.parse(localStorage.getItem(key) ?? 'null');
const queueKeys = (): string[] => readUpNext().map((entry: IQueuedEpisode) => entry.key);

/** Episode state for two episodes of A and one of another podcast */
const seedA = (): void => {
  store(RESUME_POSITIONS_KEY, [
    [episodeKey(A, 'one'), 120],
    [episodeKey(OTHER, 'x'), 50],
    [episodeKey(A, 'two words'), 300],
  ]);
  store(PLAYED_EPISODES_KEY, [episodeKey(A, 'zero'), episodeKey(OTHER, 'y')]);
  store(UP_NEXT_KEY, [queued(A, 'one'), queued(OTHER, 'x'), queued(A, 'two words')]);
};

describe('feedMoves', () => {
  // The localStorage stand-in in config/jest.setup.js is built of jest.fn, so
  // swap a method and put the original back, as storage.test.ts does
  const restores: Array<() => void> = [];
  const failWritesTo = (failing: ReadonlyArray<string>, name = 'QuotaExceededError'): void => {
    const original = Object.getOwnPropertyDescriptor(localStorage, 'setItem') as PropertyDescriptor;
    const setItem = original.value as (key: string, value: string) => void;
    Object.defineProperty(localStorage, 'setItem', {
      ...original,
      value: (key: string, value: string) => {
        if (failing.includes(key)) {
          throw new DOMException('full', name);
        }
        setItem(key, value);
      },
    });
    restores.push(() => Object.defineProperty(localStorage, 'setItem', original));
  };
  const restoreWrites = (): void => restores.splice(0).forEach((restore: () => void) => restore());

  afterEach(() => {
    restoreWrites();
    localStorage.clear();
    resetFeedMovesForTests();
  });

  describe('movedEpisodeKey', () => {
    it('renames only the moved feed’s keys, guids with spaces included', () => {
      expect(movedEpisodeKey(episodeKey(A, 'a b'), A, B)).toBe(episodeKey(B, 'a b'));
      expect(movedEpisodeKey(episodeKey(OTHER, 'a'), A, B)).toBe(episodeKey(OTHER, 'a'));
      // A longer address that starts with the old one is another feed
      expect(movedEpisodeKey(episodeKey(`${A}2`, 'a'), A, B)).toBe(episodeKey(`${A}2`, 'a'));
    });
  });

  describe('merging with state already under the new address', () => {
    it('keeps the later resume position, as the newer entry', () => {
      const merged = moveFeedEntries(
        [
          [episodeKey(B, 'e'), 900],
          [episodeKey(A, 'e'), 60],
          [episodeKey(A, 'f'), 400],
          [episodeKey(B, 'f'), 30],
        ],
        A,
        B
      );

      expect(merged).toEqual([
        [episodeKey(B, 'e'), 900],
        [episodeKey(B, 'f'), 400],
      ]);
    });

    it('keeps an episode played when either address has it played', () => {
      expect(
        moveFeedPlayedKeys([episodeKey(B, 'e'), episodeKey(OTHER, 'x'), episodeKey(A, 'e')], A, B)
      ).toEqual([episodeKey(OTHER, 'x'), episodeKey(B, 'e')]);
    });

    it('queues an episode once, at its earlier place', () => {
      const queue = [queued(A, 'e'), queued(OTHER, 'x'), queued(B, 'e'), queued(A, 'f')];
      const moved = moveFeedInQueue(queue, A, B);

      expect(moved).toEqual([queued(B, 'e'), queued(OTHER, 'x'), queued(B, 'f')]);
      expect(moveFeedInQueue(moved, A, B)).toBe(moved);
    });

    it('end to end: played beats unplayed, the larger position wins, the queue de-duplicates', () => {
      store(RESUME_POSITIONS_KEY, [
        [episodeKey(A, 'e'), 600],
        [episodeKey(B, 'e'), 45],
      ]);
      store(PLAYED_EPISODES_KEY, [episodeKey(A, 'p')]);
      store(UP_NEXT_KEY, [queued(B, 'q'), queued(A, 'q')]);

      moveFeedState(A, B);

      expect([...readResumePositions(B)]).toEqual([['e', 600]]);
      expect([...readPlayedEpisodes(B)]).toEqual(['p']);
      expect(queueKeys()).toEqual([episodeKey(B, 'q')]);
    });
  });

  it('moves all three stores and leaves other podcasts alone', () => {
    seedA();

    moveFeedState(A, B);

    expect(stored(RESUME_POSITIONS_KEY)).toEqual([
      [episodeKey(B, 'one'), 120],
      [episodeKey(OTHER, 'x'), 50],
      [episodeKey(B, 'two words'), 300],
    ]);
    expect(stored(PLAYED_EPISODES_KEY)).toEqual([episodeKey(B, 'zero'), episodeKey(OTHER, 'y')]);
    expect(queueKeys()).toEqual([
      episodeKey(B, 'one'),
      episodeKey(OTHER, 'x'),
      episodeKey(B, 'two words'),
    ]);
    expect(readUpNext()[0].feedUrl).toBe(B);
    expect(readResumePositions(A).size).toBe(0);
    expect(readPlayedEpisodes(A).size).toBe(0);
    expect(localStorage.getItem(FEED_MOVES_KEY)).toBeNull();
  });

  it('is idempotent: moving again writes nothing and changes nothing', () => {
    seedA();
    moveFeedState(A, B);
    const after = { ...(localStorage as unknown as { getAll: () => object }).getAll() };
    const writes: string[] = [];
    const original = Object.getOwnPropertyDescriptor(localStorage, 'setItem') as PropertyDescriptor;
    Object.defineProperty(localStorage, 'setItem', {
      ...original,
      value: (key: string, value: string) => {
        writes.push(key);
        (original.value as (k: string, v: string) => void)(key, value);
      },
    });
    restores.push(() => Object.defineProperty(localStorage, 'setItem', original));

    moveFeedState(A, B);
    retryFeedMoves();

    expect(writes).toEqual([]);
    expect((localStorage as unknown as { getAll: () => object }).getAll()).toEqual(after);
  });

  it('does nothing for an empty, unchanged or missing address', () => {
    seedA();
    const before = { ...(localStorage as unknown as { getAll: () => object }).getAll() };

    moveFeedState(A, A);
    moveFeedState('', B);
    moveFeedState(A, '');

    expect((localStorage as unknown as { getAll: () => object }).getAll()).toEqual(before);
    expect(currentFeedUrl(A)).toBe(A);
  });

  describe('a write that fails', () => {
    it('leaves that store under the old address and records the move', () => {
      seedA();
      failWritesTo([PLAYED_EPISODES_KEY]);

      moveFeedState(A, B);

      // The other two moved
      expect(readResumePositions(B).get('one')).toBe(120);
      expect(queueKeys()[0]).toBe(episodeKey(B, 'one'));
      // The played marks lost nothing
      expect(stored(PLAYED_EPISODES_KEY)).toEqual([episodeKey(A, 'zero'), episodeKey(OTHER, 'y')]);
      expect(stored(FEED_MOVES_KEY)).toEqual([[A, B]]);
    });

    it('is tried again on the next start, and forgotten once it works', () => {
      seedA();
      failWritesTo([PLAYED_EPISODES_KEY]);
      moveFeedState(A, B);

      // Still full: kept for later
      retryFeedMoves();
      expect(stored(FEED_MOVES_KEY)).toEqual([[A, B]]);
      expect(readPlayedEpisodes(A)).toEqual(new Set(['zero']));

      restoreWrites();
      retryFeedMoves();

      expect(readPlayedEpisodes(B)).toEqual(new Set(['zero']));
      expect(readPlayedEpisodes(A).size).toBe(0);
      expect(localStorage.getItem(FEED_MOVES_KEY)).toBeNull();
    });

    it('loses nothing when every store refuses, for any reason', () => {
      seedA();
      const before = { ...(localStorage as unknown as { getAll: () => object }).getAll() };
      failWritesTo([RESUME_POSITIONS_KEY, PLAYED_EPISODES_KEY, UP_NEXT_KEY], 'SecurityError');

      moveFeedState(A, B);

      const after = { ...(localStorage as unknown as { getAll: () => object }).getAll() };
      delete (after as Record<string, unknown>)[FEED_MOVES_KEY];
      expect(after).toEqual(before);
      expect(stored(FEED_MOVES_KEY)).toEqual([[A, B]]);
    });

    it('still moves the rest when even the record cannot be written', () => {
      seedA();
      failWritesTo([UP_NEXT_KEY, FEED_MOVES_KEY]);

      expect(() => moveFeedState(A, B)).not.toThrow();
      expect(readResumePositions(B).size).toBe(2);
      expect(queueKeys()[0]).toBe(episodeKey(A, 'one'));
      expect(localStorage.getItem(FEED_MOVES_KEY)).toBeNull();
    });

    it('never trims a store to make the move fit', () => {
      store(PLAYED_EPISODES_KEY, [episodeKey(A, 'a'), episodeKey(A, 'b'), episodeKey(A, 'c')]);
      const writes: string[] = [];
      const original = Object.getOwnPropertyDescriptor(
        localStorage,
        'setItem'
      ) as PropertyDescriptor;
      Object.defineProperty(localStorage, 'setItem', {
        ...original,
        value: (key: string, value: string) => {
          if (key === PLAYED_EPISODES_KEY) {
            writes.push(value);
            throw new DOMException('full', 'QuotaExceededError');
          }
          (original.value as (k: string, v: string) => void)(key, value);
        },
      });
      restores.push(() => Object.defineProperty(localStorage, 'setItem', original));

      moveFeedState(A, B);

      // One attempt with every mark, not a halved list
      expect(writes).toHaveLength(1);
      expect(JSON.parse(writes[0])).toHaveLength(3);
      expect(readPlayedEpisodes(A)).toEqual(new Set(['a', 'b', 'c']));
    });
  });

  describe('a chain of moves, A to B to C', () => {
    it('ends with everything under C', () => {
      seedA();

      moveFeedState(A, B);
      moveFeedState(B, C);

      expect([...readResumePositions(C)]).toEqual([
        ['one', 120],
        ['two words', 300],
      ]);
      expect(readPlayedEpisodes(C)).toEqual(new Set(['zero']));
      expect(queueKeys()).toEqual([
        episodeKey(C, 'one'),
        episodeKey(OTHER, 'x'),
        episodeKey(C, 'two words'),
      ]);
      expect(readResumePositions(A).size + readResumePositions(B).size).toBe(0);
      expect(currentFeedUrl(A)).toBe(C);
      expect(currentFeedUrl(B)).toBe(C);
    });

    it('sends a move still waiting on A straight on to C', () => {
      seedA();
      failWritesTo([PLAYED_EPISODES_KEY]);
      moveFeedState(A, B);
      restoreWrites();

      moveFeedState(B, C);
      expect(stored(FEED_MOVES_KEY)).toEqual([[A, C]]);

      retryFeedMoves();
      expect(readPlayedEpisodes(C)).toEqual(new Set(['zero']));
      expect(readPlayedEpisodes(B).size).toBe(0);
      expect(localStorage.getItem(FEED_MOVES_KEY)).toBeNull();
    });

    it('follows a feed that moves back to where it was', () => {
      seedA();

      moveFeedState(A, B);
      moveFeedState(B, A);

      expect(currentFeedUrl(A)).toBe(A);
      expect(currentFeedUrl(B)).toBe(A);
      expect(readResumePositions(A).get('one')).toBe(120);
      expect(readPlayedEpisodes(A)).toEqual(new Set(['zero']));
    });

    it('resolves chains longer than 16 hops to the latest address', () => {
      const hops = Array.from({ length: 20 }, (_, i) => `https://hop-${i}.example/feed`);

      for (let i = 0; i < hops.length - 1; i++) {
        moveFeedState(hops[i], hops[i + 1]);
      }

      expect(currentFeedUrl(hops[0])).toBe(hops[hops.length - 1]);
      expect(currentFeedUrl(hops[1])).toBe(hops[hops.length - 1]);
    });

    it('preserves downstream moves when another feed moves into a previously moved source', () => {
      seedA();
      const heard: Array<[string, string]> = [];
      subscribeFeedMoves((from: string, to: string) => heard.push([from, to]));

      moveFeedState(B, C);
      moveFeedState(A, B);

      expect(currentFeedUrl(B)).toBe(C);
      expect(currentFeedUrl(A)).toBe(C);
      expect([...readResumePositions(C)]).toEqual([
        ['one', 120],
        ['two words', 300],
      ]);
      expect(readPlayedEpisodes(C)).toEqual(new Set(['zero']));
      expect(queueKeys()).toEqual([
        episodeKey(C, 'one'),
        episodeKey(OTHER, 'x'),
        episodeKey(C, 'two words'),
      ]);
      expect(heard).toEqual([
        [B, C],
        [A, C],
      ]);
    });

    it('resolves reverse-order chains longer than 16 hops to the latest address', () => {
      const hops = Array.from({ length: 20 }, (_, i) => `https://hop-${i}.example/feed`);

      for (let i = hops.length - 2; i >= 0; i--) {
        moveFeedState(hops[i], hops[i + 1]);
      }

      expect(currentFeedUrl(hops[0])).toBe(hops[hops.length - 1]);
      expect(currentFeedUrl(hops[1])).toBe(hops[hops.length - 1]);
    });

    it('flattens pending moves when merging into a feed whose move failed', () => {
      seedA();
      store(PLAYED_EPISODES_KEY, [
        episodeKey(A, 'a-ep'),
        episodeKey(B, 'b-ep'),
        episodeKey(OTHER, 'y'),
      ]);
      failWritesTo([PLAYED_EPISODES_KEY]);

      moveFeedState(B, C);
      moveFeedState(A, B);
      expect(stored(FEED_MOVES_KEY)).toEqual([
        [B, C],
        [A, C],
      ]);

      restoreWrites();
      retryFeedMoves();

      expect(readPlayedEpisodes(C)).toEqual(new Set(['a-ep', 'b-ep']));
      expect(readPlayedEpisodes(B).size).toBe(0);
      expect(readPlayedEpisodes(A).size).toBe(0);
      expect(localStorage.getItem(FEED_MOVES_KEY)).toBeNull();
    });

    it('resolves persisted pending moves from a previous session when merging into their source', () => {
      store(PLAYED_EPISODES_KEY, [
        episodeKey(A, 'a-ep'),
        episodeKey(B, 'b-ep'),
        episodeKey(OTHER, 'y'),
      ]);
      store(FEED_MOVES_KEY, [[B, C]]);
      failWritesTo([PLAYED_EPISODES_KEY]);
      const heard: Array<[string, string]> = [];
      subscribeFeedMoves((from: string, to: string) => heard.push([from, to]));

      moveFeedState(A, B);

      expect(currentFeedUrl(A)).toBe(C);
      expect(heard).toEqual([[A, C]]);
      expect(stored(FEED_MOVES_KEY)).toEqual([
        [B, C],
        [A, C],
      ]);

      restoreWrites();
      retryFeedMoves();

      expect(readPlayedEpisodes(C)).toEqual(new Set(['a-ep', 'b-ep']));
      expect(readPlayedEpisodes(B).size).toBe(0);
      expect(readPlayedEpisodes(A).size).toBe(0);
      expect(localStorage.getItem(FEED_MOVES_KEY)).toBeNull();
    });

    it('handles a three-feed cycle returning to the original address', () => {
      moveFeedState(A, B);
      moveFeedState(B, C);
      moveFeedState(C, A);

      expect(currentFeedUrl(A)).toBe(A);
      expect(currentFeedUrl(B)).toBe(A);
      expect(currentFeedUrl(C)).toBe(A);
    });

    it('breaks a persisted pending chain returning to the original address without creating a cycle', () => {
      store(PLAYED_EPISODES_KEY, [
        episodeKey(A, 'a-ep'),
        episodeKey(B, 'b-ep'),
        episodeKey(C, 'c-ep'),
        episodeKey(OTHER, 'y'),
      ]);
      store(FEED_MOVES_KEY, [
        [A, B],
        [B, C],
      ]);
      failWritesTo([PLAYED_EPISODES_KEY]);

      moveFeedState(C, A);

      expect(currentFeedUrl(A)).toBe(A);
      expect(currentFeedUrl(C)).toBe(A);
      expect(stored(FEED_MOVES_KEY)).toEqual([
        [B, A],
        [C, A],
      ]);

      restoreWrites();
      retryFeedMoves();

      expect(readPlayedEpisodes(A)).toEqual(new Set(['a-ep', 'b-ep', 'c-ep']));
      expect(readPlayedEpisodes(B).size).toBe(0);
      expect(readPlayedEpisodes(C).size).toBe(0);
      expect(localStorage.getItem(FEED_MOVES_KEY)).toBeNull();
    });

    it('flattens pending chains during retry so a failed earlier hop does not strand data at B', () => {
      store(PLAYED_EPISODES_KEY, [
        episodeKey(A, 'a-ep'),
        episodeKey(B, 'b-ep'),
        episodeKey(OTHER, 'y'),
      ]);
      store(FEED_MOVES_KEY, [
        [A, B],
        [B, C],
      ]);

      const original = Object.getOwnPropertyDescriptor(
        localStorage,
        'setItem'
      ) as PropertyDescriptor;
      const setItem = original.value as (key: string, value: string) => void;
      let playedWrites = 0;
      Object.defineProperty(localStorage, 'setItem', {
        ...original,
        value: (key: string, value: string) => {
          if (key === PLAYED_EPISODES_KEY && playedWrites++ === 0) {
            throw new DOMException('full', 'QuotaExceededError');
          }
          setItem(key, value);
        },
      });
      restores.push(() => Object.defineProperty(localStorage, 'setItem', original));

      retryFeedMoves();

      expect(readPlayedEpisodes(C)).toEqual(new Set(['b-ep']));
      expect(readPlayedEpisodes(A)).toEqual(new Set(['a-ep']));
      expect(stored(FEED_MOVES_KEY)).toEqual([[A, C]]);

      restoreWrites();
      retryFeedMoves();

      expect(readPlayedEpisodes(C)).toEqual(new Set(['a-ep', 'b-ep']));
      expect(readPlayedEpisodes(A).size).toBe(0);
      expect(readPlayedEpisodes(B).size).toBe(0);
      expect(localStorage.getItem(FEED_MOVES_KEY)).toBeNull();
    });
  });

  it('tells listeners after storage has moved, and stops when asked', () => {
    seedA();
    const heard: Array<[string, string, string[]]> = [];
    const stop = subscribeFeedMoves((from: string, to: string) =>
      heard.push([from, to, queueKeys()])
    );

    moveFeedState(A, B);
    stop();
    moveFeedState(B, C);

    expect(heard).toEqual([
      [A, B, [episodeKey(B, 'one'), episodeKey(OTHER, 'x'), episodeKey(B, 'two words')]],
    ]);
  });

  it('ignores invalid or oversized target feed URLs without splitting stores', () => {
    seedA();
    const before = { ...(localStorage as unknown as { getAll: () => object }).getAll() };
    const listener = jest.fn();
    subscribeFeedMoves(listener);
    const invalidTargets = [
      `https://new.example/feed?token=${'c'.repeat(2048)}`,
      'javascript:alert(1)',
      'https://',
      'http://:80/feed.xml',
      '/relative/feed.xml',
    ];

    for (const target of invalidTargets) {
      moveFeedState(A, target);
      expect(currentFeedUrl(A)).toBe(A);
    }

    expect(listener).not.toHaveBeenCalled();
    expect((localStorage as unknown as { getAll: () => object }).getAll()).toEqual(before);
    expect(localStorage.getItem(FEED_MOVES_KEY)).toBeNull();
  });

  it('reads only well-formed pending moves', () => {
    const tooLong = `https://new.example/feed?token=${'c'.repeat(2048)}`;
    expect(parsePendingMoves(null)).toEqual([]);
    expect(
      parsePendingMoves([
        [A, B],
        [A, A],
        ['', B],
        [A],
        'x',
        [A, 2],
        [A, 'javascript:alert(1)'],
        [A, 'https://'],
        [A, tooLong],
      ])
    ).toEqual([[A, B]]);
  });

  it('does nothing without storage', () => {
    const descriptor = Object.getOwnPropertyDescriptor(global, 'localStorage');
    Object.defineProperty(global, 'localStorage', { value: undefined, configurable: true });

    try {
      expect(() => {
        moveFeedState(A, B);
        retryFeedMoves();
      }).not.toThrow();
      // The page still follows the move for an episode playing under A
      expect(currentFeedUrl(A)).toBe(B);
    } finally {
      Object.defineProperty(global, 'localStorage', descriptor as PropertyDescriptor);
    }
  });
});
