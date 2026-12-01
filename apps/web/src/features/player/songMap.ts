// A track's sections, from one comment line read as text (#173): never evaluated.
//   // Song map: intro 30 | build 30 | drop 20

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

export const MAX_SECTIONS = 64;
export const MAX_SONG_BARS = 10_000;
export const MAX_SECTION_NAME = 40;

/** The first `// Song map:` line's sections, or null when there is none or it can't be read. */
export function parseSongMap(code: string): SongMap | null {
  const line = /^[ \t]*\/\/[ \t]*song map:(.*)$/im.exec(code)?.[1];
  if (line === undefined) return null;
  const parts = line.split('|');
  if (parts.length > MAX_SECTIONS) return null;
  const sections: Section[] = [];
  let start = 0;
  for (const part of parts) {
    const words = part.trim().split(/\s+/);
    const count = words.pop() ?? '';
    const name = words.join(' ');
    const bars = /^\d{1,5}$/.test(count) ? Number(count) : 0;
    if (!name || bars < 1 || start + bars > MAX_SONG_BARS) return null;
    sections.push({ name: [...name].slice(0, MAX_SECTION_NAME).join(''), start, bars });
    start += bars;
  }
  return { sections, bars: start };
}

/** The section holding this bar (counted from 0). */
export const sectionAt = (map: SongMap, bar: number): Section | undefined =>
  map.sections.find((s) => bar >= s.start && bar < s.start + s.bars);

export const DEFAULT_SPAN = 64;
/** Bars the seek bar spans without a song map: 64, doubled until `bar` fits. */
export function spanFor(bar: number, atLeast = DEFAULT_SPAN): number {
  let span = atLeast;
  while (span <= bar) span *= 2;
  return span;
}

/** The bar (counted from 0) of a cycle. The tolerance absorbs the scheduler's rounding. */
export const barOf = (cycle: number): number => Math.max(0, Math.floor(cycle + 1e-6));

export function formatTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}
