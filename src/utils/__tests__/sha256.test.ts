/**
 * The synchronous SHA-256 the feed parser names repeated episodes with: it
 * has to agree with the feed service's hashlib.sha256 on UTF-8 text.
 */
import { createHash } from 'crypto';

import { sha256Hex } from '../sha256';

const reference = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

describe('sha256Hex', () => {
  it('matches the published test vectors', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
    expect(sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).toBe(
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1'
    );
  });

  it('agrees with Node across block boundaries and long input', () => {
    for (const length of [1, 54, 55, 56, 57, 63, 64, 65, 119, 120, 128, 1000, 70_000]) {
      const text = 'x'.repeat(length);
      expect(sha256Hex(text)).toBe(reference(text));
    }
  });

  it('hashes the UTF-8 bytes, as Python encodes a str', () => {
    for (const text of [
      'https://cdn.example/épisode.mp3?a=1&b=2',
      'Ünïcödé — “quotes”',
      '日本語のポッドキャスト',
      'emoji 🎙️👩‍👩‍👧',
      'Wed, 01 Jan 2025 00:00:00 GMT',
    ]) {
      expect(sha256Hex(text)).toBe(reference(text));
    }
  });

  it('reads a lone surrogate as U+FFFD, as TextEncoder and Node do', () => {
    expect(sha256Hex('a\uD800b')).toBe(reference('a�b'));
    expect(sha256Hex('a\uD800b')).toBe(reference('a\uD800b'));
  });
});
