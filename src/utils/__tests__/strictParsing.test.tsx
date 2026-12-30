/**
 * Feed fields are read strictly. parseInt stops at the first character it does
 * not like ("1e3" is 1, "12abc" is 12, "+16" is 16) and the engine's date
 * parser accepts nearly anything ("Episode 12" is December 2001, "+12026" is a
 * five-digit year). A field that is not a duration or a date shows nothing,
 * rather than a wrong length or year.
 */
import { render } from '@testing-library/preact';

import { formatPubDate, IFeedItem, parsePubDate, Result } from '../../ui/Result';
import { parseDuration } from '../feed';

describe('parseDuration', () => {
  test.each([
    ['90', 90],
    [' 90 ', 90],
    ['3600.7', 3600],
    ['42:15', 2535],
    ['1:02:33', 3753],
    ['75:00', 4500],
    ['0:00:59.5', 59],
  ])('reads %p as %p seconds', (value, seconds) => {
    expect(parseDuration(value)).toBe(seconds);
  });

  test.each([
    '+16',
    '1e3',
    '12abc',
    '0x10',
    '-5',
    '1:+2',
    '1:2x',
    '1:75:00',
    '1:-2',
    '1::2',
    ':30',
    '1:2:3:4',
    'Infinity',
    '99999999999999999999',
  ])('reads %p as unknown', value => {
    expect(parseDuration(value)).toBe(0);
  });

  test('a number that is not a sensible length is unknown', () => {
    expect(parseDuration(1e300)).toBe(0);
    expect(parseDuration(Number.NaN)).toBe(0);
    expect(parseDuration(61.9)).toBe(61);
  });
});

describe('publication dates', () => {
  const now = new Date('2026-06-01T12:00:00Z');

  test.each([
    ['0000-02-29T00:00:00Z', '0000-02-29T00:00:00.000Z'],
    ['0000-02-29 12:00:00Z', '0000-02-29T12:00:00.000Z'],
    ['0000-02-29 12:00:00+02:00', '0000-02-29T10:00:00.000Z'],
    ['0050-03-04 12:00:00Z', '0050-03-04T12:00:00.000Z'],
    ['2026-01-02T03:04:05Z', '2026-01-02T03:04:05.000Z'],
    ['2026-01-02T03:04:05.123+05:30', '2026-01-01T21:34:05.123Z'],
    ['2026-01-02T03:04:05+0530', '2026-01-01T21:34:05.000Z'],
    ['Mon, 02 Jan 2006 15:04:05 GMT', '2006-01-02T15:04:05.000Z'],
    ['Mon, 2 Jan 2006 15:04:05 +0000', '2006-01-02T15:04:05.000Z'],
    ['02 Jan 2006 15:04 EST', '2006-01-02T20:04:00.000Z'],
    ['Tue, 29 Feb 0000 12:00:00 GMT', '0000-02-29T12:00:00.000Z'],
    ['Mon, 01 Jan 0050 00:00:00 +0000', '0050-01-01T00:00:00.000Z'],
    ['02 Jan 0050 15:04 EST', '0050-01-02T20:04:00.000Z'],
    ['02 Jan 0050 15:04:05Z', '0050-01-02T15:04:05.000Z'],
    ['02 Jan 0050 15:04z', '0050-01-02T15:04:00.000Z'],
    ['02 Jan 0099 15:04:05 +0530', '0099-01-02T09:34:05.000Z'],
  ])('reads %p', (value, iso) => {
    expect(parsePubDate(value)?.toISOString()).toBe(iso);
  });

  test.each([
    '+12026',
    '12026',
    '+012026-01-01',
    'Mon, 02 Jan 12006 15:04:05 GMT',
    'Episode 12',
    '1',
    '2024',
    '2026-02-30',
    'Mon, 30 Feb 2026 10:00:00 GMT',
    '2026-13-01',
    '2026-01-01T25:00:00Z',
    '2026-01-02 03:04:05+99:00',
    '2026-01-02 03:04:05+24:00',
    '2026-01-02 03:04:05-25:00',
    '2026-01-02 03:04:05+9900',
    'Mon, 02 Jan 2006 15:04:05 +9900',
    'Mon, 02 Jan 2006 15:04:05 +2400',
    'Mon, 02 Jan 2006 15:04:05 +0560',
    'Mon, 02 Jan 2006 15:04:05 -2500',
    '02 Jan 0050 15:04:05GMT',
    '02 Jan 0050 15:04:05BAD',
    'yesterday',
  ])('shows nothing for %p', value => {
    expect(parsePubDate(value)).toBeUndefined();
    expect(formatPubDate(value, now)).toBe('');
  });

  test("the row's time element carries a machine-readable date", () => {
    const item: IFeedItem = {
      guid: 'g',
      title: 'Ep',
      description: '',
      pubDate: 'Mon, 02 Jan 2006 15:04:05 GMT',
      enclosure: { link: 'https://example.com/e.mp3', duration: 60 },
    };

    const { container } = render(
      <ol>
        <Result result={item} onClick={jest.fn()} />
      </ol>
    );

    expect(container.querySelector('time')?.getAttribute('datetime')).toBe(
      '2006-01-02T15:04:05.000Z'
    );
  });

  test('keeps date-only ISO dates on the same local calendar day', () => {
    const parsed = parsePubDate('2026-01-01');
    expect(parsed?.getFullYear()).toBe(2026);
    expect(parsed?.getMonth()).toBe(0);
    expect(parsed?.getDate()).toBe(1);
    expect(parsed?.getTime()).toBe(new Date(2026, 0, 1).getTime());

    const formatted = formatPubDate('2026-01-01', now);
    expect(formatted).not.toMatch(/2025/);
    expect(formatted).toMatch(/Jan\s+1|1\s+Jan/);
  });

  test('preserves four-digit years before 100 for date-only ISO dates', () => {
    const parsed = parsePubDate('0050-03-04');
    expect(parsed?.getFullYear()).toBe(50);
    expect(parsed?.getMonth()).toBe(2);
    expect(parsed?.getDate()).toBe(4);
  });

  test('preserves four-digit years before 100 for timezone-less ISO and RFC 822 timestamps', () => {
    const isoLocal = parsePubDate('0050-03-04 12:00:00');
    expect(isoLocal?.getFullYear()).toBe(50);
    expect(isoLocal?.getMonth()).toBe(2);
    expect(isoLocal?.getDate()).toBe(4);
    expect(isoLocal?.getHours()).toBe(12);

    const rfcLocal = parsePubDate('02 Jan 0050 15:04');
    expect(rfcLocal?.getFullYear()).toBe(50);
    expect(rfcLocal?.getMonth()).toBe(0);
    expect(rfcLocal?.getDate()).toBe(2);
    expect(rfcLocal?.getHours()).toBe(15);
    expect(rfcLocal?.getMinutes()).toBe(4);
  });
});
