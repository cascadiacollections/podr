import { act, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { createRef } from 'preact';

import type { INowPlaying } from '../PlayerBar';
import { VideoPlayer } from '../VideoPlayer';

const episode: INowPlaying = {
  guid: '1',
  feedUrl: 'https://feeds.example/rss',
  title: 'Video fixture',
  podcastName: 'Fixture show',
  artworkUrl: '',
  isVideo: true,
};

function setup(): HTMLVideoElement {
  const videoRef = createRef<HTMLVideoElement>();
  render(<VideoPlayer videoRef={videoRef} episode={episode} />);
  const video = videoRef.current as HTMLVideoElement;
  Object.defineProperties(video, {
    readyState: { value: 1 },
    videoWidth: { value: 640 },
  });
  video.src = 'https://cdn.example/fixture.webm';
  video.currentTime = 27;
  return video;
}

function mockStandardPiP(video: HTMLVideoElement) {
  let attached: HTMLVideoElement | null = null;
  const leave = (): void => {
    attached = null;
    video.dispatchEvent(new Event('leavepictureinpicture'));
  };
  const request = jest.fn(async () => {
    attached = video;
    video.dispatchEvent(new Event('enterpictureinpicture'));
  });
  const exit = jest.fn(async () => leave());
  Object.defineProperties(document, {
    pictureInPictureEnabled: { value: true, configurable: true },
    pictureInPictureElement: { get: () => attached, configurable: true },
    exitPictureInPicture: { value: exit, configurable: true },
  });
  Object.defineProperty(video, 'requestPictureInPicture', { value: request });
  return { request, exit, leave };
}

const pipButton = (): HTMLElement => screen.getByRole('button', { name: 'Picture-in-picture' });

afterEach(() => {
  for (const property of [
    'pictureInPictureEnabled',
    'pictureInPictureElement',
    'exitPictureInPicture',
  ]) {
    Reflect.deleteProperty(document, property);
  }
  jest.restoreAllMocks();
});

it('does not offer PiP on an unsupported browser but still expands and minimizes', () => {
  const video = setup();
  fireEvent(video, new Event('loadedmetadata'));
  expect(screen.queryByRole('button', { name: 'Picture-in-picture' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Minimize video' }));
  expect(screen.getByRole('button', { name: 'Expand video' })).toBeVisible();
  expect(video).toHaveAttribute('aria-hidden', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Expand video' }));
  expect(video).toHaveAttribute('controls');
});

it('does not offer an alternative PiP API when the standard API is disabled', () => {
  const video = setup();
  const { request } = mockStandardPiP(video);
  Object.defineProperty(document, 'pictureInPictureEnabled', { value: false });
  const supportsPresentation = jest.fn(() => true);
  Object.defineProperties(video, {
    webkitSupportsPresentationMode: { value: supportsPresentation },
    webkitSetPresentationMode: { value: jest.fn() },
  });
  fireEvent(video, new Event('loadedmetadata'));
  expect(screen.queryByRole('button', { name: 'Picture-in-picture' })).toBeNull();
  expect(supportsPresentation).not.toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
});

it('enters and exits native PiP by request and reflects browser-initiated exit without reloading', async () => {
  const video = setup();
  const play = jest.spyOn(video, 'play');
  const load = jest.spyOn(video, 'load');
  const { request, exit, leave } = mockStandardPiP(video);
  fireEvent(video, new Event('loadedmetadata'));
  fireEvent.click(screen.getByRole('button', { name: 'Minimize video' }));
  expect(request).not.toHaveBeenCalled();

  fireEvent.click(pipButton());
  expect(request).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(pipButton()).toHaveAttribute('aria-disabled', 'false'));
  expect(pipButton()).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(pipButton());
  await waitFor(() => expect(pipButton()).toHaveAttribute('aria-disabled', 'false'));
  expect(exit).toHaveBeenCalledTimes(1);
  expect(pipButton()).toHaveAttribute('aria-pressed', 'false');

  fireEvent.click(pipButton());
  await waitFor(() => expect(pipButton()).toHaveAttribute('aria-disabled', 'false'));
  await act(leave);
  expect(pipButton()).toHaveAttribute('aria-pressed', 'false');
  expect(video.currentTime).toBe(27);
  expect(video).toHaveAttribute('src', 'https://cdn.example/fixture.webm');
  expect(play).not.toHaveBeenCalled();
  expect(load).not.toHaveBeenCalled();
});

it('keeps the in-app player when the browser refuses a native PiP request', async () => {
  const video = setup();
  const { request } = mockStandardPiP(video);
  request.mockRejectedValueOnce(new DOMException('Permission denied', 'NotAllowedError'));
  fireEvent(video, new Event('loadedmetadata'));
  fireEvent.click(pipButton());

  expect(await screen.findByText(/You can still use the in-app player/)).toHaveAttribute(
    'role',
    'status'
  );
  expect(pipButton()).toHaveAttribute('aria-pressed', 'false');
  expect(pipButton()).toHaveAttribute('aria-disabled', 'false');
  expect(screen.getByRole('button', { name: 'Minimize video' })).toBeVisible();
  expect(video.currentTime).toBe(27);
});

it('uses Safari presentation mode only when the video advertises PiP', async () => {
  const video = setup();
  let mode = 'inline';
  const supported = jest.fn(() => false);
  const setMode = jest.fn((requested: string) => {
    mode = requested;
    video.dispatchEvent(new Event('webkitpresentationmodechanged'));
  });
  Object.defineProperties(video, {
    webkitSupportsPresentationMode: { value: supported },
    webkitPresentationMode: { get: () => mode },
    webkitSetPresentationMode: { value: setMode },
  });
  fireEvent(video, new Event('loadedmetadata'));
  expect(screen.queryByRole('button', { name: 'Picture-in-picture' })).toBeNull();

  supported.mockReturnValue(true);
  fireEvent(video, new Event('resize'));
  fireEvent.click(pipButton());
  expect(supported).toHaveBeenCalledWith('picture-in-picture');
  expect(setMode).toHaveBeenCalledWith('picture-in-picture');
  await waitFor(() => expect(pipButton()).toHaveAttribute('aria-disabled', 'false'));
  expect(pipButton()).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(pipButton());
  expect(setMode).toHaveBeenCalledWith('inline');
  await waitFor(() => expect(pipButton()).toHaveAttribute('aria-pressed', 'false'));
});
