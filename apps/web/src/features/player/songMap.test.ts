import { describe, expect, it } from 'vitest';
import { barOf, formatTime, parseSongMap, sectionAt, spanFor } from './songMap';

const LINE =
  '// Song map: intro 30 | build 30 | drop 20 | breakdown 10 | build2 10 | drop2 40 | outro 14';

describe('parseSongMap (#173)', () => {
  it('reads sections and their first bars', () => {
    const map = parseSongMap(`setcpm(30)\n  ${LINE}\r\ns("bd")`)!;
    expect(map.bars).toBe(154);
    expect(map.sections).toHaveLength(7);
    expect(map.sections[2]).toEqual({ name: 'drop', start: 60, bars: 20 });
    expect(sectionAt(map, 59)?.name).toBe('build');
    expect(sectionAt(map, 153)?.name).toBe('outro');
    expect(sectionAt(map, 154)).toBeUndefined();
  });

  it('uses the first line, allows names with spaces, and cuts long ones', () => {
    expect(parseSongMap('// Song map: first drop 8\n// Song map: b 4')?.sections).toEqual([
      { name: 'first drop', start: 0, bars: 8 },
    ]);
    expect(parseSongMap(`// Song map: ${'🎵'.repeat(50)} 8`)?.sections[0]?.name).toBe(
      '🎵'.repeat(40),
    );
  });

  it.each([
    'intro',
    'intro 0',
    'intro -4',
    'intro 1.5',
    'intro 1e3',
    '8',
    '',
    'a 4 |',
    'a 4 || b 4',
    'a 10001',
    'a 9999 | b 2',
    Array.from({ length: 65 }, () => 'a 1').join('|'),
  ])('ignores an unreadable map: %s', (body) => {
    expect(parseSongMap(`// Song map: ${body}`)).toBeNull();
  });

  it('ignores code without one, and a line that is not a comment', () => {
    expect(parseSongMap('s("bd")')).toBeNull();
    expect(parseSongMap('Song map: a 4')).toBeNull();
    expect(parseSongMap('// Song map, 154 bars:\n// intro 30 | build 30')).toBeNull();
  });
});

it('spans 64 bars, doubling to fit, and formats bars and times', () => {
  expect(spanFor(63)).toBe(64);
  expect(spanFor(64)).toBe(128);
  expect(spanFor(0, 128)).toBe(128);
  expect(barOf(2.9999999)).toBe(3);
  expect(barOf(2.9)).toBe(2);
  expect(formatTime(117.9)).toBe('1:57');
});
