/** Where localStorage is looked up: the page's window, which Node does not have. */
interface IStorageScope {
  readonly localStorage?: Storage | null;
}

/**
 * The page's localStorage, or undefined where there is none to use. Outside a
 * browser there is no window. A browser that refuses the page storage (site
 * data blocked, an opaque origin) throws a SecurityError on any read of
 * `localStorage`, `typeof` included, and Firefox with storage switched off
 * returns null.
 * @param scope - Where to look it up: the window by default, null for none
 */
export function getLocalStorage(
  scope: IStorageScope | null = typeof window === 'undefined' ? null : window
): Storage | undefined {
  try {
    return scope?.localStorage ?? undefined;
  } catch {
    return undefined;
  }
}

/** Whether a storage write failed for lack of room, as each engine reports it. */
export function isQuotaError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }

  const { name, code } = error as { name?: unknown; code?: unknown };
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    code === 22 ||
    code === 1014
  );
}

export function readStoredJson<T>(key: string, fallback: T): T {
  const localStorage = getLocalStorage();

  if (!localStorage) {
    return fallback;
  }

  try {
    const value = localStorage.getItem(key);
    return value ? (JSON.parse(value) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeStoredJson(key: string, value: unknown): void {
  const localStorage = getLocalStorage();

  if (!localStorage) {
    return;
  }

  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage is an optional browser enhancement.
  }
}

/**
 * Writes a value once, with no retry and no trimming: on any failure, a full
 * disk included, storage keeps what it held. For a change that must not cost
 * the stored data anything, such as moving it under a new name.
 * @returns Whether the value was stored
 */
export function writeStoredJsonOnce(storage: Storage, key: string, value: unknown): boolean {
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
