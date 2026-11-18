import { DRUM_HITS, STEMS, type ConversionResult, type DrumHit, type Stem } from '@streusel/shared';
import { DRUM_SAMPLES } from './drums.js';

/** One cycle is one 4/4 bar of 16 sixteenth-note cells. */
export const STEPS_PER_BAR = 16;
/** Above this many bar elements, a pattern string is split one element per line. */
const MAX_INLINE_ELEMENTS = 4;

const PITCHED_SOUNDS: Record<Exclude<Stem, 'drums'>, string> = {
  bass: 'sawtooth',
  vocals: 'triangle',
  other: 'triangle',
};

const NOTE_NAMES = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'] as const;

/** MIDI number → Strudel note name (MIDI 60 = c4). */
export function midiToName(midi: number): string {
  return `${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
}

export interface RenderOptions {
  bpm: number;
  /** Collapse runs of identical bars to `bar!n`. Off only in tests, to compare against the expanded form. */
  compress: boolean;
}

interface Grid {
  cell: number;
  bars: number;
}

function toCell(sec: number, grid: Grid): number {
  return Math.round(sec / grid.cell);
}

function makeGrid(result: ConversionResult, bpm: number): Grid {
  const cell = 60 / bpm / 4;
  // Round the duration to whole cells first, so a few ms past a bar line doesn't add a silent bar.
  const byDuration = Math.ceil(Math.round(result.durationSec / cell) / STEPS_PER_BAR);
  const lastCell = Math.max(-1, ...result.notes.map((n) => Math.round(n.startSec / cell)));
  const byEvents = Math.floor(lastCell / STEPS_PER_BAR) + 1;
  return { cell, bars: Math.max(1, byDuration, byEvents) };
}

/** Renders bars (each a list of 16-cell tokens, or null for a silent bar) as a `<…>` mini-notation string. */
function sequence(bars: string[], compress: boolean): string {
  const elements: string[] = [];
  for (let i = 0; i < bars.length;) {
    let run = 1;
    while (compress && i + run < bars.length && bars[i + run] === bars[i]) run++;
    elements.push(run > 1 ? `${bars[i]}!${run}` : bars[i]!);
    i += run;
  }
  if (elements.length <= MAX_INLINE_ELEMENTS) return `"<${elements.join(' ')}>"`;
  return '`<\n' + elements.map((e) => `    ${e}\n`).join('') + '  >`';
}

function bar(tokens: string[]): string {
  return tokens.every((t) => t === '~') ? '~' : `[${tokens.join(' ')}]`;
}

function drumLines(result: ConversionResult, grid: Grid, compress: boolean): string[] {
  const cellsByHit = new Map<DrumHit, Set<number>>();
  for (const n of result.notes) {
    if (n.kind !== 'drum') continue;
    const cells = cellsByHit.get(n.hit) ?? new Set<number>();
    cells.add(toCell(n.startSec, grid));
    cellsByHit.set(n.hit, cells);
  }
  const lines: string[] = [];
  for (const hit of DRUM_HITS) {
    const cells = cellsByHit.get(hit);
    if (!cells) continue;
    const sample = DRUM_SAMPLES[hit];
    const bars: string[] = [];
    for (let b = 0; b < grid.bars; b++) {
      const tokens: string[] = [];
      for (let s = 0; s < STEPS_PER_BAR; s++) {
        tokens.push(cells.has(b * STEPS_PER_BAR + s) ? sample : '~');
      }
      bars.push(bar(tokens));
    }
    lines.push(`s(${sequence(bars, compress)}),`);
  }
  return lines;
}

interface Onset {
  midis: Set<number>;
  durCells: number;
}

function pitchedLine(
  result: ConversionResult,
  stem: Exclude<Stem, 'drums'>,
  grid: Grid,
  compress: boolean,
): string | null {
  const onsets = new Map<number, Onset>();
  for (const n of result.notes) {
    if (n.kind !== 'pitched' || n.stem !== stem) continue;
    const at = toCell(n.startSec, grid);
    const dur = Math.max(1, Math.round((n.endSec - n.startSec) / grid.cell));
    const o = onsets.get(at) ?? { midis: new Set<number>(), durCells: 0 };
    o.midis.add(n.midi);
    o.durCells = Math.max(o.durCells, dur);
    onsets.set(at, o);
  }
  if (onsets.size === 0) return null;

  const starts = [...onsets.keys()].sort((a, b) => a - b);
  const bars: string[] = [];
  for (let b = 0; b < grid.bars; b++) {
    const tokens: string[] = [];
    const barStart = b * STEPS_PER_BAR;
    const barEnd = barStart + STEPS_PER_BAR;
    for (let at = barStart; at < barEnd;) {
      const o = onsets.get(at);
      if (!o) {
        tokens.push('~');
        at++;
        continue;
      }
      const next = starts.find((s) => s > at) ?? Infinity;
      const dur = Math.min(o.durCells, next - at, barEnd - at);
      const names = [...o.midis].sort((x, y) => x - y).map(midiToName);
      const head = names.length === 1 ? names[0]! : `[${names.join(',')}]`;
      tokens.push(dur > 1 ? `${head}@${dur}` : head);
      at += dur;
    }
    bars.push(bar(tokens));
  }
  return `note(${sequence(bars, compress)}).s("${PITCHED_SOUNDS[stem]}"),`;
}

export function render(result: ConversionResult, { bpm, compress }: RenderOptions): string {
  const header = `setcps(${bpm}/60/4)\n\n`;
  const grid = makeGrid(result, bpm);
  const blocks: string[] = [];
  for (const stem of STEMS) {
    const lines =
      stem === 'drums'
        ? drumLines(result, grid, compress)
        : [pitchedLine(result, stem, grid, compress)].filter((l): l is string => l !== null);
    if (lines.length === 0) continue;
    blocks.push(`  // ${stem}\n` + lines.map((l) => `  ${l}\n`).join(''));
  }
  if (blocks.length === 0) {
    return header + '// The conversion found no notes. Start writing your pattern here.\nsilence\n';
  }
  return header + 'stack(\n' + blocks.join('') + ')\n';
}
