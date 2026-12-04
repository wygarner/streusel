// A track's sections (#173). In Create they come from the playlist section's `section` row (#221),
// read from the syntax tree: never evaluated.

export interface Section {
  name: string;
  /** First bar, counted from 0. */
  start: number;
  bars: number;
}
export interface SongMap {
  sections: Section[];
  bars: number;
}

/** The section holding this bar (counted from 0). */
export const sectionAt = (map: SongMap, bar: number): Section | undefined =>
  map.sections.find((s) => bar >= s.start && bar < s.start + s.bars);

/** The bar (counted from 0) of a cycle. The tolerance absorbs the scheduler's rounding. */
export const barOf = (cycle: number): number => Math.max(0, Math.floor(cycle + 1e-6));

export function formatTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}
