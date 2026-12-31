/**
 * An episode that never starts says so. A source that neither plays nor
 * errors (a host that accepts the connection and sends nothing, a captive
 * portal) used to leave the player spinning with no word to the listener; an
 * error was not shown at all. Nothing here restarts playback on its own: the
 * listener chooses to try again.
 */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/preact';
import { createRef } from 'preact';

import { INowPlaying, PlayerBar } from '../PlayerBar';
import {
  AUDIO_STALL_TIMEOUT_MS,
  NETWORK_MESSAGE,
  STALL_MESSAGE,
  UNPLAYABLE_MESSAGE,
  useAudioHealth,
} from '../useAudioHealth';
import { createFakeAudio, IFakeAudio } from './fakeAudio';

function setup(): { audio: IFakeAudio; result: { current: ReturnType<typeof useAudioHealth> } } {
  const audio = createFakeAudio('https://cdn.example.com/ep.mp3');
  // As a browser does: back to the start with nothing loaded, then emptied
  audio.load = jest.fn(() => audio.changeSource(audio.getAttribute('src') ?? ''));
  const ref = { current: audio as HTMLAudioElement };
  const { result } = renderHook(() => useAudioHealth(ref, undefined));
  return { audio, result };
}

function failWith(audio: IFakeAudio, code: number): void {
  Object.defineProperty(audio, 'error', { configurable: true, value: { code } });
  audio.dispatchEvent(new Event('error'));
}

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('useAudioHealth', () => {
  test('a source that never starts playing reports a stall after the timeout', () => {
    const { audio, result } = setup();

    act(() => {
      void audio.play();
      jest.advanceTimersByTime(AUDIO_STALL_TIMEOUT_MS - 1);
    });
    expect(result.current.problem).toBe('');

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(result.current.problem).toBe(STALL_MESSAGE);
  });

  test('a stall mid-episode is reported too, and clears once playback resumes', () => {
    const { audio, result } = setup();

    act(() => {
      void audio.play();
      audio.dispatchEvent(new Event('playing'));
      jest.advanceTimersByTime(AUDIO_STALL_TIMEOUT_MS * 2);
    });
    expect(result.current.problem).toBe('');

    act(() => {
      audio.dispatchEvent(new Event('waiting'));
      jest.advanceTimersByTime(AUDIO_STALL_TIMEOUT_MS);
    });
    expect(result.current.problem).toBe(STALL_MESSAGE);

    act(() => {
      audio.dispatchEvent(new Event('playing'));
    });
    expect(result.current.problem).toBe('');
  });

  test('pausing while it loads is not a stall', () => {
    const { audio, result } = setup();

    act(() => {
      void audio.play();
      audio.pause();
      jest.advanceTimersByTime(AUDIO_STALL_TIMEOUT_MS * 2);
    });

    expect(result.current.problem).toBe('');
  });

  test('a network error and an unplayable file each say what happened, without the address', () => {
    const { audio, result } = setup();

    act(() => failWith(audio, 2));
    expect(result.current.problem).toBe(NETWORK_MESSAGE);

    act(() => failWith(audio, 4));
    expect(result.current.problem).toBe(UNPLAYABLE_MESSAGE);
    expect(result.current.problem).not.toContain('cdn.example.com');
  });

  test('another episode clears the problem', () => {
    const { audio, result } = setup();

    act(() => failWith(audio, 2));
    act(() => audio.changeSource('https://cdn.example.com/other.mp3'));

    expect(result.current.problem).toBe('');
  });

  test('trying again reloads the same episode and picks up where it stopped', () => {
    const { audio, result } = setup();
    audio.playTo(120);

    act(() => failWith(audio, 2));
    act(() => result.current.retry());

    expect(audio.load).toHaveBeenCalledTimes(1);
    expect(audio.play).toHaveBeenCalled();
    expect(result.current.problem).toBe('');

    act(() => audio.loadMetadata(3600));
    expect(audio.currentTime).toBe(120);
  });

  test('trying again while the host is still down keeps the place for the next try', () => {
    const { audio, result } = setup();
    act(() => audio.loadMetadata(3600));
    audio.playTo(1500);

    act(() => failWith(audio, 2));
    act(() => result.current.retry());
    // The reload fails before any metadata: the element is back at 0
    act(() => failWith(audio, 2));
    expect(audio.currentTime).toBe(0);

    act(() => result.current.retry());
    act(() => audio.loadMetadata(3600));

    expect(audio.currentTime).toBe(1500);
  });

  test('a try that never loaded does not move the episode chosen next', () => {
    const { audio, result } = setup();
    act(() => audio.loadMetadata(3600));
    audio.playTo(1500);

    act(() => failWith(audio, 2));
    act(() => result.current.retry());
    act(() => failWith(audio, 2));

    act(() => audio.changeSource('https://cdn.example.com/other.mp3'));
    act(() => audio.loadMetadata(1800));

    expect(audio.currentTime).toBe(0);
  });

  test('a pending retry does not seek a different episode with the same enclosure URL', async () => {
    const src = 'https://cdn.example.com/ep.mp3';
    const audio = createFakeAudio(src);
    audio.load = jest.fn(() => audio.changeSource(src));
    const ref = { current: audio };
    const first: INowPlaying = {
      guid: 'first',
      feedUrl: 'https://feeds.example.com/show.xml',
      title: 'First episode',
      podcastName: 'The Show',
      artworkUrl: '',
    };
    const { result, rerender } = renderHook(
      ({ episode }: { episode: INowPlaying }) => useAudioHealth(ref, episode),
      { initialProps: { episode: first } }
    );

    await act(() => {
      audio.loadMetadata(3600);
      audio.playTo(1500);
      failWith(audio, 2);
      result.current.retry();
    });

    await act(() => audio.changeSource(src));
    rerender({ episode: { ...first, guid: 'second', title: 'Second episode' } });
    await act(() => audio.loadMetadata(3600));

    expect(audio.currentTime).toBe(0);
  });

  test('nothing restarts on its own after a failure', () => {
    const { audio } = setup();

    act(() => {
      failWith(audio, 2);
      jest.advanceTimersByTime(AUDIO_STALL_TIMEOUT_MS * 4);
    });

    expect(audio.load).not.toHaveBeenCalled();
    expect(audio.play).not.toHaveBeenCalled();
  });

  test('switching transports after play() already fired still reports a stall', () => {
    const audio = createFakeAudio('https://cdn.example.com/ep.mp3');
    const video = createFakeAudio('https://cdn.example.com/ep.mp4');
    const audioRef = { current: audio as HTMLMediaElement };
    const videoRef = { current: video as HTMLMediaElement };

    const { result, rerender } = renderHook(
      ({ ref }: { ref: { readonly current: HTMLMediaElement | null } }) =>
        useAudioHealth(ref, undefined),
      { initialProps: { ref: audioRef } }
    );

    // Mirrors loadEpisode(): video.play() runs in the click handler before the
    // re-render that swaps mediaRef from audioRef to videoRef.
    act(() => {
      void video.play();
    });
    rerender({ ref: videoRef });

    act(() => {
      jest.advanceTimersByTime(AUDIO_STALL_TIMEOUT_MS - 1);
    });
    expect(result.current.problem).toBe('');

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(result.current.problem).toBe(STALL_MESSAGE);
  });

  test('switching transports to a media element that already errored reports the error', () => {
    const audio = createFakeAudio('https://cdn.example.com/ep.mp3');
    const video = createFakeAudio('https://cdn.example.com/ep.mp4');
    const audioRef = { current: audio as HTMLMediaElement };
    const videoRef = { current: video as HTMLMediaElement };

    const { result, rerender } = renderHook(
      ({ ref }: { ref: { readonly current: HTMLMediaElement | null } }) =>
        useAudioHealth(ref, undefined),
      { initialProps: { ref: audioRef } }
    );

    act(() => failWith(video, 2));
    rerender({ ref: videoRef });

    expect(result.current.problem).toBe(NETWORK_MESSAGE);
  });

  test('switching transports clears a pending retry metadata listener on the old element', () => {
    const audio = createFakeAudio('https://cdn.example.com/ep.mp3');
    audio.load = jest.fn(() => audio.changeSource(audio.getAttribute('src') ?? ''));
    const video = createFakeAudio('https://cdn.example.com/ep.mp4');
    const audioRef = { current: audio as HTMLMediaElement };
    const videoRef = { current: video as HTMLMediaElement };

    const { result, rerender } = renderHook(
      ({ ref }: { ref: { readonly current: HTMLMediaElement | null } }) =>
        useAudioHealth(ref, undefined),
      { initialProps: { ref: audioRef } }
    );

    act(() => audio.loadMetadata(3600));
    audio.playTo(600);
    act(() => failWith(audio, 2));
    act(() => result.current.retry());

    // Switch to video before the retried audio metadata arrives.
    rerender({ ref: videoRef });

    act(() => audio.loadMetadata(3600));
    expect(audio.currentTime).toBe(0);
  });
});

describe('PlayerBar with a problem', () => {
  test('shows the problem and a button to try again', () => {
    const onRetry = jest.fn();

    render(
      <PlayerBar
        audioRef={createRef<HTMLAudioElement>()}
        speed={1}
        onCycleSpeed={() => undefined}
        nowPlaying={{
          guid: 'g',
          feedUrl: 'https://example.com/rss',
          title: 'The Fire',
          podcastName: 'History',
          artworkUrl: '',
        }}
        problem={STALL_MESSAGE}
        onRetry={onRetry}
      />
    );

    expect(screen.getByText(STALL_MESSAGE)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again: The Fire' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
