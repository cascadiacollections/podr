import { FunctionComponent, JSX, Ref } from 'preact';

import { Artwork } from './Artwork';
import { formatSpeed } from './playbackSpeed';
import { SKIP_BACK_SECONDS, SKIP_FORWARD_SECONDS } from './playerControls';
import { SleepTimerChoice } from './sleepTimer';
import { SleepTimerMenu } from './SleepTimerMenu';

/**
 * The episode currently loaded into the player
 */
export interface INowPlaying {
  /**
   * Identifies the episode so the list can highlight the row being played.
   * Unique only within its feed, so always compare it together with feedUrl.
   */
  readonly guid: string;
  /** The podcast the episode belongs to */
  readonly feedUrl: string;
  readonly title: string;
  readonly podcastName: string;
  readonly artworkUrl: string;
  /** A larger copy of the artwork for the lock screen, where the podcast has one */
  readonly largeArtworkUrl?: string;
}

export interface IPlayerBarProps {
  readonly audioRef: Ref<HTMLAudioElement>;
  /** Undefined until the listener picks an episode */
  readonly nowPlaying?: INowPlaying;
  /** The playback speed, 1 for normal */
  readonly speed: number;
  /** Moves to the next speed */
  readonly onCycleSpeed: () => void;
  /** Said by a status region after the speed changes; empty until then */
  readonly speedAnnouncement?: string;
  /** The sleep timer's choice: off, minutes, or the end of the episode */
  readonly sleepChoice?: SleepTimerChoice;
  /** Whole minutes left on a timed sleep, rounded up */
  readonly sleepMinutesLeft?: number;
  readonly onChooseSleep?: (choice: SleepTimerChoice) => void;
  /** Said by a status region after the sleep timer is set, cleared or ends */
  readonly sleepAnnouncement?: string;
}

const ignoreSleepChoice = (): void => undefined;

/**
 * Persistent playback bar.
 *
 * The audio element is always mounted so playback survives every re-render, but
 * the bar only shows itself once something is loaded - an empty transport control
 * pinned to the bottom of the page was pure noise. Autoplay is intentionally
 * absent: it starts on the click that chose the episode, which is also what
 * mobile browsers require.
 */
export const PlayerBar: FunctionComponent<IPlayerBarProps> = ({
  audioRef,
  nowPlaying,
  speed,
  onCycleSpeed,
  speedAnnouncement = '',
  sleepChoice = 'off',
  sleepMinutesLeft = 0,
  onChooseSleep = ignoreSleepChoice,
  sleepAnnouncement = '',
}: IPlayerBarProps) => {
  return (
    <section
      className="player-bar"
      hidden={!nowPlaying}
      aria-hidden={nowPlaying ? undefined : 'true'}
      aria-label="Episode player"
    >
      {nowPlaying ? (
        <Artwork
          className="player-bar__artwork"
          src={nowPlaying.artworkUrl}
          width={44}
          height={44}
          lazy={false}
        />
      ) : null}
      <div className="player-bar__text" aria-live="polite">
        <div className="player-bar__title">{nowPlaying?.title}</div>
        <div className="player-bar__subtitle">{nowPlaying?.podcastName}</div>
      </div>
      {/* Episode media has no caption track to attach. */}
      {/* oxlint-disable-next-line jsx-a11y/media-has-caption */}
      <audio
        ref={audioRef}
        controls
        preload="none"
        aria-label={nowPlaying ? `Player for ${nowPlaying.title}` : 'Episode player'}
      />
      {/* Its name says what it is and the speed now: "Playback speed 1.5 times".
          The visible "1.5×" is part of that name, for speech input. */}
      <button type="button" className="player-bar__speed" onClick={onCycleSpeed}>
        <span className="visually-hidden">Playback speed </span>
        {formatSpeed(speed)}
        <span aria-hidden="true">×</span>
        <span className="visually-hidden"> times</span>
      </button>
      {/* A focused button's new name is not reliably read out, and the < and >
          keys change the speed with focus elsewhere */}
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- live region, not an <output> result */}
      <p className="visually-hidden" role="status">
        {speedAnnouncement}
      </p>
      <SleepTimerMenu
        choice={sleepChoice}
        minutesLeft={sleepMinutesLeft}
        onChoose={onChooseSleep}
      />
      {/* Its own region, so a speed change and the timer ending cannot talk over each other */}
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- live region, not an <output> result */}
      <p className="visually-hidden" role="status">
        {sleepAnnouncement}
      </p>
      <PlayerShortcutsHelp />
    </section>
  );
};

/**
 * Lists the player's keyboard shortcuts (see usePlayerShortcuts). A native
 * disclosure, so it opens with Enter or Space and needs no script of its own.
 * Hidden on touch screens, which have no keyboard to use them with.
 */
const PlayerShortcutsHelp = (): JSX.Element => (
  // Shares a name with the sleep timer's disclosure, so only one is open at a time
  <details className="player-bar__keys" name="player-bar-panel">
    <summary className="player-bar__keys-toggle">
      Shortcuts<span className="visually-hidden"> for the keyboard</span>
    </summary>
    <div className="player-bar__keys-panel">
      <p className="player-bar__keys-heading">Keyboard shortcuts</p>
      <ul className="player-bar__keys-list">
        <li>
          <kbd>Space</kbd> Play or pause
        </li>
        <li>
          <kbd>
            <span aria-hidden="true">←</span>
            <span className="visually-hidden">Left arrow</span>
          </kbd>{' '}
          Back {SKIP_BACK_SECONDS} seconds
        </li>
        <li>
          <kbd>
            <span aria-hidden="true">→</span>
            <span className="visually-hidden">Right arrow</span>
          </kbd>{' '}
          Forward {SKIP_FORWARD_SECONDS} seconds
        </li>
        <li>
          <kbd>
            <span aria-hidden="true">&lt;</span>
            <span className="visually-hidden">Less than</span>
          </kbd>{' '}
          Slower
        </li>
        <li>
          <kbd>
            <span aria-hidden="true">&gt;</span>
            <span className="visually-hidden">Greater than</span>
          </kbd>{' '}
          Faster
        </li>
      </ul>
      <p className="player-bar__keys-note">Not while typing or using another control.</p>
    </div>
  </details>
);
