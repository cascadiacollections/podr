type PresentationMode = 'inline' | 'fullscreen' | 'picture-in-picture';

type PiPVideo = HTMLVideoElement & {
  requestPictureInPicture?: () => Promise<unknown>;
  webkitPresentationMode?: PresentationMode;
  webkitSupportsPresentationMode?: (mode: PresentationMode) => boolean;
  webkitSetPresentationMode?: (mode: PresentationMode) => void;
};

type PiPDocument = Document & { exitPictureInPicture?: () => Promise<void> };

interface IVideoPictureInPicture {
  readonly active: boolean;
  readonly enter: () => Promise<void>;
  readonly exit: () => Promise<void>;
}

export const PICTURE_IN_PICTURE_EVENTS = [
  'enterpictureinpicture',
  'leavepictureinpicture',
  'webkitpresentationmodechanged',
] as const;

/** Native video PiP only: no extra window, copied stream or user-agent sniffing. */
export const getVideoPictureInPicture = (video: PiPVideo): IVideoPictureInPicture | undefined => {
  const doc: PiPDocument = video.ownerDocument;
  const active = doc.pictureInPictureElement === video;
  if (
    typeof video.requestPictureInPicture === 'function' &&
    typeof doc.exitPictureInPicture === 'function'
  ) {
    // Don't try another API if the standard one is present but disabled.
    if (!active && doc.pictureInPictureEnabled !== true) {
      return undefined;
    }
    return {
      active,
      enter: async () => {
        await video.requestPictureInPicture?.();
      },
      exit: async () => {
        await doc.exitPictureInPicture?.();
      },
    };
  }

  // Safari's documented HTMLVideoElement presentation API. Don't infer it
  // from a browser name or fall back to fullscreen on a PiP request.
  try {
    if (
      typeof video.webkitSetPresentationMode === 'function' &&
      typeof video.webkitSupportsPresentationMode === 'function' &&
      video.webkitSupportsPresentationMode('picture-in-picture')
    ) {
      return {
        active: video.webkitPresentationMode === 'picture-in-picture',
        enter: async () => video.webkitSetPresentationMode?.('picture-in-picture'),
        exit: async () => video.webkitSetPresentationMode?.('inline'),
      };
    }
  } catch {
    // No native PiP here; the floating player remains usable.
  }

  return undefined;
};

/** When switching to audio, close PiP for this video only. */
export const exitVideoPictureInPicture = async (video: HTMLVideoElement): Promise<void> => {
  const pip = getVideoPictureInPicture(video);
  if (pip?.active) {
    await pip.exit();
  }
};
