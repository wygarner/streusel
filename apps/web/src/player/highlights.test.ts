import { describe, expect, it } from 'vitest';
import { MAX_HIGHLIGHTS } from '../protocol/player';
import { activeRanges, rangesKey } from './highlights';

// Shaped like Strudel haps: `whole.begin` and `endClipped` may be Fractions (objects with valueOf).
const frac = (n: number) => ({ valueOf: () => n });
const hap = (begin: number, end: number, locations: unknown) => ({
  whole: { begin: frac(begin) },
  endClipped: frac(end),
  context: { locations },
});

describe('activeRanges', () => {
  it('returns the locations of events sounding at the time, sorted and de-duplicated', () => {
    const haps = [
      hap(0, 0.25, [{ start: 10, end: 12 }]),
      hap(0.25, 0.5, [
        { start: 13, end: 15 },
        { start: 3, end: 5 },
      ]),
      hap(0.25, 0.75, [{ start: 13, end: 15 }]),
      hap(0.5, 0.75, [{ start: 16, end: 18 }]),
    ];
    expect(activeRanges(haps, 0.3)).toEqual([
      [3, 5],
      [13, 15],
    ]);
    // An event ends exactly when the next begins: only the next one is active.
    expect(activeRanges(haps, 0.5)).toEqual([
      [13, 15],
      [16, 18],
    ]);
    expect(activeRanges(haps, 1)).toEqual([]);
  });

  it('ignores malformed events and locations', () => {
    const haps = [
      null,
      'x',
      { whole: null, endClipped: 1, context: { locations: [{ start: 0, end: 1 }] } },
      hap(0, 1, 'nope'),
      hap(0, 1, [null, { start: 5, end: 5 }, { start: -1, end: 2 }, { start: 1.5, end: 3 }]),
      hap(0, 1, [
        { start: 0, end: 2_000_000 },
        { start: '1', end: 4 },
      ]),
      { whole: { begin: 0 }, endClipped: 1 },
      hap(0, 1, [{ start: 7, end: 9 }]),
    ];
    expect(activeRanges(haps, 0.5)).toEqual([[7, 9]]);
  });

  it(`sends at most ${MAX_HIGHLIGHTS} ranges`, () => {
    const many = Array.from({ length: MAX_HIGHLIGHTS + 50 }, (_, i) =>
      hap(0, 1, [{ start: i * 2, end: i * 2 + 1 }]),
    );
    const ranges = activeRanges(many, 0.5);
    expect(ranges).toHaveLength(MAX_HIGHLIGHTS);
    expect(ranges[0]).toEqual([0, 1]);
  });

  it('keys a range list so unchanged frames post nothing', () => {
    expect(
      rangesKey([
        [1, 2],
        [3, 4],
      ]),
    ).toBe(
      rangesKey([
        [1, 2],
        [3, 4],
      ]),
    );
    expect(rangesKey([[1, 2]])).not.toBe(rangesKey([[1, 3]]));
    expect(rangesKey([])).toBe('');
  });
});
