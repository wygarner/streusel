import {
  DRUM_HITS,
  HEADER_DETAILS,
  INSTRUMENT_COLORS,
  INSTRUMENTS,
  VOLUME_SLIDER,
  type ConversionResult,
  type DrumHit,
  type Instrument,
  type NoteEvent,
} from '@streusel/shared';
import { DRUM_SAMPLES } from './drums.js';
import { nameChords } from './structure/chords.js';
import { chordalShare, splitGuitar, type PitchedNote } from './structure/roles.js';
import {
  sectionNames,
  sectionOccurrences,
  sectionSignature,
  type SectionOccurrence,
} from './structure/sections.js';
import { renderChords } from './structure/strums.js';

export const STEPS_PER_BAR = 16;
const MAX_INLINE_ELEMENTS = 4;
const NOTE_NAMES = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'] as const;

export function midiToName(midi: number): string {
  return `${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
}

export interface RenderOptions {
  bpm: number;
  compress: boolean;
}

interface Grid {
  cell: number;
  bars: number;
  origin: number;
}

interface SongParts {
  drums: Extract<NoteEvent, { kind: 'drum' }>[];
  bass: PitchedNote[];
  rhythmGuitar?: PitchedNote[];
  leadGuitar?: PitchedNote[];
  guitar?: PitchedNote[];
  keys: PitchedNote[];
  other: PitchedNote[];
}

const toCell = (sec: number, grid: Grid) => Math.round((sec - grid.origin) / grid.cell);

function sequence(bars: string[], compress: boolean): string {
  const elements: string[] = [];
  for (let index = 0; index < bars.length;) {
    let run = 1;
    while (compress && bars[index + run] === bars[index]) run++;
    elements.push(run > 1 ? `${bars[index]}!${run}` : bars[index]!);
    index += run;
  }
  if (elements.length <= MAX_INLINE_ELEMENTS) return `"<${elements.join(' ')}>"`;
  return '`<\n' + elements.map((element) => `    ${element}\n`).join('') + '  >`';
}

const bar = (tokens: string[]) =>
  tokens.every((token) => token === '~') ? '~' : `[${tokens.join(' ')}]`;

function songParts(result: ConversionResult): SongParts {
  const pitched = result.notes.filter((note): note is PitchedNote => note.kind === 'pitched');
  const roles = splitGuitar(pitched.filter((note) => note.stem === 'guitar'));
  return {
    drums: result.notes.filter(
      (note): note is Extract<NoteEvent, { kind: 'drum' }> => note.kind === 'drum',
    ),
    bass: pitched.filter((note) => note.stem === 'bass'),
    ...(roles.kind === 'split'
      ? { rhythmGuitar: roles.rhythmGuitar, leadGuitar: roles.leadGuitar }
      : { guitar: roles.guitar }),
    keys: pitched.filter((note) => note.stem === 'piano'),
    other: pitched.filter((note) => note.stem === 'other'),
  };
}

function inSection<T extends NoteEvent>(notes: T[], section: SectionOccurrence): T[] {
  return notes.filter(
    (note) => note.startSec >= section.startSec && note.startSec < section.endSec,
  );
}

function drumParts(notes: SongParts['drums'], grid: Grid, compress: boolean): string[] {
  const cellsByHit = new Map<DrumHit, Set<number>>();
  for (const note of notes) {
    const cell = toCell(note.startSec, grid);
    if (cell < 0 || cell >= grid.bars * STEPS_PER_BAR) continue;
    const cells = cellsByHit.get(note.hit) ?? new Set<number>();
    cells.add(cell);
    cellsByHit.set(note.hit, cells);
  }
  const lines: string[] = [];
  for (const hit of DRUM_HITS) {
    const cells = cellsByHit.get(hit);
    if (!cells?.size) continue;
    const bars = Array.from({ length: grid.bars }, (_, b) =>
      bar(
        Array.from({ length: STEPS_PER_BAR }, (_, step) =>
          cells.has(b * STEPS_PER_BAR + step) ? DRUM_SAMPLES[hit] : '~',
        ),
      ),
    );
    lines.push(`${hit}: s(${sequence(bars, compress)}),`);
  }
  return lines;
}

function notePattern(notes: PitchedNote[], grid: Grid, compress: boolean): string | null {
  const onsets = new Map<number, { midis: Set<number>; durCells: number }>();
  for (const note of notes) {
    const at = toCell(note.startSec, grid);
    if (at < 0 || at >= grid.bars * STEPS_PER_BAR) continue;
    const onset = onsets.get(at) ?? { midis: new Set<number>(), durCells: 0 };
    onset.midis.add(note.midi);
    onset.durCells = Math.max(
      onset.durCells,
      Math.max(1, Math.round((note.endSec - note.startSec) / grid.cell)),
    );
    onsets.set(at, onset);
  }
  if (onsets.size === 0) return null;
  const starts = [...onsets.keys()].sort((a, b) => a - b);
  const bars: string[] = [];
  for (let b = 0; b < grid.bars; b++) {
    const tokens: string[] = [];
    const start = b * STEPS_PER_BAR;
    const end = start + STEPS_PER_BAR;
    for (let at = start; at < end;) {
      const onset = onsets.get(at);
      if (!onset) {
        tokens.push('~');
        at++;
        continue;
      }
      const next = starts.find((candidate) => candidate > at) ?? Infinity;
      const duration = Math.min(onset.durCells, next - at, end - at);
      const names = [...onset.midis].sort((a, b) => a - b).map(midiToName);
      const head = names.length === 1 ? names[0]! : `[${names.join(',')}]`;
      tokens.push(duration > 1 ? `${head}@${duration}` : head);
      at += duration;
    }
    bars.push(bar(tokens));
  }
  return `note(${sequence(bars, compress)})`;
}

const soundFor: Record<Exclude<Instrument, 'drums'>, string> = {
  bass: 'sawtooth',
  rhythmGuitar: 'square',
  leadGuitar: 'square',
  guitar: 'square',
  keys: 'triangle',
  other: 'triangle',
};

function pitchedPart(
  instrument: Exclude<Instrument, 'drums'>,
  notes: PitchedNote[],
  bass: PitchedNote[],
  section: SectionOccurrence,
  grid: Grid,
  compress: boolean,
): { code: string; chordNames?: string[] } | null {
  if (notes.length === 0) return null;
  const canBeChords =
    instrument === 'rhythmGuitar' ||
    ((instrument === 'keys' || instrument === 'other') && chordalShare(notes) >= 0.6);
  if (canBeChords) {
    const chords = nameChords(notes, bass, section.endSec);
    if (chords) {
      return {
        code: renderChords(
          chords,
          grid.origin,
          grid.bars,
          grid.cell,
          soundFor[instrument],
          compress,
        ),
        chordNames: [...new Set(chords.map((chord) => chord.name))],
      };
    }
  }
  const pattern = notePattern(notes, grid, compress);
  return pattern ? { code: `${pattern}.s("${soundFor[instrument]}")` } : null;
}

function renderSection(
  name: string,
  section: SectionOccurrence,
  parts: SongParts,
  bpm: number,
  compress: boolean,
): { code: string; instruments: Set<Instrument> } {
  const grid = { cell: 60 / bpm / 4, bars: section.bars, origin: section.originSec };
  const lines: string[] = [];
  const instruments = new Set<Instrument>();
  const drums = drumParts(inSection(parts.drums, section), grid, compress);
  if (drums.length) {
    instruments.add('drums');
    lines.push('  drums: {', ...drums.map((line) => `    ${line}`), '  },');
  }
  const bass = inSection(parts.bass, section);
  for (const instrument of INSTRUMENTS.filter(
    (candidate): candidate is Exclude<Instrument, 'drums'> => candidate !== 'drums',
  )) {
    const source = parts[instrument];
    if (!source) continue;
    const pattern = pitchedPart(
      instrument,
      inSection(source, section),
      bass,
      section,
      grid,
      compress,
    );
    if (!pattern) continue;
    instruments.add(instrument);
    if (pattern.chordNames) lines.push(`  // Chords: ${pattern.chordNames.join(', ')}`);
    lines.push(`  ${instrument}: ${pattern.code},`);
  }
  return {
    code: `// Section ${name}\nconst ${name} = {\n${lines.join('\n')}\n}\n`,
    instruments,
  };
}

