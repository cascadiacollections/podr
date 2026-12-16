/**
 * Leaving a podcast, or typing past a search, cancels the request it no
 * longer needs, so a slow feed cannot keep the connection busy or land late.
 */
import { signal } from '@preact/signals';
import { act, render, waitFor } from '@testing-library/preact';

import { IFeed } from '../../utils/AppContext';
import { QueryTestProvider } from '../queryWrapper';
import { usePodcastFeedQuery } from '../usePodcastFeedQuery';
import { usePodcastSearchQuery } from '../usePodcastSearchQuery';

const show = (name: string): IFeed => ({
  collectionName: name,
  feedUrl: `https://example.com/${name}.rss`,
  artworkUrl100: '',
  artworkUrl600: '',
});

/** A fetch that never answers, recording the signal each request was given. */
function hangingFetch(): AbortSignal[] {
  const signals: AbortSignal[] = [];
  global.fetch = jest.fn((_url: string, init?: { signal?: AbortSignal }) => {
    if (init?.signal) {
      signals.push(init.signal);
    }
    return new Promise(() => undefined);
  }) as unknown as typeof fetch;
  return signals;
}

test('opening another podcast aborts the first feed request', async () => {
  const signals = hangingFetch();
  const selected = signal<IFeed | null>(show('one'));

  function Probe() {
    usePodcastFeedQuery(selected, signal<ReadonlySet<IFeed>>(new Set()), signal(''));
    return null;
  }

  render(<Probe />, { wrapper: QueryTestProvider });
  await waitFor(() => expect(signals).toHaveLength(1));

  await act(async () => {
    selected.value = show('two');
  });
  await waitFor(() => expect(signals).toHaveLength(2));

  expect(signals[0].aborted).toBe(true);
  expect(signals[1].aborted).toBe(false);
});

test('going back from a loading podcast aborts its request', async () => {
  const signals = hangingFetch();
  const selected = signal<IFeed | null>(show('one'));

  function Probe() {
    usePodcastFeedQuery(selected, signal<ReadonlySet<IFeed>>(new Set()), signal(''));
    return null;
  }

  render(<Probe />, { wrapper: QueryTestProvider });
  await waitFor(() => expect(signals).toHaveLength(1));

  await act(async () => {
    selected.value = null;
  });

  await waitFor(() => expect(signals[0].aborted).toBe(true));
});

test('a newer search term aborts the older search', async () => {
  const signals = hangingFetch();

  function Probe({ term }: { readonly term: string }) {
    usePodcastSearchQuery(term);
    return null;
  }

  const { rerender } = render(<Probe term="hist" />, { wrapper: QueryTestProvider });
  await waitFor(() => expect(signals).toHaveLength(1));

  rerender(<Probe term="history" />);
  await waitFor(() => expect(signals).toHaveLength(2));

  expect(signals[0].aborted).toBe(true);
});
