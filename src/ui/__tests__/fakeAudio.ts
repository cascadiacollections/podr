/**
 * An audio element whose transport works in jsdom, which implements neither
 * playback nor seeking: play() and pause() flip `paused` and fire the events a
 * browser would, and `currentTime` and `duration` are plain values.
 * jsdom's own `playbackRate` and `defaultPlaybackRate` are kept, with their
 * `ratechange` events.
 */
export interface IFakeAudio extends HTMLAudioElement {
  setDuration(seconds: number): void;
  /** The metadata arrives: the length is known and `loadedmetadata` fires */
  loadMetadata(duration: number): void;
  /** Playback reaches a time, reported by `timeupdate` as a browser does (no `seeked`) */
  playTo(seconds: number): void;
  /** Plays to the end: `timeupdate`, `pause` and `ended`, in a browser's order */
  end(): void;
  /**
   * Loads another source, as setting `src` does: the position, length and
   * ready state reset, then `emptied` and `timeupdate` fire
   */
  changeSource(src: string): void;
}

export function createFakeAudio(src?: string): IFakeAudio {
  const audio = document.createElement('audio') as IFakeAudio;
  let paused = true;
  let ended = false;
  let currentTime = 0;
  let duration = Number.NaN;
  let readyState = 0;

  if (src) {
    audio.setAttribute('src', src);
  }

  Object.defineProperty(audio, 'paused', { get: () => paused });
  Object.defineProperty(audio, 'ended', { get: () => ended });
  Object.defineProperty(audio, 'duration', { get: () => duration });
  Object.defineProperty(audio, 'readyState', { get: () => readyState });
  Object.defineProperty(audio, 'currentTime', {
    get: () => currentTime,
    set: (value: number) => {
      currentTime = value;
      audio.dispatchEvent(new Event('seeked'));
    },
  });
  audio.play = jest.fn(() => {
    paused = false;
    audio.dispatchEvent(new Event('play'));
    return Promise.resolve();
  });
  audio.pause = jest.fn(() => {
    paused = true;
    audio.dispatchEvent(new Event('pause'));
  });
  audio.setDuration = (seconds: number) => {
    duration = seconds;
    audio.dispatchEvent(new Event('durationchange'));
  };
  audio.loadMetadata = (seconds: number) => {
    readyState = 1;
    audio.setDuration(seconds);
    audio.dispatchEvent(new Event('loadedmetadata'));
  };
  audio.playTo = (seconds: number) => {
    currentTime = seconds;
    audio.dispatchEvent(new Event('timeupdate'));
  };
  audio.end = () => {
    ended = true;
    currentTime = duration;
    audio.dispatchEvent(new Event('timeupdate'));
    paused = true;
    audio.dispatchEvent(new Event('pause'));
    audio.dispatchEvent(new Event('ended'));
  };
  audio.changeSource = (next: string) => {
    ended = false;
    audio.setAttribute('src', next);
    readyState = 0;
    currentTime = 0;
    duration = Number.NaN;
    audio.dispatchEvent(new Event('emptied'));
    audio.dispatchEvent(new Event('timeupdate'));
  };

  return audio;
}
