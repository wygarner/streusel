import { ConversionResult, type NoteEvent } from '@streusel/shared';
import { describe, expect, it } from 'vitest';
import { generatePattern } from '../generate.js';
import { evaluateHeadless } from '../headless.js';
import { checkStandard } from '../standard.js';
import { nameChords, SUPPORTED_CHORD } from './chords.js';
import { splitGuitar, type PitchedNote } from './roles.js';
import { sectionNames, sectionOccurrences, type SectionOccurrence } from './sections.js';
import { renderChords } from './strums.js';

const pitched = (
  stem: PitchedNote['stem'],
  startSec: number,
  midi: number,
  endSec = startSec + 0.45,
): PitchedNote => ({ kind: 'pitched', stem, startSec, endSec, midi, velocity: 0.8 });

const triad = (stem: PitchedNote['stem'], at: number, notes: number[], end = at + 1.9) =>
  notes.map((midi, index) => pitched(stem, at + index * 0.006, midi, end));

describe('guitar roles', () => {
  it('splits chord attacks from a high single-note line', () => {
    const rhythm = [0, 2, 4, 6].flatMap((at) => triad('guitar', at, [48, 52, 55]));
    const lead = [1, 3, 5, 7].map((at, index) => pitched('guitar', at, 72 + index));
    expect(splitGuitar([...rhythm, ...lead])).toMatchObject({
      kind: 'split',
      rhythmGuitar: expect.arrayContaining(rhythm),
      leadGuitar: expect.arrayContaining(lead),
    });
  });

  it('keeps ambiguous or single-role guitar in one part', () => {
    const notes = [0, 1, 2, 3].map((at) => pitched('guitar', at, 60 + at));
    expect(splitGuitar(notes)).toEqual({ kind: 'single', guitar: notes });
  });
});

describe('chord naming', () => {
  it('recognizes supported qualities and slash bass', () => {
    const notes = [
      ...triad('piano', 0, [60, 64, 67]),
      ...triad('piano', 2, [57, 60, 64, 67]),
      ...triad('piano', 4, [55, 59, 62, 65]),
    ];
    const bass = [pitched('bass', 0, 52, 2), pitched('bass', 2, 45, 4), pitched('bass', 4, 55, 6)];
    const named = nameChords(notes, bass, 6)!;
    expect(named.map((chord) => chord.name)).toEqual(['C/E', 'Am7', 'G7']);
    for (const chord of named) expect(chord.name).toMatch(SUPPORTED_CHORD);
  });

  it('returns null when a cluster cannot be named confidently', () => {
    expect(nameChords(triad('piano', 0, [60, 61, 62, 63, 64, 65, 66]), [], 2)).toBeNull();
  });

  it('gets the root and major/minor quality right in at least 90% of known bars', () => {
    const progression = [
      ['C', [60, 64, 67]],
      ['Am', [57, 60, 64]],
      ['F', [53, 57, 60]],
      ['G', [55, 59, 62]],
      ['Dm', [50, 53, 57]],
      ['Em', [52, 55, 59]],
      ['C', [60, 64, 67]],
      ['F', [53, 57, 60]],
      ['Am', [57, 60, 64]],
      ['G', [55, 59, 62]],
    ] as const;
    const named = nameChords(
      progression.flatMap(([, midis], bar) => triad('piano', bar * 2 + 0.008, [...midis])),
      [],
      progression.length * 2,
    )!;
    const expected = progression.map(([name]) => name);
    const correct = named.filter((chord, index) => chord.name === expected[index]).length;
    expect(correct / expected.length).toBeGreaterThanOrEqual(0.9);
    expect(named.every((chord) => SUPPORTED_CHORD.test(chord.name))).toBe(true);
  });
});

describe('section names', () => {
  it('letters first appearances, reuses close repeats, and creates variants over 25%', () => {
    const occurrence = (group: number): SectionOccurrence => ({
      startSec: 0,
      endSec: 8,
      originSec: 0,
      bars: 4,
      group,
    });
    expect(
      sectionNames(
        [occurrence(4), occurrence(8), occurrence(4), occurrence(8), occurrence(8)],
        [
          ['a', 'b', 'c', 'd'],
          ['e', 'f', 'g', 'h'],
          ['a', 'b', 'x', 'd'],
          ['e', 'x', 'y', 'h'],
          ['e', 'x', 'y', 'h'],
        ],
      ),
    ).toEqual(['A', 'B', 'A', 'B2', 'B2']);
  });

  it('puts pickup notes in the partial bar before the first downbeat', () => {
    const result = ConversionResult.parse({
      durationSec: 5.5,
      tempoBpm: 120,
      downbeatSec: 1.5,
      sections: [{ startSec: 1.5, endSec: 5.5, group: 0 }],
      notes: [pitched('bass', 0.5, 36)],
    });
    expect(sectionOccurrences(result, 120)[0]).toMatchObject({
      startSec: 0,
      originSec: -0.5,
      bars: 3,
    });
  });
});

