/**
 * Show notes are decoded once. A fresh feed carries HTML and is read as text;
 * everything saved on the device (the query cache and the last-opened feed) is
 * that text, and reading it back must not decode it a second time. Otherwise
 * `a &lt;b&gt; tag` is shown as `a <b> tag` the first time and `a tag` after a
 * reload, and `&amp;lt;` turns into `<`.
 */
import { parsePersistedClient, trimPersistedQueryData } from '../../query/persister';
import { parseResultsFeed, toPersistedEpisodes } from '../../ui/appModel';
import { IFeedItem } from '../../ui/Result';
import { parseFeedDetails, parseFeedResponse, parseStoredFeedItems } from '../feed';

const FEED_URL = 'https://example.com/rss';

const freshEpisodes = (description: string): readonly IFeedItem[] =>
  parseFeedResponse({
    status: 'ok',
    feed: { title: 'Show', description },
    items: [
      {
        guid: 'one',
        title: 'One',
        description,
        enclosure: { link: 'https://example.com/1.mp3' },
      },
    ],
  });

/** What the app writes for the open feed, and what the next launch reads back. */
function lastOpenedRoundTrip(episodes: readonly IFeedItem[]): readonly IFeedItem[] {
  const saved: unknown = JSON.parse(JSON.stringify(toPersistedEpisodes(episodes)));
  return parseStoredFeedItems(saved);
}

/** The feed query as the persister writes it, restored by the next launch. */
function queryCacheRoundTrip(
  episodes: readonly IFeedItem[],
  details: ReturnType<typeof parseFeedDetails>
): { episodes: readonly IFeedItem[]; details: ReturnType<typeof parseFeedDetails> } {
  const data = trimPersistedQueryData({
    episodes,
    details,
    feedUrl: FEED_URL,
    requestedUrl: FEED_URL,
    resolved: { feedUrl: FEED_URL },
  });
  const written: unknown = JSON.parse(
    JSON.stringify({
      buster: '1',
      timestamp: 1,
      clientState: {
        mutations: [],
        queries: [
          {
            queryKey: ['feed', FEED_URL],
            queryHash: 'x',
            state: { status: 'success', dataUpdatedAt: 1, data },
          },
        ],
      },
    })
  );
  const [query] = parsePersistedClient(written, 2).clientState.queries;
  return query.state.data as {
    episodes: readonly IFeedItem[];
    details: ReturnType<typeof parseFeedDetails>;
  };
}

describe('show notes are decoded once', () => {
  const RAW = 'a &lt;b&gt; tag';
  const TEXT = 'a <b> tag';

  test('a fresh feed decodes its references', () => {
    expect(freshEpisodes(RAW)[0].description).toBe(TEXT);
  });

  test('the last-opened feed reads its saved text as text', () => {
    expect(lastOpenedRoundTrip(freshEpisodes(RAW))[0].description).toBe(TEXT);
  });

  test('the last-opened feed details read their saved text as text', () => {
    const details = parseFeedDetails({ feed: { description: RAW } });
    const saved: unknown = JSON.parse(JSON.stringify({ ...details, feedUrl: FEED_URL }));
    expect(parseResultsFeed(saved).description).toBe(TEXT);
    // With a title the description is read lazily; it must still be read once
    const titled = parseFeedDetails({ feed: { title: 'Show', description: RAW } });
    const savedTitled: unknown = JSON.parse(JSON.stringify({ ...titled, feedUrl: FEED_URL }));
    expect(parseResultsFeed(savedTitled).description).toBe(TEXT);
  });

  test('a restored feed query keeps its episodes and details as text', () => {
    const details = parseFeedDetails({ feed: { title: 'Show', description: RAW } });
    const restored = queryCacheRoundTrip(freshEpisodes(RAW), details);
    expect(restored.episodes[0].description).toBe(TEXT);
    expect(restored.details.description).toBe(TEXT);
  });

  test('a trimmed feed query keeps its episodes as text', () => {
    const many = parseFeedResponse(
      Array.from({ length: 61 }, (_, i) => ({ guid: String(i), description: `${i} &amp;lt;` }))
    );
    const restored = queryCacheRoundTrip(many, parseFeedDetails({}));
    expect(restored.episodes).toHaveLength(60);
    expect(restored.episodes[0].description).toBe('0 &lt;');
  });

  test('a description that is markup in text form is not read as markup again', () => {
    const cases: ReadonlyArray<[string, string]> = [
      ['&amp;amp;', '&amp;'],
      ['&lt;script&gt;x&lt;/script&gt;', '<script>x</script>'],
      ['1 &lt; 2 &amp;&amp; 3 &gt; 2', '1 < 2 && 3 > 2'],
      ['&lt;br&gt;', '<br>'],
    ];
    for (const [raw, text] of cases) {
      expect(lastOpenedRoundTrip(freshEpisodes(raw))[0].description).toBe(text);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Seeded property test: fresh and restored text agree for any show notes.    */
/* -------------------------------------------------------------------------- */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PIECES: readonly string[] = [
  'a',
  ' ',
  '  ',
  '\n',
  '\t',
  '<',
  '>',
  '&',
  ';',
  '#',
  '&lt;',
  '&gt;',
  '&amp;',
  '&amp;lt;',
  '&quot;',
  '&#60;',
  '&#x3C;',
  '&#128512;',
  '&nbsp;',
  '&hellip;',
  '&unknown;',
  '&amp',
  '<b>',
  '</b>',
  '<p>',
  '</p>',
  '<br>',
  '<br/>',
  '<a href="x">',
  '</a>',
  '<script>x</script>',
  '<!-- c -->',
  '😀',
  'é',
  ' ',
  '…',
];

function randomNotes(rand: () => number): string {
  const n = Math.floor(rand() * 40);
  let out = '';
  for (let i = 0; i < n; i++) {
    out += PIECES[Math.floor(rand() * PIECES.length)];
  }
  return out;
}

describe('show notes round trip (seeded)', () => {
  test('a saved description reads back as the text a fresh feed showed, over 3000 cases', () => {
    const rand = mulberry32(20261215);

    for (let i = 0; i < 3000; i++) {
      const raw = randomNotes(rand);
      const fresh = freshEpisodes(raw);
      const shown = fresh[0].description;
      const details = parseFeedDetails({ feed: { title: 'Show', description: raw } });

      const context = `case ${i}: ${JSON.stringify(raw)}`;
      // Shown text is short enough not to be cut, so it must come back exactly
      if (shown.length <= 280) {
        expect({ context, text: lastOpenedRoundTrip(fresh)[0].description }).toEqual({
          context,
          text: shown,
        });
      }
      const restored = queryCacheRoundTrip(fresh, details);
      expect({ context, text: restored.episodes[0].description }).toEqual({
        context,
        text: shown,
      });
      expect({ context, text: restored.details.description }).toEqual({
        context,
        text: details.description,
      });
      // Reading back twice changes nothing: decoding is not repeated
      expect(lastOpenedRoundTrip(lastOpenedRoundTrip(fresh))[0].description).toBe(
        lastOpenedRoundTrip(fresh)[0].description
      );
    }
  });
});
