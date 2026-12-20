import { JSX, RefObject } from 'preact';
import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks';

import type { INowPlaying } from './PlayerBar';
import { togglePlayback } from './playerControls';
import { episodeTitle, formatClock } from './Result';
import { getVideoPictureInPicture, PICTURE_IN_PICTURE_EVENTS } from './videoPictureInPicture';

const PIP_ERROR = 'Picture-in-picture couldn’t be changed. You can still use the in-app player.';

const VIDEO_EVENTS = [
  'play',
  'pause',
  'ended',
  'timeupdate',
  'seeked',
  'durationchange',
  'loadedmetadata',
  'resize',
  'emptied',
  ...PICTURE_IN_PICTURE_EVENTS,
] as const;

const INITIAL_STATE = {
  playing: false,
  position: '',
  pipAvailable: false,
  pipReady: false,
  pipActive: false,
};

/** The video never moves or gains a new source when the controls change. */
export const VideoPlayer = ({
  videoRef,
  episode,
}: {
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  readonly episode?: INowPlaying;
}): JSX.Element => {
  const screenId = useId();
  const [minimized, setMinimized] = useState(false);
  const [state, setState] = useState(INITIAL_STATE);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const requestRef = useRef<Promise<void> | undefined>(undefined);

  useLayoutEffect(() => {
    const video = videoRef.current;
    if (!episode || !video) {
      setMinimized(false);
      setState(INITIAL_STATE);
      return undefined;
    }

    setMessage('');
    setPending(false);

    const sync = (): void => {
      const pip = getVideoPictureInPicture(video);
      const time = formatClock(video.currentTime);
      const position =
        Number.isFinite(video.duration) && video.duration > 0
          ? `${time} / ${formatClock(video.duration)}`
          : time;
      const playing = !video.paused && !video.ended;
      const pipReady = video.readyState > 0 && video.videoWidth > 0;
      setState(previous =>
        previous.playing === playing &&
        previous.position === position &&
        previous.pipAvailable === Boolean(pip) &&
        previous.pipActive === Boolean(pip?.active) &&
        previous.pipReady === pipReady
          ? previous
          : {
              playing,
              position,
              pipAvailable: Boolean(pip),
              pipReady,
              pipActive: Boolean(pip?.active),
            }
      );
    };

    sync();
    for (const event of VIDEO_EVENTS) {
      video.addEventListener(event, sync);
    }

    return () => {
      requestRef.current = undefined;
      for (const event of VIDEO_EVENTS) {
        video.removeEventListener(event, sync);
      }
    };
  }, [episode, videoRef]);

  const togglePiP = (): void => {
    const video = videoRef.current;
    if (!video || requestRef.current) {
      return;
    }
    const pip = getVideoPictureInPicture(video);
    if (!pip) {
      setMessage(PIP_ERROR);
      return;
    }
    if (!pip.active && (video.readyState === 0 || video.videoWidth === 0)) {
      return;
    }

    setMessage('');
    // Call from the click, before any await: entering requires user activation.
    const request = pip.active ? pip.exit() : pip.enter();
    requestRef.current = request;
    setPending(true);
    void request.then(
      () => {
        if (requestRef.current === request) {
          requestRef.current = undefined;
          setPending(false);
          const active = Boolean(getVideoPictureInPicture(video)?.active);
          setState(previous => ({ ...previous, pipActive: active }));
        }
      },
      () => {
        if (requestRef.current === request) {
          requestRef.current = undefined;
          setPending(false);
          setMessage(PIP_ERROR);
        }
      }
    );
  };

  return (
    <div className="video-player" hidden={!episode}>
      {/* The enclosure contract does not provide caption tracks. Native controls
          retain fullscreen and any captions carried by the media itself. */}
      {/* oxlint-disable-next-line jsx-a11y/media-has-caption */}
      <video
        id={screenId}
        ref={videoRef}
        className="video-player__screen"
        data-minimized={minimized ? '' : undefined}
        aria-hidden={minimized ? 'true' : undefined}
        aria-label={episode ? `Video player for ${episodeTitle(episode.title)}` : 'Video player'}
        controls={Boolean(episode) && !minimized}
        playsInline
        preload="none"
      />
      {episode ? (
        <>
          <div className="video-player__toolbar">
            <button
              type="button"
              className="video-player__button"
              aria-expanded={!minimized}
              aria-controls={screenId}
              onClick={() => setMinimized(value => !value)}
            >
              {minimized ? 'Expand video' : 'Minimize video'}
            </button>
            {minimized ? (
              <>
                <button
                  type="button"
                  className="video-player__button"
                  onClick={() => {
                    const video = videoRef.current;
                    if (video) {
                      togglePlayback(video);
                    }
                  }}
                >
                  {state.playing ? 'Pause' : 'Play'} video
                </button>
                <span className="video-player__time">{state.position}</span>
              </>
            ) : null}
            {state.pipAvailable ? (
              <button
                type="button"
                className="video-player__button"
                aria-pressed={state.pipActive}
                aria-disabled={pending || (!state.pipReady && !state.pipActive)}
                onClick={togglePiP}
              >
                Picture-in-picture
              </button>
            ) : null}
          </div>
          {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- live region, not an <output> result */}
          <p className="video-player__message" role="status">
            {message}
          </p>
        </>
      ) : null}
    </div>
  );
};