describe('strum rendering', () => {
  const chord = (onsets: number[]) => ({
    name: 'C',
    root: 0,
    startSec: 0,
    endSec: 2,
    onsets,
  });

  it('uses a separate grid mask for readable strums', () => {
    expect(renderChords([chord([0, 0.5, 1, 1.5])], 0, 1, 0.125, 'square', true)).toContain(
      '.struct(',
    );
  });

  it('holds sustained harmony and an over-dense rhythm instead of inventing strums', () => {
    expect(renderChords([chord([0])], 0, 1, 0.125, 'square', true)).not.toContain('.struct(');
    expect(
      renderChords(
        [chord(Array.from({ length: 13 }, (_, index) => index * 0.125))],
        0,
        1,
        0.125,
        'square',
        true,
      ),
    ).not.toContain('.struct(');
  });
});

function structuredResult(): ConversionResult {
  const notes: NoteEvent[] = [];
  const roots = [48, 53, 48, 53]; // A B A B, two bars each
  for (let section = 0; section < 4; section++) {
    const start = section * 4;
    const root = roots[section]!;
    notes.push({ kind: 'drum', stem: 'drums', startSec: start + 0.008, hit: 'kick', velocity: 1 });
    for (let bar = 0; bar < 2; bar++) {
      const at = start + bar * 2;
      notes.push(pitched('bass', at + 0.006, root - 24, at + 1.8));
      for (const strum of [0, 0.5, 1, 1.5]) {
        notes.push(
          ...triad('piano', at + strum, [root + 12, root + 16, root + 19], at + strum + 0.4),
        );
      }
      notes.push(...triad('guitar', at + 0.01, [root, root + 4, root + 7], at + 1.8));
      notes.push(pitched('guitar', at + 1, root + 24, at + 1.4));
    }
  }
  // Old vocal data is accepted but never rendered.
  notes.push(pitched('vocals', 0, 84, 16));
  return ConversionResult.parse({
    durationSec: 16,
    tempoBpm: 120,
    downbeatSec: 0,
    sections: [
      { startSec: 0, endSec: 4, group: 7 },
      { startSec: 4, endSec: 8, group: 2 },
      { startSec: 8, endSec: 12, group: 7 },
      { startSec: 12, endSec: 16, group: 2 },
    ],
    notes,
  });
}

describe('structured rendering', () => {
  it('writes repeated lettered sections once and plays the arrangement in order', async () => {
    const { code } = generatePattern(structuredResult());
    expect(code.match(/^const A =/gm)).toHaveLength(1);
    expect(code.match(/^const B =/gm)).toHaveLength(1);
    expect(code).toContain('const song = [[2, A], [2, B], [2, A], [2, B]]');
    expect(code).not.toMatch(/intro|verse|chorus|bridge|outro/i);
    expect(code).toContain('rhythmGuitar: chord(');
    expect(code).toContain('leadGuitar: note(');
    expect(code).not.toMatch(/vocal/i);
    expect(checkStandard(code, { kind: 'import' })).toEqual({ ok: true, failures: [] });

    const { events } = await evaluateHeadless(code, { cycles: 8 });
    const kicks = events.filter((event) => event.value.s === 'bd').map((event) => event.cycleStart);
    expect(kicks).toEqual([0, 2, 4, 6]);
    expect(events.length).toBeGreaterThan(0);
  });

  it('keeps known strum onsets on the sixteenth grid with no extras', async () => {
    const { code } = generatePattern(structuredResult());
    const { events } = await evaluateHeadless(code, { cycles: 2 });
    const onsets = new Set(
      events.filter((event) => event.value.s === 'triangle').map((event) => event.cycleStart),
    );
    expect([...onsets]).toEqual([0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75]);
  });

  it('falls back to notes for unnameable harmony', () => {
    const result = structuredResult();
    result.notes = triad('piano', 0, [60, 61, 62, 63, 64, 65, 66]);
    result.sections = [{ startSec: 0, endSec: 4, group: 0 }];
    const { code } = generatePattern(result);
    expect(code).toContain('keys: note(');
    expect(code).not.toContain('keys: chord(');
  });

  it('keeps every rendered field and song-wide mix line independently mutable', async () => {
    const { code } = generatePattern(structuredResult());
    const lines = code.split('\n');
    const mutable = lines
      .map((line, index) => [line, index] as const)
      .filter(
        ([line]) =>
          /^ {4}[a-z]+: s\(/.test(line) ||
          /^ {2}(?:bass|rhythmGuitar|leadGuitar|guitar|keys|other): /.test(line) ||
          /^ {2}play\(.*\.color\(/.test(line),
      );
    expect(mutable.length).toBeGreaterThanOrEqual(10);
    const full = await evaluateHeadless(code, { cycles: 4 });
    for (const [, index] of mutable) {
      const muted = lines
        .map((line, lineIndex) => (lineIndex === index ? `// ${line}` : line))
        .join('\n');
      const result = await evaluateHeadless(muted, { cycles: 4 });
      expect(result.events.length).toBeLessThan(full.events.length);
    }
  });

  it('is shorter than the previous whole-song stem layout for a typical repeated form', () => {
    const { code } = generatePattern(structuredResult());
    expect(code.split('\n').length).toBeLessThan(45);
  });
});
