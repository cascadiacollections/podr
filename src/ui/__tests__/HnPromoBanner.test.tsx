import { fireEvent, render, screen } from '@testing-library/preact';

import { HN_CURATED_COLLECTION } from '../../data/hnPodcasts';
import { HN_CURATED_SHOW_COUNT, HN_PROMO, HnPromoBanner } from '../HnPromoBanner';
import { SleepTimerMenu } from '../SleepTimerMenu';

/** Outside the Black Friday seasonal window so the HN banner is active. */
const OUTSIDE_BF_WINDOW_MS = Date.parse('2026-12-15T20:00:00Z');
/** Inside the Black Friday seasonal window (2026-11-29). */
const INSIDE_BF_WINDOW_MS = Date.parse('2026-11-29T20:00:00Z');

const REAL_TIMERS = [
  'setTimeout',
  'clearTimeout',
  'setInterval',
  'clearInterval',
  'setImmediate',
  'clearImmediate',
  'nextTick',
  'queueMicrotask',
  'performance',
] as const;

const freezeClock = (now: number): void => {
  jest.useFakeTimers({ now, doNotFake: [...REAL_TIMERS] });
};

const banner = () => screen.queryByRole('region', { name: 'Hacker News best podcasts of 2026' });

describe('HnPromoBanner', () => {
  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
    window.history.replaceState(null, '', '/');
    document.cookie = '';
    freezeClock(OUTSIDE_BF_WINDOW_MS);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('keeps the promo show count aligned with the curated dataset', () => {
    expect(HN_CURATED_SHOW_COUNT).toBe(HN_CURATED_COLLECTION.podcasts.length);
  });

  test('shows the Hacker News promo callout and opens the collection on click', () => {
    const onOpen = jest.fn();
    render(<HnPromoBanner showCount={24} onOpen={onOpen} />);

    expect(banner()).toBeInTheDocument();
    expect(banner()).toHaveTextContent('Best Podcasts of 2026 from Hacker News.');
    expect(banner()).toHaveTextContent('24 community-voted shows');
    expect(banner()).toHaveTextContent('#50876124');

    const cta = screen.getByRole('link', { name: /Browse list/i });
    expect(cta).toHaveAttribute('href', '/?collection=hn');

    fireEvent.click(cta);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  test('lets modified clicks follow the anchor href natively', () => {
    const onOpen = jest.fn();
    render(<HnPromoBanner showCount={24} onOpen={onOpen} />);

    fireEvent.click(screen.getByRole('link', { name: /Browse list/i }), { ctrlKey: true });
    expect(onOpen).not.toHaveBeenCalled();
  });

  test('dismisses via button and stores dismissal in localStorage without cookies or tracking', () => {
    const gtag = window.gtag as jest.Mock;
    render(<HnPromoBanner showCount={24} onOpen={jest.fn()} />);

    const dismissButton = screen.getByRole('button', {
      name: 'Dismiss Hacker News list promotion',
    });
    fireEvent.click(dismissButton);

    expect(banner()).not.toBeInTheDocument();
    expect(localStorage.getItem(HN_PROMO.storageKey)).toBe('true');
    expect(document.cookie).toBe('');
    expect(gtag).not.toHaveBeenCalled();
  });

  test('stays hidden after being dismissed', () => {
    localStorage.setItem(HN_PROMO.storageKey, 'true');
    const { container } = render(<HnPromoBanner showCount={24} onOpen={jest.fn()} />);

    expect(banner()).not.toBeInTheDocument();
    expect(container).toBeEmptyDOMElement();
  });

  test('dismisses on Escape and focuses the search input', () => {
    render(
      <div>
        <input type="search" aria-label="Search podcasts" />
        <HnPromoBanner showCount={24} onOpen={jest.fn()} />
      </div>
    );

    fireEvent.keyDown(screen.getByRole('button', { name: 'Dismiss Hacker News list promotion' }), {
      key: 'Escape',
    });

    expect(banner()).not.toBeInTheDocument();
    expect(localStorage.getItem(HN_PROMO.storageKey)).toBe('true');
    expect(screen.getByRole('searchbox')).toHaveFocus();
  });

  test('ignores Escape already handled by an open disclosure panel', () => {
    const { container } = render(
      <div>
        <input type="search" aria-label="Search podcasts" />
        <HnPromoBanner showCount={24} onOpen={jest.fn()} />
        <SleepTimerMenu choice="off" minutesLeft={0} onChoose={jest.fn()} />
      </div>
    );

    const details = container.querySelector('details') as HTMLDetailsElement;
    const summary = container.querySelector('summary') as HTMLElement;
    details.open = true;

    fireEvent.keyDown(screen.getByRole('button', { name: '15 minutes' }), { key: 'Escape' });

    expect(details.open).toBe(false);
    expect(summary).toHaveFocus();
    expect(banner()).toBeInTheDocument();
    expect(localStorage.getItem(HN_PROMO.storageKey)).toBeNull();
  });

  test('previews via ?promo=hn even after dismissal, without persisting preview dismissal', () => {
    localStorage.setItem(HN_PROMO.storageKey, 'true');
    window.history.replaceState(null, '', '/?promo=hn');

    const { unmount } = render(<HnPromoBanner showCount={24} onOpen={jest.fn()} />);
    expect(banner()).toBeInTheDocument();

    localStorage.clear();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss Hacker News list promotion' }));
    expect(banner()).not.toBeInTheDocument();
    expect(localStorage.getItem(HN_PROMO.storageKey)).toBeNull();

    unmount();
    render(<HnPromoBanner showCount={24} onOpen={jest.fn()} />);
    expect(banner()).toBeInTheDocument();
  });

  test('yields to the Black Friday promo window and ?promo=bf2026 preview', () => {
    window.history.replaceState(null, '', '/?promo=bf2026');
    const { unmount } = render(<HnPromoBanner showCount={24} onOpen={jest.fn()} />);
    expect(banner()).not.toBeInTheDocument();
    unmount();

    window.history.replaceState(null, '', '/');
    freezeClock(INSIDE_BF_WINDOW_MS);
    render(<HnPromoBanner showCount={24} onOpen={jest.fn()} />);
    expect(banner()).not.toBeInTheDocument();
  });
});
