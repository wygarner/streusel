import {
  DRUM_HITS,
  HEADER_DETAILS,
  INSTRUMENT_COLORS,
  INSTRUMENT_LABELS,
  VOLUME_SLIDER,
  type ConversionResult,
  type DrumHit,
  type Instrument,
  type Stem,
} from '@streusel/shared';
import { DRUM_SAMPLES } from './drums.js';

/** One cycle is one 4/4 bar of 16 sixteenth-note cells. */
export const STEPS_PER_BAR = 16;
/** Above this many bar elements, a pattern string is split one element per line. */
const MAX_INLINE_ELEMENTS = 4;

/**
 * Which stems become which instrument (code standard, #68). Vocals are never rendered: Streusel doesn't
 * transcribe vocals (#66), and older results that still carry vocal notes have them dropped here.
 */
const PITCHED: {
  stem: Exclude<Stem, 'drums' | 'vocals'>;
  instrument: Instrument;
  sound: string;
}[] = [
  { stem: 'bass', instrument: 'bass', sound: 'sawtooth' },
  // Until #66 splits rhythm from lead, a guitar stem is one `guitar` part. Built-in synths only, so
  // the sound always loads (the original timbre is a non-goal).
  { stem: 'guitar', instrument: 'guitar', sound: 'square' },
  { stem: 'piano', instrument: 'keys', sound: 'triangle' },
  { stem: 'other', instrument: 'other', sound: 'triangle' },
];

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

/** One `name: s(...)` field per non-empty hit type, in DRUM_HITS order. */
function drumParts(result: ConversionResult, grid: Grid, compress: boolean): string[] {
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
    lines.push(`${hit}: s(${sequence(bars, compress)}),`);
  }
  return lines;
}

interface Onset {
  midis: Set<number>;
  durCells: number;
}

/** The `note(...)` pattern for one pitched stem, or null when it has no notes. */
function pitchedPattern(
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
  return `note(${sequence(bars, compress)})`;
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const volume = () =>
  `.gain(slider(${VOLUME_SLIDER.value}, ${VOLUME_SLIDER.min}, ${VOLUME_SLIDER.max}))`;
const color = (instrument: Instrument) => `.color("${INSTRUMENT_COLORS[instrument]}")`;

/**
 * Renders a result in the Streusel code standard (#68): metadata header, `setcpm`, one named group per
 * instrument, then a mix with one line per instrument (fixed colour, volume slider) and a piano roll.
 * Commenting out a part's line in its group mutes that part; commenting out a mix line mutes the instrument.
 */
export function render(result: ConversionResult, { bpm, compress }: RenderOptions): string {
  const header = `// @details ${HEADER_DETAILS.import}\nsetcpm(${bpm}/4)\n\n`;
  const grid = makeGrid(result, bpm);
  const groups: string[] = [];
  const mix: string[] = [];

  const drums = drumParts(result, grid, compress);
  if (drums.length > 0) {
    groups.push(
      `// ${capitalize(INSTRUMENT_LABELS.drums)}: one part per line\nconst drums = {\n` +
        drums.map((l) => `  ${l}\n`).join('') +
        '}\n',
    );
    mix.push(`stack(...Object.values(drums))${color('drums')}${volume()},`);
  }
  for (const { stem, instrument, sound } of PITCHED) {
    const pattern = pitchedPattern(result, stem, grid, compress);
    if (pattern === null) continue;
    groups.push(
      `// ${capitalize(INSTRUMENT_LABELS[instrument])}\nconst ${instrument} = ${pattern}.s("${sound}")\n`,
    );
    mix.push(`${instrument}${color(instrument)}${volume()},`);
  }

  if (mix.length === 0) {
    return (
      header +
      '// The conversion found no notes. Start writing your pattern here.\nsilence.pianoroll()\n'
    );
  }
  return (
    header +
    groups.join('\n') +
    '\n// Mix: one line per instrument. Comment a line out to mute that instrument.\n' +
    'stack(\n' +
    mix.map((l) => `  ${l}\n`).join('') +
    ').pianoroll()\n'
  );
}
