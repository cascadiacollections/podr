import { Signal } from '@preact/signals';
import { useCallback } from 'preact/hooks';

import { trackEvent } from '../utils/analytics';
import { IFeed } from '../utils/AppContext';
import { getSecureUrl } from '../utils/helpers';
import { redactUrl } from '../utils/redactUrl';
import { currentFeedUrl } from './feedMoves';
import { INowPlaying } from './PlayerBar';
import { IFeedItem } from './Result';
import { episodeKey } from './resumePositions';
import { IQueuedEpisode } from './upNext';
import { isVideoEnclosure } from './videoEnclosure';
import { exitVideoPictureInPicture } from './videoPictureInPicture';

/**
 * Everything the player needs to play one of a podcast's episodes, also what
 * the up-next queue keeps. Undefined, with the reason reported, when the
 * episode has no playable enclosure or its URL is not a web URL.
 */
export const toPlayableEpisode = (
  item: IFeedItem,
  podcast: IFeed | null
): IQueuedEpisode | undefined => {
  const url: string = item.enclosure.link;

  if (!url) {
    trackEvent('exception', {
      description: `audio_missing_enclosure_${redactUrl(item.guid)}`,
      fatal: false,
    });
    return undefined;
  }

  let audioUrl: string;

  try {
    audioUrl = getSecureUrl(url);
  } catch {
    trackEvent('exception', {
      description: `audio_unsafe_enclosure_${redactUrl(item.guid)}`,
      fatal: false,
    });
    return undefined;
  }

  const feedUrl = podcast?.feedUrl ?? '';

  return {
    key: episodeKey(feedUrl, item.guid),
    guid: item.guid,
    feedUrl,
    title: item.title,
    podcastName: podcast?.collectionName ?? '',
    artworkUrl: podcast?.artworkUrl100 ?? '',
    largeArtworkUrl: podcast?.artworkUrl600 ?? '',
    audioUrl,
    ...(isVideoEnclosure({ ...item.enclosure, link: audioUrl }) ? { isVideo: true } : {}),
  };
};

/**
 * Loads an episode into the player and starts it. Playback normally begins
 * from the click that chose the episode, which is also what mobile browsers
 * require of a player that does not autoplay; the up-next queue also starts
 * the next episode when one ends, which browsers allow a page already playing.
 */
export const loadEpisode = (
  audio: HTMLAudioElement | null,
  nowPlaying: Signal<INowPlaying | undefined>,
  episode: IQueuedEpisode,
  video: HTMLVideoElement | null = null
): void => {
  trackEvent('Audio', {
    eventAction: 'play',
    // Premium and private audio carries its key in the address
    eventLabel: redactUrl(episode.audioUrl),
    transport: 'beacon',
  });

  const media = episode.isVideo ? video : audio;
  const previous = episode.isVideo ? audio : video;

  // Keep both transports mounted for the user gesture, but never leave an
  // inactive source playing or downloading. Layout and PiP don't call this.
  if (previous?.hasAttribute('src')) {
    if (previous === video) {
      void exitVideoPictureInPicture(video).catch(() => undefined);
    }
    if (!previous.paused) {
      previous.pause();
    }
    previous.removeAttribute('src');
    previous.load();
  }

  if (media) {
    media.src = episode.audioUrl;
  }

  nowPlaying.value = {
    guid: episode.guid,
    feedUrl: episode.feedUrl,
    title: episode.title,
    podcastName: episode.podcastName,
    artworkUrl: episode.artworkUrl,
    largeArtworkUrl: episode.largeArtworkUrl ?? '',
    ...(episode.isVideo ? { isVideo: true } : {}),
  };

  void media?.play?.()?.catch(() => undefined);
};

/**
 * Loads the chosen episode into its persistent media element.
 * Choosing that same episode again pauses it, or resumes it from where it stopped.
 */
export const useEpisodePlayer = (
  audioRef: { readonly current: HTMLAudioElement | null },
  selectedFeed: Signal<IFeed | null>,
  nowPlaying: Signal<INowPlaying | undefined>,
  videoRef?: { readonly current: HTMLVideoElement | null }
): ((item: IFeedItem) => void) => {
  // Pause/resume reads `nowPlaying.value` at click time, then writes it. The
  // compiler would freeze the read at the first render.
  'use no memo';

  return useCallback(
    (item: IFeedItem) => {
      const episode = toPlayableEpisode(item, selectedFeed.value);

      if (!episode) {
        return;
      }

      const video = videoRef?.current ?? null;
      const media = episode.isVideo ? video : audioRef.current;
      const playing = nowPlaying.value;
      // A shared enclosure URL doesn't make two episodes the same. Also check
      // the loaded source, in case a feed reuses a GUID or changes the enclosure.
      const sameEpisode =
        playing &&
        playing.guid === episode.guid &&
        currentFeedUrl(playing.feedUrl) === episode.feedUrl &&
        media?.getAttribute('src') === episode.audioUrl;

      if (media && sameEpisode) {
        const isPlaying = !media.paused;

        trackEvent('Audio', {
          eventAction: isPlaying ? 'pause' : 'play',
          eventLabel: redactUrl(episode.audioUrl),
          transport: 'beacon',
        });

        if (isPlaying) {
          media.pause();
        } else {
          void media.play?.()?.catch(() => undefined);
        }
        return;
      }

      loadEpisode(audioRef.current, nowPlaying, episode, video);
    },
    [audioRef, nowPlaying, selectedFeed, videoRef]
  );
};
