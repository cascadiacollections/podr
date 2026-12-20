import { act, fireEvent, render, screen, within } from '@testing-library/preact';

import { APP_CONFIG } from '../../utils/AppContext';
import { getFeedUrl } from '../../utils/helpers';
import { App } from '../AppFunctional';
import { episodeKey, readResumePosition, RESUME_POSITIONS_KEY } from '../resumePositions';
import { UP_NEXT_KEY } from '../upNext';

jest.mock('../../utils/analytics', () => ({ trackEvent: jest.fn() }));

const FEED = 'https://feeds.example/video.xml';
const AUDIO = 'https://cdn.example/audio.mp4';
const VIDEO = 'https://cdn.example/video?id=7';

const fixture = {
  status: 'ok',
  feed: { title: 'Mixed-media show' },
  items: [
    {
      guid: 'a',
      title: 'Audio episode',
      enclosure: { link: AUDIO, type: 'audio/mp4', duration: 600 },
    },
    {
      guid: 'v',
      title: 'Video episode',
      enclosure: { link: VIDEO, type: 'video/mp4', duration: 600 },
    },
  ],
};

/** jsdom stores the src, time and rate; mock only the transport and its events. */
const mockTransport = (media: HTMLMediaElement) => {
  let paused = true;
  let ended = false;
  let readyState = 0;
  Object.defineProperties(media, {
    paused: { get: () => paused },
    ended: { get: () => ended },
    readyState: { get: () => readyState },
    duration: { get: () => (readyState > 0 ? 600 : Number.NaN) },
  });
  const play = jest.spyOn(media, 'play').mockImplementation(async () => {
    paused = false;
    ended = false;
    media.dispatchEvent(new Event('play'));
  });
  const pause = jest.spyOn(media, 'pause').mockImplementation(() => {
    paused = true;
    media.dispatchEvent(new Event('pause'));
  });
  const load = jest.spyOn(media, 'load').mockImplementation(() => {
    readyState = 0;
    media.currentTime = 0;
    media.dispatchEvent(new Event('emptied'));
  });
  const metadata = (): void => {
    readyState = 1;
    media.dispatchEvent(new Event('loadedmetadata'));
  };
  const end = (): void => {
    paused = true;
    ended = true;
    media.currentTime = media.duration;
    media.dispatchEvent(new Event('timeupdate'));
    media.dispatchEvent(new Event('pause'));
    media.dispatchEvent(new Event('ended'));
  };
  return { play, pause, load, metadata, end };
};

beforeEach(() => localStorage.clear());
afterEach(() => {
  jest.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'mediaSession');
  Reflect.deleteProperty(globalThis, 'fetch');
});

it('switches a mixed queue and directs video progress, speed and Media Session to the active element', async () => {
  // jsdom has no network-backed media. Only the local feed contract is mocked.
  globalThis.fetch = jest.fn(async (input: string) => {
    if (input === getFeedUrl(FEED)) {
      return { ok: true, json: async () => fixture };
    }
    if (
      input === '/top-podcasts.json' ||
      input.startsWith(`${APP_CONFIG.API_BASE_URL}/?q=toppodcasts`)
    ) {
      return { ok: true, json: async () => ({ feed: { entry: [] } }) };
    }
    throw new Error('Unexpected fixture request');
  }) as jest.Mock;
  window.history.replaceState(null, '', `/?feed=${encodeURIComponent(FEED)}`);
  localStorage.setItem(RESUME_POSITIONS_KEY, JSON.stringify([[episodeKey(FEED, 'v'), 95]]));

  const actions = new Map<MediaSessionAction, MediaSessionActionHandler>();
  const session = {
    metadata: null,
    playbackState: 'none',
    setPositionState: jest.fn(),
    setActionHandler: (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      if (handler) actions.set(action, handler);
      else actions.delete(action);
    },
  };
  Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: session });
  const { container } = render(<App />);
  const audio = container.querySelector('audio') as HTMLAudioElement;
  const video = container.querySelector('video') as HTMLVideoElement;
  const audioTransport = mockTransport(audio);
  const videoTransport = mockTransport(video);
  const playAudio = await screen.findByRole('button', { name: 'Play Audio episode' });
  const playVideo = screen.getByRole('button', { name: 'Play Video episode' });
  expect(playVideo).toHaveAccessibleDescription(/Video/);
  expect(audioTransport.play).not.toHaveBeenCalled();
  expect(videoTransport.play).not.toHaveBeenCalled();

  fireEvent.click(playAudio);
  await act(audioTransport.metadata);
  const bar = screen.getByRole('region', { name: 'Episode player' });
  expect(audio).toBeVisible();
  expect(audio).toHaveAttribute('src', AUDIO);
  expect(video).not.toHaveAttribute('src');
  expect(video).not.toBeVisible();
  expect(within(bar).queryByRole('button', { name: 'Minimize video' })).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Queue options for Video episode' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add to queue: Video episode' }));
  expect(JSON.parse(localStorage.getItem(UP_NEXT_KEY) ?? '[]')).toMatchObject([{ isVideo: true }]);
  await act(audioTransport.end);
  await act(videoTransport.metadata);

  expect(audio).not.toHaveAttribute('src');
  expect(audioTransport.load).toHaveBeenCalledTimes(1);
  expect(video).toHaveAttribute('src', VIDEO);
  expect(videoTransport.play).toHaveBeenCalledTimes(1);
  expect(video.currentTime).toBe(95);
  expect(video).toHaveAttribute('controls');
  expect(bar).toHaveAttribute('data-video');
  expect(session.playbackState).toBe('playing');

  fireEvent.click(within(bar).getByRole('button', { name: /Playback speed/ }));
  expect(video.playbackRate).toBeGreaterThan(1);
  await act(() => actions.get('seekto')?.({ action: 'seekto', seekTime: 125 }));
  fireEvent(video, new Event('seeked'));
  expect(session.setPositionState).toHaveBeenLastCalledWith(
    expect.objectContaining({ position: 125 })
  );

  const toggle = within(bar).getByRole('button', { name: 'Minimize video' });
  toggle.focus();
  fireEvent.click(toggle);
  expect(toggle).toHaveFocus();
  expect(toggle).toHaveAccessibleName('Expand video');
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(within(bar).getByText('2:05 / 10:00')).toBeVisible();
  expect(video).not.toHaveAttribute('controls');
  fireEvent.click(toggle);
  expect(container.querySelector('video')).toBe(video);
  expect(video).toHaveAttribute('controls');
  expect(video.currentTime).toBe(125);
  expect(videoTransport.play).toHaveBeenCalledTimes(1);
  expect(videoTransport.load).not.toHaveBeenCalled();

  // Choosing an audio episode again stops and releases the video source.
  fireEvent.click(screen.getByRole('button', { name: 'Play Audio episode' }));
  expect(videoTransport.pause).toHaveBeenCalledTimes(1);
  expect(videoTransport.load).toHaveBeenCalledTimes(1);
  expect(video).not.toHaveAttribute('src');
  expect(audio).toHaveAttribute('src', AUDIO);
  expect(audio).toBeVisible();
  expect(readResumePosition(episodeKey(FEED, 'v'), 600)).toBe(125);
});
