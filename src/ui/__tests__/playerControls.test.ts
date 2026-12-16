import { hasEpisode, seekBy, seekTo, togglePlayback } from '../playerControls';
import { createFakeAudio } from './fakeAudio';

describe('playerControls', () => {
  it('does nothing before an episode is loaded', () => {
    const audio = createFakeAudio();

    expect(hasEpisode(audio)).toBe(false);

    togglePlayback(audio);
    seekBy(audio, 30);

    expect(audio.play).not.toHaveBeenCalled();
    expect(audio.currentTime).toBe(0);
  });

  it('toggles between playing and paused', () => {
    const audio = createFakeAudio('https://a.example/1.mp3');

    togglePlayback(audio);
    expect(audio.paused).toBe(false);

    togglePlayback(audio);
    expect(audio.paused).toBe(true);
  });

  it('swallows a refused play()', async () => {
    const audio = createFakeAudio('https://a.example/1.mp3');
    audio.play = jest.fn(() => Promise.reject(new DOMException('blocked', 'NotAllowedError')));

    togglePlayback(audio);
    await Promise.resolve();

    expect(audio.play).toHaveBeenCalled();
  });

  it('keeps a skip within the episode', () => {
    const audio = createFakeAudio('https://a.example/1.mp3');
    audio.setDuration(100);

    seekBy(audio, -15);
    expect(audio.currentTime).toBe(0);

    seekBy(audio, 30);
    expect(audio.currentTime).toBe(30);

    seekTo(audio, 500);
    expect(audio.currentTime).toBe(100);
  });

  it('skips forward without a known length, and ignores a time that is not a number', () => {
    const audio = createFakeAudio('https://a.example/1.mp3');

    seekBy(audio, 30);
    seekBy(audio, 30);
    expect(audio.currentTime).toBe(60);

    seekTo(audio, Number.NaN);
    expect(audio.currentTime).toBe(60);
  });
});