const volume = () =>
  `.gain(slider(${VOLUME_SLIDER.value}, ${VOLUME_SLIDER.min}, ${VOLUME_SLIDER.max}))`;

export function render(result: ConversionResult, { bpm, compress }: RenderOptions): string {
  const header = `// @details ${HEADER_DETAILS.import}\nsetcpm(${bpm}/4)\n\n`;
  const notes = result.notes.filter((note) => note.kind === 'drum' || note.stem !== 'vocals');
  if (notes.length === 0) {
    return (
      header +
      '// The conversion found no notes. Start writing your pattern here.\nsilence.pianoroll()\n'
    );
  }

  const parts = songParts(result);
  const occurrences = sectionOccurrences(result, bpm);
  const signatures = occurrences.map((section) => sectionSignature(notes, section, bpm));
  const names = sectionNames(occurrences, signatures);
  const definitions = new Map<string, ReturnType<typeof renderSection>>();
  occurrences.forEach((section, index) => {
    const name = names[index]!;
    if (!definitions.has(name))
      definitions.set(name, renderSection(name, section, parts, bpm, compress));
  });
  const instruments = new Set<Instrument>();
  for (const definition of definitions.values()) {
    for (const instrument of definition.instruments) instruments.add(instrument);
  }
  if (instruments.size === 0) {
    return (
      header +
      '// The conversion found no notes. Start writing your pattern here.\nsilence.pianoroll()\n'
    );
  }

  const song = occurrences.map((section, index) => `[${section.bars}, ${names[index]}]`).join(', ');
  const helper =
    '// Arrangement: section, length in bars. To hear one section alone, replace song with [[bars, A]].\n' +
    `const song = [${song}]\n` +
    'const group = (g) => g === undefined ? silence : Object.getPrototypeOf(g) === Object.prototype ? stack(...Object.values(g)) : g\n' +
    'const play = (part) => arrange(...song.map(([bars, section]) => [bars, group(part(section))]))\n';
  const mix = INSTRUMENTS.filter((instrument) => instruments.has(instrument)).map(
    (instrument) =>
      `  play((section) => section.${instrument}).color("${INSTRUMENT_COLORS[instrument]}")${volume()},`,
  );
  return (
    header +
    [...definitions.values()].map((definition) => definition.code).join('\n') +
    '\n' +
    helper +
    '\n// Mix: one line per instrument. Comment a line out to mute it everywhere.\n' +
    `stack(\n${mix.join('\n')}\n).pianoroll()\n`
  );
}
