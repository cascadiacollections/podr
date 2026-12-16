/**
 * An audio element whose transport works in jsdom, which implements neither
 * playback nor seeking: play() and pause() flip `paused` and fire the events a
 * browser would, and `currentTime` and `duration` are plain values.
 */
export interface IFakeAudio extends HTMLAudioElement {
  setDuration(seconds: number): void;
}

export function createFakeAudio(src?: string): IFakeAudio {
  const audio = document.createElement('audio') as IFakeAudio;
  let paused = true;
  let currentTime = 0;
  let duration = Number.NaN;

  if (src) {
    audio.setAttribute('src', src);
  }

  Object.defineProperty(audio, 'paused', { get: () => paused });
  Object.defineProperty(audio, 'duration', { get: () => duration });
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

  return audio;
}
