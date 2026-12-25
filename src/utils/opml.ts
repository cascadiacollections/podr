import { IFeed } from './AppContext';

const XML_ESCAPE_MAP: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
  // Character references preserve whitespace through XML parser normalization.
  '\t': '&#9;',
  '\n': '&#10;',
  '\r': '&#13;',
};

const XML_ESCAPE_PATTERN = /[&<>"'\t\n\r]/g;

// XML 1.0 Char production, including supplementary Unicode code points.
const INVALID_XML_CHAR = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;

function normalizeXmlValue(value: string): string {
  return value.replace(INVALID_XML_CHAR, '').trim();
}

function escapeXml(value: string): string {
  return value.replace(XML_ESCAPE_PATTERN, char => XML_ESCAPE_MAP[char] ?? char);
}

/**
 * Serializes a list of podcast feeds into a valid OPML 2.0 document
 * compatible with standard podcast apps.
 * @param title - Document title placed in `<head><title>`
 * @param feeds - Podcast feeds to include as RSS `<outline>` entries
 * @returns UTF-8 OPML 2.0 XML string
 */
export function buildOpmlXml(title: string, feeds: readonly IFeed[]): string {
  const safeTitle = escapeXml(normalizeXmlValue(title) || 'Podcasts');
  const outlines: string[] = [];

  for (const feed of feeds) {
    const xmlUrl = normalizeXmlValue(feed.feedUrl);
    if (!xmlUrl) {
      continue;
    }

    const label = escapeXml(normalizeXmlValue(feed.collectionName) || xmlUrl);
    const escapedUrl = escapeXml(xmlUrl);
    outlines.push(
      `    <outline type="rss" text="${label}" title="${label}" xmlUrl="${escapedUrl}" />`
    );
  }

  const bodyContent = outlines.length > 0 ? `\n${outlines.join('\n')}\n  ` : '';

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    '  <head>',
    `    <title>${safeTitle}</title>`,
    '  </head>',
    `  <body>${bodyContent}</body>`,
    '</opml>',
    '',
  ].join('\n');
}

/**
 * Triggers a client-side OPML file download in the browser and cleans up
 * temporary DOM nodes and object URLs.
 * @param filename - Suggested download filename (`.opml` appended if missing)
 * @param title - Document title placed in the OPML `<head>`
 * @param feeds - Podcast feeds to export
 */
export function downloadOpml(filename: string, title: string, feeds: readonly IFeed[]): void {
  if (
    typeof document === 'undefined' ||
    typeof Blob === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return;
  }

  const xml = buildOpmlXml(title, feeds);
  const blob = new Blob([xml], { type: 'text/x-opml;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);
  const trimmedFilename = filename.trim() || 'podcasts';
  const normalizedFilename = trimmedFilename.toLowerCase().endsWith('.opml')
    ? trimmedFilename
    : `${trimmedFilename}.opml`;

  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = normalizedFilename;
  anchor.style.display = 'none';

  try {
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    if (typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
