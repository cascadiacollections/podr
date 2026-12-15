/**
 * The persister where there is no localStorage to use: outside a browser,
 * or where the browser refuses the page storage (see getLocalStorage).
 */
import {
  persistQueryClientRestore,
  persistQueryClientSave,
} from '@tanstack/preact-query-persist-client';

import { createPodrQueryPersister } from '../persister';
import {
  createPodrQueryClient,
  QUERY_CACHE_BUSTER,
  QUERY_CACHE_KEY,
  QUERY_GC_TIME,
} from '../queryClient';

jest.mock('../../utils/storage', () => ({
  ...jest.requireActual('../../utils/storage'),
  getLocalStorage: () => undefined,
}));

test('with no storage, the cache is neither saved nor restored, and nothing throws', async () => {
  const persister = createPodrQueryPersister();

  const saved = createPodrQueryClient({ retry: false });
  saved.setQueryData(['top-podcasts'], ['Saved chart']);
  await persistQueryClientSave({ queryClient: saved, persister, buster: QUERY_CACHE_BUSTER });
  expect(localStorage.getItem(QUERY_CACHE_KEY)).toBeNull();

  // Even a cache the page could read is not consulted
  localStorage.setItem(QUERY_CACHE_KEY, 'not read');
  const restored = createPodrQueryClient({ retry: false });
  await persistQueryClientRestore({
    queryClient: restored,
    persister,
    maxAge: QUERY_GC_TIME,
    buster: QUERY_CACHE_BUSTER,
  });
  expect(restored.getQueryCache().getAll()).toHaveLength(0);
  expect(await persister.restoreClient()).toBeUndefined();
  localStorage.clear();
});
