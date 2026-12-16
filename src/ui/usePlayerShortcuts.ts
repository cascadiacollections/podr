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

/**
 * The action a key stands for, or undefined to leave the key to the page.
 * Shortcuts with a modifier (browser and screen reader commands, Shift+arrow
 * selection) are never taken.
 */
export const getShortcut = (event: KeyboardEvent): 'toggle' | 'back' | 'forward' | undefined => {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  ) {
    return undefined;
  }

  const target = event.target instanceof Element ? event.target : null;

  if (target?.closest(OWNS_KEYS)) {
    return undefined;
  }

  switch (event.key) {
    case ' ':
      // Holding Space would otherwise flip between playing and paused
      return event.repeat || target?.closest(ACTIVATED_BY_SPACE) ? undefined : 'toggle';
    case 'ArrowLeft':
      return 'back';
    case 'ArrowRight':
      return 'forward';
    default:
      return undefined;
  }
};

/**
 * Space plays or pauses, and the left and right arrows skip back and forward,
 * from anywhere on the page once an episode is loaded. Typing in the search
 * field, or using any control that has keys of its own, is left alone.
 */
export const usePlayerShortcuts = (
  audioRef: { readonly current: HTMLAudioElement | null },
  enabled: boolean
): void => {
  useEffect(() => {
    if (!enabled) {
      return undefined;
    }

    const onKeyDown = (event: KeyboardEvent): void => {
      const audio = audioRef.current;
      const shortcut = audio && hasEpisode(audio) ? getShortcut(event) : undefined;

      if (!audio || !shortcut) {
        return;
      }

      // Space would scroll the page, and the arrows scroll it sideways
      event.preventDefault();

      if (shortcut === 'toggle') {
        togglePlayback(audio);
      } else {
        seekBy(audio, shortcut === 'back' ? -SKIP_BACK_SECONDS : SKIP_FORWARD_SECONDS);
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [audioRef, enabled]);
};
