import { parsePubDate } from '../Result';

/**
 * Regression tests for ISO 8601 year 0000 leap‑day handling.
 * The parser should correctly recognise 0000‑02‑29 as a valid date and
 * reject impossible dates such as 0000‑02‑30. It should also handle a few
 * surrounding centuries to ensure the year‑zero logic does not affect other
 * years.
 */
describe('parsePubDate ISO‑8601 year 0000 edge cases', () => {
  test('valid leap day in year 0000', () => {
    const d = parsePubDate('0000-02-29T00:00:00Z');
    expect(d?.toISOString()).toBe('0000-02-29T00:00:00.000Z');
  });

  test('invalid day in year 0000', () => {
    expect(parsePubDate('0000-02-30T00:00:00Z')).toBeUndefined();
  });

  test('century non‑leap year 0100 should reject Feb 29', () => {
    expect(parsePubDate('0100-02-29T00:00:00Z')).toBeUndefined();
  });

  test('valid leap year 0400 Feb 29', () => {
    const d = parsePubDate('0400-02-29T00:00:00Z');
    expect(d?.toISOString()).toBe('0400-02-29T00:00:00.000Z');
  });
});

