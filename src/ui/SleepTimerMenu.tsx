import { JSX } from 'preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';

import { describeChoice, SLEEP_TIMER_CHOICES, SleepTimerChoice } from './sleepTimer';

export interface ISleepTimerMenuProps {
  readonly choice: SleepTimerChoice;
  /** Whole minutes left on a timed choice, rounded up */
  readonly minutesLeft: number;
  readonly onChoose: (choice: SleepTimerChoice) => void;
}

const HEADING_ID = 'player-bar-sleep-heading';

/**
 * The toggle's content. Its name starts "Sleep timer" and holds the visible
 * text, for speech input: "Sleep timer, off", "Sleep timer, 14 min left",
 * "Sleep timer, End of episode". On a phone the `--wide` words are only
 * hidden from sight, so the name stays the same: the moon alone when off,
 * "End" for the end of the episode.
 */
const ToggleLabel = ({
  choice,
  minutesLeft,
}: Pick<ISleepTimerMenuProps, 'choice' | 'minutesLeft'>): JSX.Element => {
  if (choice === 'off') {
    return (
      <>
        <span className="player-bar__sleep-wide">Sleep</span>
        <span className="visually-hidden"> timer, off</span>
      </>
    );
  }

  return (
    <>
      <span className="visually-hidden">Sleep timer, </span>
      {choice === 'episode' ? (
        <>
          End<span className="player-bar__sleep-wide"> of episode</span>
        </>
      ) : (
        <>
          {minutesLeft} min<span className="visually-hidden"> left</span>
        </>
      )}
    </>
  );
};

/**
 * The sleep timer's control in the player bar: a native disclosure, like the
 * Shortcuts help beside it, so it opens with Enter or Space without a script
 * of its own. It shares that disclosure's `name`, so opening one closes the
 * other. Each choice is a toggle button with the one in effect pressed.
 * Choosing closes the panel and puts focus back on the toggle; so does Escape,
 * and a press outside the panel closes it too.
 */
export const SleepTimerMenu = ({
  choice,
  minutesLeft,
  onChoose,
}: ISleepTimerMenuProps): JSX.Element => {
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

  // Escape, from the toggle or a choice, closes the panel back to the toggle.
  // Listened for on the element itself so it works from the first frame, before
  // the toggle event below has re-rendered anything.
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

  return (
    <details
      ref={detailsRef}
      className="player-bar__sleep"
      name="player-bar-panel"
      onToggle={(event: Event) => setOpen((event.currentTarget as HTMLDetailsElement).open)}
    >
      <summary
        ref={toggleRef}
        className={`player-bar__sleep-toggle${choice === 'off' ? '' : ' player-bar__sleep-toggle--on'}`}
      >
        <svg
          className="player-bar__sleep-icon"
          viewBox="0 0 24 24"
          width="16"
          height="16"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
        </svg>
        <ToggleLabel choice={choice} minutesLeft={minutesLeft} />
      </summary>
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a labelled set of buttons, not a form */}
      <div className="player-bar__sleep-panel" role="group" aria-labelledby={HEADING_ID}>
        <p className="player-bar__keys-heading" id={HEADING_ID}>
          Sleep timer
        </p>
        <ul className="player-bar__sleep-list">
          {SLEEP_TIMER_CHOICES.map((option: SleepTimerChoice) => (
            <li key={String(option)}>
              <button
                type="button"
                className="player-bar__sleep-option"
                aria-pressed={option === choice ? 'true' : 'false'}
                onClick={() => {
                  onChoose(option);
                  close(true);
                }}
              >
                {/* "Off" alone says nothing about what it turns off */}
                {option === 'off' ? <span className="visually-hidden">Sleep timer </span> : null}
                {describeChoice(option)}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
};
