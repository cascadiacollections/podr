/**
 * A path segment that reads like a credential rather than a name: long,
 * unbroken, and mixing letters with digits. Private feed hosts put keys in
 * the path (`/feeds/<key>.rss`); dated slugs such as `2026-12-episode-title`
 * have separators and words, and are kept.
 */
const SECRET_SEGMENT = /^(?=.*\d)(?=.*[a-z])[a-z\d_]{20,}$/i;

/** A UUID, which some hosts issue as a listener's key. */
const UUID_SEGMENT = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

/** A file extension, kept so the redacted address still says what it was. */
const EXTENSION = /\.[a-z\d]{1,5}$/i;

function redactSegment(segment: string): string {
  const extension = EXTENSION.exec(segment)?.[0] ?? '';
  const stem = extension ? segment.slice(0, -extension.length) : segment;

  return SECRET_SEGMENT.test(stem) || UUID_SEGMENT.test(stem) ? `…${extension}` : segment;
}

/**
 * Applies WHATWG URL preprocessing (strip leading/trailing C0 controls and
 * spaces, remove ASCII tabs and newlines) so obfuscated web URLs that `URL`
 * and `toSecureHttpUrl` accept cannot bypass the redaction prefix check.
 */
function normalizeUrlForRedaction(value: string): string {
  let start = 0;
  let end = value.length;

  while (start < end && value.charCodeAt(start) <= 0x20) {
    start += 1;
  }

  while (end > start && value.charCodeAt(end - 1) <= 0x20) {
    end -= 1;
  }

  return value.slice(start, end).replace(/[\t\n\r]/g, '');
}

/**
 * An address as it may be reported off the device: no user or password, no
 * query string (`?token=`, `?auth=` and the like), no fragment, and no path
 * segment that looks like a key. What remains still says which host and
 * which file. Anything that is not a web address, such as a guid, is
 * returned as it is.
 * @param value - An address from a feed, or any other string
 * @returns The address without its credentials
 */
export function redactUrl(value: string): string {
  const trimmed = normalizeUrlForRedaction(value.trim()).trim();
  const isProtocolRelative = /^[\\/]{2}/.test(trimmed);

  if (!trimmed || (!isProtocolRelative && !/^https?:[\\/]+/i.test(trimmed))) {
    return value;
  }

  let url: URL;

  try {
    url = new URL(isProtocolRelative ? `https:${trimmed}` : trimmed);
  } catch {
    return value;
  }

  const path = url.pathname.split('/').map(redactSegment).join('/');
  const prefix = isProtocolRelative ? '//' : `${url.protocol}//`;

  return `${prefix}${url.host}${path}${url.search ? '?…' : ''}`;
}
