import { Signal } from '@preact/signals';
import { useCallback } from 'preact/hooks';

import { trackEvent } from '../utils/analytics';
import { IFeed } from '../utils/AppContext';
import { getSecureUrl } from '../utils/helpers';
import { redactUrl } from '../utils/redactUrl';
import { INowPlaying } from './PlayerBar';
import { IFeedItem } from './Result';
import { episodeKey } from './resumePositions';
import { IQueuedEpisode } from './upNext';

/**
 * Everything the player needs to play one of a podcast's episodes, also what
 * the up-next queue keeps. Undefined, with the reason reported, when the
 * episode has no audio or its audio is not a web URL.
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
  episode: IQueuedEpisode
): void => {
  trackEvent('Audio', {
    eventAction: 'play',
    // Premium and private audio carries its key in the address
    eventLabel: redactUrl(episode.audioUrl),
    transport: 'beacon',
  });

  nowPlaying.value = {
    guid: episode.guid,
    feedUrl: episode.feedUrl,
    title: episode.title,
    podcastName: episode.podcastName,
    artworkUrl: episode.artworkUrl,
    largeArtworkUrl: episode.largeArtworkUrl ?? '',
  };

  if (audio) {
    audio.src = episode.audioUrl;
    void audio.play?.()?.catch(() => undefined);
  }
};

/**
 * Loads the chosen episode into the persistent audio element.
 * Choosing that same episode again pauses it, or resumes it from where it stopped.
 */
export const useEpisodePlayer = (
  audioRef: { readonly current: HTMLAudioElement | null },
  selectedFeed: Signal<IFeed | null>,
  nowPlaying: Signal<INowPlaying | undefined>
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

      const audio = audioRef.current;
      // Decided by the audio actually loaded, not the guid: guids are only unique
      // within one feed, so another show's episode "1" is a different episode
      const sameEpisode =
        Boolean(nowPlaying.value) && audio?.getAttribute('src') === episode.audioUrl;

      if (audio && sameEpisode) {
        const isPlaying = !audio.paused;

        trackEvent('Audio', {
          eventAction: isPlaying ? 'pause' : 'play',
          eventLabel: redactUrl(episode.audioUrl),
          transport: 'beacon',
        });

        if (isPlaying) {
          audio.pause();
        } else {
          void audio.play?.()?.catch(() => undefined);
        }
        return;
      }

      loadEpisode(audio, nowPlaying, episode);
    },
    [audioRef, nowPlaying, selectedFeed]
  );
};
