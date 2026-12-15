/**
 * localStorage is optional: private modes throw on access, a full disk throws
 * on write, and another tab or an older build can leave anything in a key.
 */
import { getLocalStorage, readStoredJson, writeStoredJson } from '../storage';

describe('storage', () => {
  // The localStorage stand-in in config/jest.setup.js is built of jest.fn,
  // so jest.spyOn would hand back that same mock and mockRestore would strip
  // its implementation for every later test. Swap the method and put the
  // original back instead.
  const restores: Array<() => void> = [];
  const replaceStorageMethod = (
    name: 'getItem' | 'setItem',
    impl: (...args: string[]) => unknown
  ) => {
    const original = Object.getOwnPropertyDescriptor(localStorage, name) as PropertyDescriptor;
    Object.defineProperty(localStorage, name, { ...original, value: impl });
    restores.push(() => Object.defineProperty(localStorage, name, original));
  };

  afterEach(() => {
    restores.splice(0).forEach((restore: () => void) => restore());
    localStorage.clear();
  });

  test('round-trips a value', () => {
    writeStoredJson('k', { a: [1, 2] });
    expect(readStoredJson('k', null)).toEqual({ a: [1, 2] });
  });

  test('returns the fallback for a missing, empty or corrupt value', () => {
    expect(readStoredJson('missing', 'fallback')).toBe('fallback');
    localStorage.setItem('empty', '');
    expect(readStoredJson('empty', 'fallback')).toBe('fallback');
    localStorage.setItem('corrupt', '{"a":');
    expect(readStoredJson('corrupt', 'fallback')).toBe('fallback');
  });

  test('a read that throws returns the fallback', () => {
    replaceStorageMethod('getItem', () => {
      throw new DOMException('denied', 'SecurityError');
    });
    expect(readStoredJson('k', 3)).toBe(3);
  });

  test('a full disk or an unserializable value is not an error', () => {
    replaceStorageMethod('setItem', () => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(() => writeStoredJson('k', 1)).not.toThrow();

    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(() => writeStoredJson('k', cyclic)).not.toThrow();
  });

  test('is not used where the browser refuses it, or there is no window', () => {
    // A page whose site data is blocked, or an opaque origin: any read of
    // localStorage, typeof included, throws a SecurityError. jsdom cannot
    // make the real global throw, so the lookup is handed a window that does.
    const refusing = {
      get localStorage(): Storage {
        throw new DOMException('Access is denied for this document.', 'SecurityError');
      },
    };
    expect(getLocalStorage(refusing)).toBeUndefined();
    // Firefox with storage switched off
    expect(getLocalStorage({ localStorage: null })).toBeUndefined();
    // Node, as in the prerender
    expect(getLocalStorage(null)).toBeUndefined();
    // The page's own, by default
    expect(getLocalStorage()).toBe(localStorage);
  });

  test('with no localStorage at all, reads fall back and writes do nothing', () => {
    const descriptor = Object.getOwnPropertyDescriptor(global, 'localStorage');
    Object.defineProperty(global, 'localStorage', { value: undefined, configurable: true });
    try {
      expect(readStoredJson('k', 'fallback')).toBe('fallback');
      expect(() => writeStoredJson('k', 1)).not.toThrow();
      expect(getLocalStorage()).toBeUndefined();
    } finally {
      Object.defineProperty(global, 'localStorage', descriptor as PropertyDescriptor);
    }
  });
});
