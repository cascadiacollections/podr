import { JSX } from 'preact';
import { useCallback, useEffect, useState } from 'preact/hooks';

import { readStoredJson, writeStoredJson } from '../utils/storage';
import { isBlackFridayPromoPreview, isWithinBlackFridayPromo } from './blackFridayPromo';

/** Show count displayed on the promo banner without eagerly bundling the dataset. */
export const HN_CURATED_SHOW_COUNT = 24;

export const HN_PROMO = {
  id: 'hn',
  previewParam: 'promo',
  previewValue: 'hn',
  storageKey: 'podr_promo_hn_dismissed',
} as const;

export function isHnPromoPreview(search: string): boolean {
  return new URLSearchParams(search).get(HN_PROMO.previewParam) === HN_PROMO.previewValue;
}

export function isHnPromoDismissed(): boolean {
  return readStoredJson<boolean>(HN_PROMO.storageKey, false) === true;
}

export function dismissHnPromo(): void {
  writeStoredJson(HN_PROMO.storageKey, true);
}

export interface IHnPromoBannerProps {
  readonly showCount: number;
  readonly onOpen: () => void;
}

/**
 * Special promo callout for the Hacker News 2026 curated podcast list
 * (Ask HN #50876124). Dismisses to localStorage without cookies or tracking,
 * and previews via `?promo=hn` even after dismissal. Yields to the seasonal
 * Black Friday banner when that window or `?promo=bf2026` preview is active.
 */
export function HnPromoBanner({ showCount, onOpen }: IHnPromoBannerProps): JSX.Element | null {
  const [dismissed, setDismissed] = useState(false);
  const [inSeasonalWindow] = useState(() => isWithinBlackFridayPromo(new Date()));
  const search = window.location.search;
  const preview = isHnPromoPreview(search);
  const yieldedToSeasonal = !preview && (isBlackFridayPromoPreview(search) || inSeasonalWindow);
  const hiddenByStorage = !preview && !yieldedToSeasonal && isHnPromoDismissed();
  const visible = !dismissed && !yieldedToSeasonal && !hiddenByStorage;

  const dismiss = useCallback((): void => {
    if (!preview) {
      dismissHnPromo();
    }
    setDismissed(true);
    // The control is about to unmount; leave the keyboard on the search field.
    document.querySelector<HTMLElement>('input[type="search"]')?.focus();
  }, [preview]);

  const handleOpen = useCallback(
    (event: MouseEvent): void => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      event.preventDefault();
      onOpen();
    },
    [onOpen]
  );

  useEffect(() => {
    if (!visible) {
      return undefined;
    }

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.key !== 'Escape') {
        return;
      }

      event.preventDefault();
      dismiss();
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [visible, dismiss]);

  if (!visible) {
    return null;
  }

  return (
    <section className="promo-banner hn-promo" aria-label="Hacker News best podcasts of 2026">
      <span className="hn-badge hn-promo__badge" aria-hidden="true">
        Y
      </span>
      <p className="promo-banner__copy">
        <strong className="promo-banner__lead">Best Podcasts of 2026 from Hacker News.</strong>{' '}
        {showCount} community-voted shows from Ask HN #50876124, ready to listen in your browser.
      </p>
      <div className="hn-promo__actions">
        <a href="/?collection=hn" className="hn-promo__cta" onClick={handleOpen}>
          Browse list <span aria-hidden="true">→</span>
        </a>
        <button
          type="button"
          className="promo-banner__dismiss"
          onClick={dismiss}
          aria-label="Dismiss Hacker News list promotion"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
    </section>
  );
}
