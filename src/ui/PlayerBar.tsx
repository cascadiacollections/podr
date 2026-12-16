import { FunctionComponent, JSX, Ref } from 'preact';

import { Artwork } from './Artwork';
import { SKIP_BACK_SECONDS, SKIP_FORWARD_SECONDS } from './playerControls';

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
}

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
  <details className="player-bar__keys">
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
      </ul>
      <p className="player-bar__keys-note">Not while typing or using another control.</p>
    </div>
  </details>
);
