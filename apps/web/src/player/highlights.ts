// Which parts of the evaluated code are sounding now (#97). Runs in the sandboxed player. Strudel tags
// each event with `context.locations` ({ start, end } offsets into the evaluated code); this picks the
// events active at `time` and returns their ranges, ready for a `highlight` message.
import { MAX_HIGHLIGHTS, type HighlightRange } from '../protocol/player';

const MAX_OFFSET = 1_000_000;

interface HapLike {
  whole?: { begin?: unknown } | null;
  endClipped?: unknown;
  context?: { locations?: unknown } | null;
}

const num = (value: unknown): number => {
  // Strudel times are Fractions; `valueOf()` gives a number.
  const n = typeof value === 'object' && value !== null ? Number(value.valueOf()) : Number(value);
  return Number.isFinite(n) ? n : NaN;
};

const isOffset = (n: unknown): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= MAX_OFFSET;

/** Sorted, de-duplicated ranges of the events whose `whole` spans `time`, at most `MAX_HIGHLIGHTS`. */
export function activeRanges(haps: readonly unknown[], time: number): HighlightRange[] {
  const seen = new Set<string>();
  const ranges: HighlightRange[] = [];
  for (const item of haps) {
    const hap = item as HapLike | null;
    if (!hap || typeof hap !== 'object' || !hap.whole) continue;
    const begin = num(hap.whole.begin);
    const end = num(hap.endClipped);
    if (!(begin <= time && time < end)) continue;
    const locations = hap.context?.locations;
    if (!Array.isArray(locations)) continue;
    for (const loc of locations as unknown[]) {
      const { start, end: stop } = (loc ?? {}) as { start?: unknown; end?: unknown };
      if (!isOffset(start) || !isOffset(stop) || start >= stop) continue;
      const key = `${start}:${stop}`;
      if (seen.has(key)) continue;
      seen.add(key);
      ranges.push([start, stop]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return ranges.slice(0, MAX_HIGHLIGHTS);
}

/** A stable key for a range list, to post only when the set changes. */
export const rangesKey = (ranges: readonly HighlightRange[]): string =>
  ranges.map(([from, to]) => `${from}-${to}`).join(',');
