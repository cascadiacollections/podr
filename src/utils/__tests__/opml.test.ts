import { IFeed } from '../AppContext';
import { buildOpmlXml, downloadOpml } from '../opml';

const SAMPLE_FEEDS: readonly IFeed[] = [
  {
    collectionName: 'Acquired',
    artistName: 'Ben Gilbert & David Rosenthal',
    feedUrl: 'https://feeds.transistor.fm/acquired',
    artworkUrl100: 'https://example.com/acquired-100.jpg',
    artworkUrl600: 'https://example.com/acquired-600.jpg',
  },
  {
    collectionName: `Dan Carlin's "Hardcore" <History> & More`,
    artistName: 'Dan Carlin',
    feedUrl: 'https://feeds.feedburner.com/dancarlin/history?format=xml&v=2',
    artworkUrl100: 'https://example.com/hh-100.jpg',
    artworkUrl600: 'https://example.com/hh-600.jpg',
  },
];

describe('buildOpmlXml', () => {
  it('generates valid OPML 2.0 XML with escaped titles and RSS outline attributes', () => {
    const xml = buildOpmlXml('HN "Best of 2026" & Friends <Top>', SAMPLE_FEEDS);

    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<opml version="2.0">');
    expect(xml).toContain('<title>HN &quot;Best of 2026&quot; &amp; Friends &lt;Top&gt;</title>');
    expect(xml).toContain(
      '<outline type="rss" text="Acquired" title="Acquired" xmlUrl="https://feeds.transistor.fm/acquired" />'
    );
    expect(xml).toContain(
      '<outline type="rss" text="Dan Carlin&apos;s &quot;Hardcore&quot; &lt;History&gt; &amp; More" title="Dan Carlin&apos;s &quot;Hardcore&quot; &lt;History&gt; &amp; More" xmlUrl="https://feeds.feedburner.com/dancarlin/history?format=xml&amp;v=2" />'
    );
    expect(xml).toContain('</opml>');
  });

  it('removes invalid XML characters while preserving Unicode and escaping markup', () => {
    const xml = buildOpmlXml('A\u0000B', [
      {
        ...SAMPLE_FEEDS[0],
        collectionName: 'Music\u000b & 🎧',
        feedUrl: 'https://example.com/\ufffefeed',
      },
    ]);

    expect(xml).toContain('<title>AB</title>');
    expect(xml).toContain('text="Music &amp; 🎧"');
    expect(xml).toContain('xmlUrl="https://example.com/feed"');
  });

  it('preserves valid whitespace when an XML parser reads the export', () => {
    const title = 'Morning\rEvening';
    const name = 'Science\t& Tech\r\nPodcast';
    const xml = buildOpmlXml(title, [{ ...SAMPLE_FEEDS[0], collectionName: name }]);
    const parsed = new DOMParser().parseFromString(xml, 'application/xml');
    const outline = parsed.querySelector('outline');

    expect(outline?.getAttribute('text')).toBe(name);
    expect(outline?.getAttribute('title')).toBe(name);
    expect(parsed.querySelector('head > title')?.textContent).toBe(title);
  });

  it('produces an empty body when given no feeds', () => {
    const xml = buildOpmlXml('Empty Collection', []);

    expect(xml).toContain('<title>Empty Collection</title>');
    expect(xml).toContain('<body></body>');
    expect(xml).not.toContain('<outline');
  });

  it('falls back to a default title and skips feeds without a feedUrl', () => {
    const feeds: readonly IFeed[] = [
      {
        collectionName: 'Missing URL',
        feedUrl: '   ',
        artworkUrl100: '',
        artworkUrl600: '',
      },
      {
        collectionName: '   ',
        feedUrl: 'https://example.com/feed.xml',
        artworkUrl100: '',
        artworkUrl600: '',
      },
    ];

    const xml = buildOpmlXml('   ', feeds);

    expect(xml).toContain('<title>Podcasts</title>');
    expect(xml).not.toContain('Missing URL');
    expect(xml).toContain(
      '<outline type="rss" text="https://example.com/feed.xml" title="https://example.com/feed.xml" xmlUrl="https://example.com/feed.xml" />'
    );
  });
});

describe('downloadOpml', () => {
  const originalCreateDescriptor = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
  const originalRevokeDescriptor = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');

  const restoreUrlMethod = (
    name: 'createObjectURL' | 'revokeObjectURL',
    descriptor: PropertyDescriptor | undefined
  ): void => {
    if (descriptor) {
      Object.defineProperty(URL, name, descriptor);
    } else {
      Reflect.deleteProperty(URL, name);
    }
  };

  afterEach(() => {
    restoreUrlMethod('createObjectURL', originalCreateDescriptor);
    restoreUrlMethod('revokeObjectURL', originalRevokeDescriptor);
    jest.restoreAllMocks();
  });

  it('creates an OPML Blob download, clicks an anchor, and cleans up DOM and object URL', () => {
    const createObjectURL = jest.fn(() => 'blob:https://podrapp.com/opml-test');
    const revokeObjectURL = jest.fn();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;

    const clickSpy = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const appendSpy = jest.spyOn(document.body, 'appendChild');

    downloadOpml('hn-best-podcasts-2026', 'HN Best Podcasts 2026', SAMPLE_FEEDS);

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const firstArg = (createObjectURL.mock.calls[0] as unknown[])[0];
    expect(firstArg).toBeInstanceOf(Blob);
    expect((firstArg as Blob).type).toBe('text/x-opml;charset=utf-8');

    expect(appendSpy).toHaveBeenCalledTimes(1);
    const anchor = appendSpy.mock.calls[0][0] as HTMLAnchorElement;
    expect(anchor.tagName).toBe('A');
    expect(anchor.href).toBe('blob:https://podrapp.com/opml-test');
    expect(anchor.download).toBe('hn-best-podcasts-2026.opml');
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(document.body.contains(anchor)).toBe(false);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:https://podrapp.com/opml-test');
  });

  it('preserves the casing of an existing OPML extension', () => {
    URL.createObjectURL = jest.fn(() => 'blob:opml');
    URL.revokeObjectURL = jest.fn();
    jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const appendSpy = jest.spyOn(document.body, 'appendChild');

    downloadOpml('Shows.OPML', 'Shows', SAMPLE_FEEDS);

    const anchor = appendSpy.mock.calls[0][0] as HTMLAnchorElement;
    expect(anchor.download).toBe('Shows.OPML');
  });

  it('preserves an existing .opml extension and still revokes object URL if click throws', () => {
    const createObjectURL = jest.fn(() => 'blob:https://podrapp.com/opml-err');
    const revokeObjectURL = jest.fn();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;

    jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
      throw new Error('click blocked');
    });

    expect(() => downloadOpml('list.opml', 'HN List', SAMPLE_FEEDS)).toThrow('click blocked');
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:https://podrapp.com/opml-err');
    expect(document.querySelectorAll('a')).toHaveLength(0);
  });
});
