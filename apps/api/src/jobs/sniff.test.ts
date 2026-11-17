import { describe, expect, it } from 'vitest';
import { detectFormat } from './sniff.js';

const bytes = (...parts: (string | number[])[]) =>
  Buffer.concat(
    parts.map((p) => (typeof p === 'string' ? Buffer.from(p, 'latin1') : Buffer.from(p))),
  );

describe('detectFormat', () => {
  it.each([
    ['wav', bytes('RIFF', [0, 0, 0, 0], 'WAVE')],
    ['flac', bytes('fLaC', [0, 0, 0, 34])],
    ['ogg', bytes('OggS', [0, 2])],
    ['mp3', bytes('ID3', [4, 0, 0])],
    ['mp3', bytes([0xff, 0xfb, 0x90, 0x64])],
  ])('detects %s', (format, head) => {
    expect(detectFormat(head)).toBe(format);
  });

  it.each([
    ['RIFF without WAVE (e.g. AVI)', bytes('RIFF', [0, 0, 0, 0], 'AVI ')],
    ['text', bytes('hello world!')],
    ['empty', Buffer.alloc(0)],
    ['MPEG sync with reserved layer', bytes([0xff, 0xe0, 0, 0])],
  ])('rejects %s', (_name, head) => {
    expect(detectFormat(head)).toBeNull();
  });
});
