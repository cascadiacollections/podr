import { parseFeedResponse, parseStoredFeedItems } from '../../utils/feed';
import { toPersistedEpisodes } from '../appModel';
import { parseQueuedEpisode } from '../upNext';
import { toPlayableEpisode } from '../useEpisodePlayer';
import { isVideoEnclosure } from '../videoEnclosure';

jest.mock('../../utils/analytics', () => ({ trackEvent: jest.fn() }));

const podcast = {
  feedUrl: 'https://podcast.example/rss',
  collectionName: 'Local fixture',
  artworkUrl100: '',
  artworkUrl600: '',
};

const fixture = (link: string, type: unknown) =>
  parseFeedResponse({
    status: 'ok',
    feed: { title: podcast.collectionName },
    items: [
      { guid: 'ep', title: 'Episode', enclosure: { link, type, length: '4096', duration: 60 } },
    ],
  });

it.each([
  ['opaque?id=1', ' VIDEO/MP4 ; codecs="avc1" ', true],
  ['episode.mov', 'video/quicktime', true],
  ['episode.MP4?token=example#chapter', undefined, true],
  ['episode.webm?download', 'application/octet-stream', true],
  ['episode.mp4', 'audio/mp4', false],
  ['episode.webm', 'audio/webm', false],
  ['episode.mp4', 'text/html', false],
  ['episode.mp4', 'video/', false],
  ['episode.mp4', 'video/*', false],
  ['episode.mp4', '; charset=utf-8', true],
  ['episode.m4a', '', false],
  ['episode.mp3?file=episode.mp4', '', false],
  ['episode#episode.mp4', '', false],
  ['episode.mov', '', false],
  ['playlist.m3u8', '', false],
  ['episode', { type: 'video/mp4' }, false],
])('classifies %s with enclosure type %p as video: %s', (path, type, expected) => {
  const [item] = fixture(`https://cdn.example/${path}`, type);
  expect(toPlayableEpisode(item, podcast)?.isVideo === true).toBe(expected);
});

it('keeps an explicit type through feed cache and queue round trips', () => {
  const items = fixture('https://cdn.example/play?id=7', 'video/mp4');
  const [restored] = parseStoredFeedItems(JSON.parse(JSON.stringify(toPersistedEpisodes(items))));
  expect(restored.enclosure.type).toBe('video/mp4');

  const queued = toPlayableEpisode(restored, podcast);
  expect(parseQueuedEpisode(JSON.parse(JSON.stringify(queued)))?.isVideo).toBe(true);
  expect(parseQueuedEpisode({ ...queued, isVideo: 'true' })?.isVideo).toBeUndefined();
  expect(parseQueuedEpisode({ ...queued, isVideo: undefined })?.isVideo).toBeUndefined();
});

it('keeps the legacy item-link playback but does not infer a video enclosure from it', () => {
  const link = 'https://podcast.example/article.mp4';
  const items = parseFeedResponse({ items: [{ guid: 'ep', link }] });
  const [restored] = parseStoredFeedItems(JSON.parse(JSON.stringify(toPersistedEpisodes(items))));
  expect(toPlayableEpisode(restored, podcast)).toMatchObject({ audioUrl: link });
  expect(toPlayableEpisode(restored, podcast)?.isVideo).toBeUndefined();
});

it('does not play a filtered-out URL, even if video is declared', () => {
  const [item] = fixture('', 'video/mp4');
  expect(toPlayableEpisode(item, podcast)).toBeUndefined();
});

it('rejects hostless or malformed video enclosure URLs even with an explicit video MIME type', () => {
  for (const link of ['http://', 'https://', 'https://:80/a.mp4', 'https://[oops/a.mp4']) {
    expect(isVideoEnclosure({ link, type: 'video/mp4', duration: 60 })).toBe(false);
  }
});
