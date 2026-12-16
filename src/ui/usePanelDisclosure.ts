import { useCallback, useEffect, useRef, useState } from 'preact/hooks';

export interface IPanelDisclosure {
  readonly detailsRef: { current: HTMLDetailsElement | null };
  readonly toggleRef: { current: HTMLElement | null };
  /** Whether the panel is open, as the last `toggle` event said */
  readonly open: boolean;
  /** For the details element's `onToggle` */
  readonly onToggle: (event: Event) => void;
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
  const [open, setOpen] = useState(false);

  const close = useCallback((returnFocus: boolean): void => {
    const details = detailsRef.current;

    if (details?.open) {
      details.open = false;
    }

    if (returnFocus) {
      toggleRef.current?.focus();
    }
  }, []);

  const onToggle = useCallback((event: Event): void => {
    setOpen((event.currentTarget as HTMLDetailsElement).open);
  }, []);

  // Listened for on the element itself so it works from the first frame,
  // before the toggle event has re-rendered anything
  useEffect(() => {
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

    details.addEventListener('keydown', onKeyDown);

    return () => details.removeEventListener('keydown', onKeyDown);
  }, [close]);

  // While it is open, a press anywhere else closes it
  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const onPointerDown = (event: Event): void => {
      const details = detailsRef.current;

      if (details && event.target instanceof Node && !details.contains(event.target)) {
        details.open = false;
      }
    };

    document.addEventListener('pointerdown', onPointerDown);

    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  return { detailsRef, toggleRef, open, onToggle, close };
};
