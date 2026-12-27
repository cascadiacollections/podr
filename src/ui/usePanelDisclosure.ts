import { useCallback, useLayoutEffect, useRef } from 'preact/hooks';

export interface IPanelDisclosure {
  readonly detailsRef: { current: HTMLDetailsElement | null };
  readonly toggleRef: { current: HTMLElement | null };
  /** Closes the panel, and puts focus back on its toggle when asked */
  readonly close: (returnFocus: boolean) => void;
}

/**
 * What the player bar's `<details>` panels (the sleep timer, up next) do
 * beyond a native disclosure: Escape, from the toggle or anything in the
 * panel, closes it back to the toggle, and a press outside closes it.
 */
export const usePanelDisclosure = (): IPanelDisclosure => {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const toggleRef = useRef<HTMLElement>(null);

  const close = useCallback((returnFocus: boolean): void => {
    const details = detailsRef.current;

    if (details?.open) {
      details.open = false;
    }

    if (returnFocus) {
      toggleRef.current?.focus();
    }
  }, []);

  // Read the native state directly, even before the queued toggle event.
  useLayoutEffect(() => {
    const details = detailsRef.current;

    if (!details) {
      return undefined;
    }

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.defaultPrevented && details.open) {
        event.preventDefault();
        close(true);
      }
    };

    const onPointerDown = (event: Event): void => {
      if (details.open && event.target instanceof Node && !details.contains(event.target)) {
        close(false);
      }
    };

    details.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);

    return () => {
      details.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [close]);

  return { detailsRef, toggleRef, close };
};
