import { FunctionComponent, JSX, Ref, RefObject } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';

import { Artwork } from './Artwork';
import { formatSpeed } from './playbackSpeed';
import { SKIP_BACK_SECONDS, SKIP_FORWARD_SECONDS } from './playerControls';
import { episodeTitle } from './Result';
import { SleepTimerChoice } from './sleepTimer';
import { SleepTimerMenu } from './SleepTimerMenu';
import { IQueuedEpisode } from './upNext';
import { IUpNextMenuProps, UpNextMenu } from './UpNextMenu';
import { VideoPlayer } from './VideoPlayer';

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
  /** The episode uses the video transport rather than the audio transport */
  readonly isVideo?: true;
}

export interface IPlayerBarProps {
  readonly audioRef: Ref<HTMLAudioElement>;
  readonly videoRef?: RefObject<HTMLVideoElement | null>;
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
  /** The up-next queue and what its panel can do; without it the bar has no queue */
  readonly upNext?: IPlayerBarUpNext;
  /** Why the loaded episode is not playing (see useAudioHealth); empty when it is fine */
  readonly problem?: string;
  /** Loads the episode again, offered with the problem */
  readonly onRetry?: () => void;
}

export interface IPlayerBarUpNext extends IUpNextMenuProps {
  /** Plays the first queued episode, from the bar when nothing is loaded */
  readonly onPlayFirst: () => void;
}

const NO_QUEUE: ReadonlyArray<IQueuedEpisode> = [];

const ignoreSleepChoice = (): void => undefined;

/**
 * Persistent playback bar.
 *
 * The audio element is always mounted so playback survives every re-render, but
 * the bar only shows itself once something is loaded or queued - an empty
 * transport control pinned to the bottom of the page was pure noise. With
 * episodes queued and nothing loaded (after a reload, say), it shows the first
 * of them with a play button and the queue, and none of the transport. Autoplay is intentionally
 * absent: it starts on the click that chose the episode, which is also what
 * mobile browsers require.
 */
export const PlayerBar: FunctionComponent<IPlayerBarProps> = ({
  audioRef,
  videoRef,
  nowPlaying,
  speed,
  onCycleSpeed,
  speedAnnouncement = '',
  sleepChoice = 'off',
  sleepMinutesLeft = 0,
  onChooseSleep = ignoreSleepChoice,
  sleepAnnouncement = '',
  upNext,
  problem = '',
  onRetry,
}: IPlayerBarProps) => {
  const queue = upNext?.queue ?? NO_QUEUE;
  // Nothing loaded, but something queued: the bar offers the first of it
  const first = nowPlaying ? undefined : queue[0];
  const shown = nowPlaying ?? first;
  const videoEpisode = nowPlaying?.isVideo ? nowPlaying : undefined;
  const showingVideo = Boolean(videoEpisode);
  const barRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!showingVideo || !bar) {
      return undefined;
    }

    // Keep the last page controls scrollable above the card and leave room
    // when the browser scrolls a focused element into view.
    const root = bar.ownerDocument.documentElement;
    const measure = (): void =>
      root.style.setProperty('--video-player-height', `${bar.offsetHeight}px`);
    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : undefined;
    observer?.observe(bar);

    return () => {
      observer?.disconnect();
      root.style.removeProperty('--video-player-height');
    };
  }, [showingVideo]);

  return (
    <section
      ref={barRef}
      className={
        first
          ? 'player-bar player-bar--idle'
          : nowPlaying && problem && onRetry
            ? 'player-bar player-bar--problem'
            : 'player-bar'
      }
      data-video={showingVideo ? '' : undefined}
      hidden={!shown}
      aria-hidden={shown ? undefined : 'true'}
      aria-label="Episode player"
    >
      {videoRef ? <VideoPlayer videoRef={videoRef} episode={videoEpisode} /> : null}
      {shown ? (
        <Artwork
          className="player-bar__artwork"
          src={shown.artworkUrl}
          width={44}
          height={44}
          lazy={false}
        />
      ) : null}
      <div className="player-bar__text" aria-live="polite">
        <div className="player-bar__title">
          {first ? <span className="player-bar__label">Up next: </span> : null}
          {shown?.title}
        </div>
        {/* In place of the podcast's name, inside the polite region, so it is heard */}
        {nowPlaying && problem ? (
          <div className="player-bar__problem">{problem}</div>
        ) : (
          <div className="player-bar__subtitle">{shown?.podcastName}</div>
        )}
      </div>
      {nowPlaying && problem && onRetry ? (
        <button type="button" className="player-bar__retry" onClick={onRetry}>
          {/* One hidden span for the whole name: split spans are read with a gap */}
          <span aria-hidden="true">Try again</span>
          <span className="visually-hidden">Try again: {episodeTitle(nowPlaying.title)}</span>
        </button>
      ) : null}
      {first && upNext ? (
        <button type="button" className="player-bar__start" onClick={upNext.onPlayFirst}>
          <span aria-hidden="true">▶ </span>Play
          <span className="visually-hidden"> up next: {episodeTitle(first.title)}</span>
        </button>
      ) : null}
      {/* Episode media has no caption track to attach. */}
      {/* oxlint-disable-next-line jsx-a11y/media-has-caption */}
      <audio
        ref={audioRef}
        hidden={showingVideo}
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
      {upNext ? (
        <UpNextMenu
          queue={queue}
          onPlayNow={upNext.onPlayNow}
          onRemove={upNext.onRemove}
          onMove={upNext.onMove}
          onClear={upNext.onClear}
        />
      ) : null}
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
