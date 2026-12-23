import { useEffect } from 'preact/hooks';

import {
  hasEpisode,
  SKIP_BACK_SECONDS,
  SKIP_FORWARD_SECONDS,
  seekBy,
  togglePlayback,
} from './playerControls';

/**
 * Where a key belongs to the focused control: typing, a native media control,
 * or a widget that moves with the arrow keys. Every shortcut stands aside here.
 */
const OWNS_KEYS = [
  'input',
  'textarea',
  'select',
  'audio',
  'video',
  '[contenteditable]:not([contenteditable="false"])',
  '[role="textbox"]',
  '[role="searchbox"]',
  '[role="combobox"]',
  '[role="spinbutton"]',
  '[role="slider"]',
  '[role="listbox"]',
  '[role="menu"]',
  '[role="menubar"]',
  '[role="radiogroup"]',
  '[role="tablist"]',
  '[role="tree"]',
  '[role="grid"]',
].join(', ');

/** Controls that Space activates. Space there keeps meaning "press this". */
const ACTIVATED_BY_SPACE = [
  'button',
  'a[href]',
  'summary',
  '[role="button"]',
  '[role="link"]',
  '[role="checkbox"]',
  '[role="switch"]',
  '[role="menuitem"]',
  '[role="tab"]',
  '[role="option"]',
  '[role="radio"]',
].join(', ');

export type PlayerShortcut = 'toggle' | 'back' | 'forward' | 'slower' | 'faster';

/**
 * `<` and `>` change the speed, as on YouTube. They are matched by the
 * character typed, so Shift is allowed for them alone: US keyboards type
 * them with Shift and the comma and period keys, and German ones type `<`
 * without it.
 */
const isSpeedKey = (key: string): boolean => key === '<' || key === '>';

/**
 * The action a key stands for, or undefined to leave the key to the page.
 * Shortcuts with a modifier (browser and screen reader commands, Shift+arrow
 * selection) are never taken, except the Shift that types `<` and `>`.
 */
export const getShortcut = (event: KeyboardEvent): PlayerShortcut | undefined => {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    (event.shiftKey && !isSpeedKey(event.key))
  ) {
    return undefined;
  }

  const target = event.target instanceof Element ? event.target : null;

  if (target?.closest(OWNS_KEYS)) {
    return undefined;
  }

  switch (event.key) {
    case ' ':
      return target?.closest(ACTIVATED_BY_SPACE) ? undefined : 'toggle';
    case 'ArrowLeft':
      return 'back';
    case 'ArrowRight':
      return 'forward';
    case '<':
      return 'slower';
    case '>':
      return 'faster';
    default:
      return undefined;
  }
};

/**
 * Space plays or pauses, the left and right arrows skip back and forward, and
 * `<` and `>` slow down and speed up, from anywhere on the page once an episode
 * is loaded. Typing in the search field, or using any control that has keys of
 * its own, is left alone.
 * @param onSpeedStep - Moves the speed one step down (-1) or up (1); without
 *   it, `<` and `>` are left to the page
 */
export const usePlayerShortcuts = (
  audioRef: { readonly current: HTMLMediaElement | null },
  enabled: boolean,
  onSpeedStep?: (direction: 1 | -1) => void
): void => {
  useEffect(() => {
    if (!enabled) {
      return undefined;
    }

    const onKeyDown = (event: KeyboardEvent): void => {
      const audio = audioRef.current;
      const shortcut = audio && hasEpisode(audio) ? getShortcut(event) : undefined;
      const isSpeed = shortcut === 'slower' || shortcut === 'faster';

      if (!audio || !shortcut || (isSpeed && !onSpeedStep)) {
        return;
      }

      // Space would scroll the page, and the arrows scroll it sideways
      event.preventDefault();

      if (shortcut === 'toggle') {
        // Keep blocking scroll while Space is held, without toggling again.
        if (!event.repeat) {
          togglePlayback(audio);
        }
      } else if (isSpeed) {
        onSpeedStep?.(shortcut === 'faster' ? 1 : -1);
      } else {
        seekBy(audio, shortcut === 'back' ? -SKIP_BACK_SECONDS : SKIP_FORWARD_SECONDS);
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [audioRef, enabled, onSpeedStep]);
};
