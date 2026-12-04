import { noteToMidi } from '@strudel/core';
import { describe, expect, it } from 'vitest';
import { evaluateHeadless } from '../headless.js';
import { diatonicChord, supportsChords } from './chords.js';
import {
  GRID_STEPS,
  GRIDS,
  quantizeTake,
  barMs,
  type Grid,
  type KeyEvent,
  type Take,
} from './quantize.js';
import {
  describeScale,
  inScale,
  noteName,
  ROOTS,
  SCALE_IDS,
  scalePitchClasses,
  spellScale,
  strudelScaleName,
  type Root,
  type ScaleId,
} from './scales.js';
import { takeCode } from './take-code.js';
import { statedBpm } from './tempo.js';

const mod12 = (n: number) => ((n % 12) + 12) % 12;
const midiOf = (value: unknown) =>
  typeof value === 'number' ? value : (noteToMidi(String(value)) as number);

describe('scales', () => {
  it('match Strudel’s scale() for every root and scale (AC5)', async () => {
    for (const root of ROOTS) {
      for (const scale of SCALE_IDS) {
        const pcs = scalePitchClasses(root, scale);
        const degrees = pcs.map((_, i) => i).join(' ');
        const { events } = await evaluateHeadless(
          `n("${degrees}").scale("${strudelScaleName(root, scale)}")`,
          { cycles: 1 },
        );
        const strudel = events.map((e) => mod12(midiOf(e.value.note)));
        expect(strudel, `${root} ${scale}`).toEqual(pcs);
      }
    }
  });

  it('spells seven-note scales with one letter per degree', () => {
    expect(spellScale('D', 'minor')).toEqual(['D', 'E', 'F', 'G', 'A', 'Bb', 'C']);
    expect(spellScale('D', 'harmonic-minor')).toEqual(['D', 'E', 'F', 'G', 'A', 'Bb', 'C#']);
    expect(spellScale('F#', 'major')).toEqual(['F#', 'G#', 'A#', 'B', 'C#', 'D#', 'E#']);
    expect(spellScale('Eb', 'dorian')).toEqual(['Eb', 'F', 'Gb', 'Ab', 'Bb', 'C', 'Db']);
    expect(spellScale('A', 'blues')).toEqual(['A', 'C', 'D', 'D#', 'E', 'G']);
    expect(describeScale('D', 'minor')).toBe('D natural minor: D E F G A Bb C');
  });

  it('spells every scale note so that Strudel reads back the same pitch', async () => {
    const names: string[] = [];
    const midis: number[] = [];
    for (const root of ROOTS)
      for (const scale of SCALE_IDS)
        for (let midi = 47; midi <= 61; midi++) {
          names.push(noteName(midi, root, scale));
          midis.push(midi);
        }
    for (const [i, name] of names.entries()) expect(noteToMidi(name), name).toBe(midis[i]);
    expect(noteName(60, 'F#', 'major')).toBe('c4');
    expect(noteName(65, 'F#', 'major')).toBe('e#4');
    expect(noteName(58, 'D', 'minor')).toBe('bb3');
  });

  it('knows which keys are in the scale', () => {
    expect(inScale(62, 'D', 'minor')).toBe(true);
    expect(inScale(63, 'D', 'minor')).toBe(false);
    for (let m = 0; m < 12; m++) expect(inScale(60 + m, 'C', 'chromatic')).toBe(true);
  });
});

describe('diatonic chords (AC7)', () => {
  const triads: Record<string, string[]> = {
    'C major': ['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bdim'],
    'A minor': ['Am', 'Bdim', 'C', 'Dm', 'Em', 'F', 'G'],
    'A harmonic-minor': ['Am', 'Bdim', 'Caug', 'Dm', 'E', 'F', 'G#dim'],
    'D dorian': ['Dm', 'Em', 'F', 'G', 'Am', 'Bdim', 'C'],
  };
  const sevenths: Record<string, string[]> = {
    'C major': ['Cmaj7', 'Dm7', 'Em7', 'Fmaj7', 'G7', 'Am7', 'Bm7b5'],
    'A minor': ['Am7', 'Bm7b5', 'Cmaj7', 'Dm7', 'Em7', 'Fmaj7', 'G7'],
    'A harmonic-minor': ['AmMaj7', 'Bm7b5', 'Cmaj7#5', 'Dm7', 'E7', 'Fmaj7', 'G#dim7'],
    'D dorian': ['Dm7', 'Em7', 'Fmaj7', 'G7', 'Am7', 'Bm7b5', 'Cmaj7'],
  };
  const numerals: Record<string, string[]> = {
    'C major': ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'],
    'A minor': ['i', 'ii°', 'III', 'iv', 'v', 'VI', 'VII'],
    'A harmonic-minor': ['i', 'ii°', 'III+', 'iv', 'V', 'VI', 'vii°'],
    'D dorian': ['i', 'ii', 'III', 'IV', 'v', 'vi°', 'VII'],
  };

  for (const key of Object.keys(triads)) {
    const [root, scale] = key.split(' ') as [Root, ScaleId];
    const degrees = (r: Root, s: ScaleId) =>
      scalePitchClasses(r, s).map((pc) => 48 + mod12(pc - 0));

    it(`${key}: triads, sevenths and numerals`, () => {
      const keysUp = degrees(root, scale).map((m, i, all) => (i > 0 && m < all[0]! ? m + 12 : m));
      const t = keysUp.map((m) => diatonicChord(m, root, scale, 'triad')!);
      const s = keysUp.map((m) => diatonicChord(m, root, scale, 'seventh')!);
      expect(t.map((c) => c.symbol)).toEqual(triads[key]);
      expect(s.map((c) => c.symbol)).toEqual(sevenths[key]);
      expect(t.map((c) => c.numeral)).toEqual(numerals[key]);
      for (const [i, c] of t.entries()) {
        expect(c.notes[0]).toBe(keysUp[i]);
        expect(c.notes).toHaveLength(3);
        expect(c.notes.every((n) => inScale(n, root, scale))).toBe(true);
      }
      expect(s.every((c) => c.notes.length === 4)).toBe(true);
    });
  }

  it('voices the chord upward from the pressed key', () => {
    expect(diatonicChord(62, 'C', 'major', 'triad')!.notes).toEqual([62, 65, 69]);
    expect(diatonicChord(71, 'C', 'major', 'seventh')!.notes).toEqual([71, 74, 77, 81]);
  });

  it('returns null outside the scale and for scales without chords', () => {
    expect(diatonicChord(61, 'C', 'major', 'triad')).toBeNull();
    expect(diatonicChord(60, 'C', 'chromatic', 'triad')).toBeNull();
    expect(supportsChords('chromatic')).toBe(false);
    expect(supportsChords('major-pentatonic')).toBe(false);
    expect(supportsChords('blues')).toBe(false);
    expect(supportsChords('locrian')).toBe(true);
  });
});

/** Builds events in step units at 120 BPM, 1/16 grid unless given. */
function at(grid: Grid, bpm = 120) {
  const step = barMs(bpm) / GRID_STEPS[grid];
  const startAt = 1_000_000;
  return {
    startAt,
    step,
    ev: (midi: number, onStep: number, offStep: number | null): KeyEvent => ({
      midi,
      on: startAt + onStep * step,
      off: offStep === null ? null : startAt + offStep * step,
    }),
  };
}

const summary = (take: Take) =>
  take.steps.flatMap((slot, step) => slot.map((n) => [step, n.midi, n.len]));

describe('quantizeTake (AC11, AC12)', () => {
  for (const grid of GRIDS) {
    it(`snaps onsets and lengths to the ${grid} grid`, () => {
      const { startAt, step, ev } = at(grid);
      const steps = GRID_STEPS[grid];
      const take = quantizeTake(
        [ev(60, 0.3, 0.9), ev(62, 1.4, 3.2), ev(64, steps - 0.2, steps + 0.6)],
        { bpm: 120, bars: 2, grid, startAt, endAt: startAt + 2 * steps * step },
      );
      expect(take.stepsPerBar).toBe(steps);
      expect(take.steps).toHaveLength(2 * steps);
      expect(summary(take)).toEqual([
        [0, 60, 1],
        [1, 62, 2],
        [steps, 64, 1],
      ]);
    });
  }

  it('stacks onsets on the same step as a chord and keeps each length', () => {
    const { startAt, step, ev } = at('1/16');
    const take = quantizeTake([ev(62, 0, 4), ev(65, 0.2, 2), ev(69, -0.1, 4)], {
      bpm: 120,
      bars: 1,
      grid: '1/16',
      startAt,
      endAt: startAt + 16 * step,
    });
    expect(summary(take)).toEqual([
      [0, 62, 4],
      [0, 65, 2],
      [0, 69, 4],
    ]);
  });

  it('cuts a held note at the next onset', () => {
    const { startAt, step, ev } = at('1/8');
    const take = quantizeTake([ev(60, 0, 8), ev(67, 3, 4)], {
      bpm: 120,
      bars: 1,
      grid: '1/8',
      startAt,
      endAt: startAt + 8 * step,
    });
    expect(summary(take)).toEqual([
      [0, 60, 3],
      [3, 67, 1],
    ]);
  });

  it('counts a note up to half a step early as the downbeat and drops earlier ones', () => {
    const { startAt, step, ev } = at('1/16');
    const take = quantizeTake([ev(60, -0.5, 1), ev(61, -0.6, 1)], {
      bpm: 120,
      bars: 1,
      grid: '1/16',
      startAt,
      endAt: startAt + 16 * step,
    });
    expect(summary(take)).toEqual([[0, 60, 1]]);
  });

  it('ends notes still held at the end, and leaves rests after an early Stop', () => {
    const { startAt, step, ev } = at('1/4');
    const take = quantizeTake([ev(60, 1, null)], {
      bpm: 120,
      bars: 2,
      grid: '1/4',
      startAt,
      endAt: startAt + 3 * step,
    });
    expect(summary(take)).toEqual([[1, 60, 2]]);
    expect(take.steps.slice(2).every((slot) => slot.length === 0)).toBe(true);
  });

  it('drops onsets after the take and returns an empty take for no notes', () => {
    const { startAt, step, ev } = at('1/4');
    const take = quantizeTake([ev(60, 4, 5)], {
      bpm: 120,
      bars: 1,
      grid: '1/4',
      startAt,
      endAt: startAt + 4 * step,
    });
    expect(summary(take)).toEqual([]);
    expect(takeCode(take, { sound: 'piano', bpm: 120, root: 'C', scale: 'major' })).toBeNull();
  });

  it('depends only on key-event times, so audio latency cannot shift a take', () => {
    // The input has no audio time at all; the same events give the same take however late sound was.
    const { startAt, step, ev } = at('1/16');
    const events = [ev(60, 0.1, 1), ev(64, 2.2, 3)];
    const opts = { bpm: 120, bars: 1, grid: '1/16' as const, startAt, endAt: startAt + 16 * step };
    expect(quantizeTake(events, opts)).toEqual(quantizeTake(structuredClone(events), opts));
  });
});

/** Evaluates take code and returns [cycleStart, cycleEnd, midi] per event, sorted. */
async function heard(code: string, cycles: number) {
  const { events } = await evaluateHeadless(code, { cycles });
  return events
    .map((e) => [e.cycleStart, e.cycleEnd, midiOf(e.value.note)] as const)
    .map(([a, b, m]) => [round(a), round(b), m])
    .sort((x, y) => x[0]! - y[0]! || x[2]! - y[2]!);
}
const round = (n: number) => Math.round(n * 1e6) / 1e6;
/** What the snapped take should sound like, in cycles (one bar per cycle). */
function expected(take: Take) {
  return take.steps
    .flatMap((slot, step) =>
      slot.map((n) => [
        round(step / take.stepsPerBar),
        round((step + n.len) / take.stepsPerBar),
        n.midi,
      ]),
    )
    .sort((x, y) => x[0]! - y[0]! || x[2]! - y[2]!);
}

describe('takeCode (AC15, AC16)', () => {
  const cases: {
    name: string;
    grid: Grid;
    bars: number;
    events: (e: ReturnType<typeof at>['ev']) => KeyEvent[];
  }[] = [
    {
      name: 'single notes, 1 bar',
      grid: '1/8',
      bars: 1,
      events: (e) => [e(62, 0, 1), e(65, 2, 3), e(69, 3, 5), e(72, 6, 7)],
    },
    {
      name: 'chords with different lengths, 2 bars',
      grid: '1/8',
      bars: 2,
      events: (e) => [
        e(62, 0, 4),
        e(65, 0, 2),
        e(69, 0, 4),
        e(60, 8, 12),
        e(64, 8, 12),
        e(67, 8, 12),
      ],
    },
    {
      name: '4 bars of 1/16 triplets',
      grid: '1/16t',
      bars: 4,
      events: (e) => [e(60, 0, 1), e(62, 25, 27), e(64, 50, 51), e(67, 95, 96)],
    },
    {
      name: '8 bars of quarter notes',
      grid: '1/4',
      bars: 8,
      events: (e) =>
        Array.from({ length: 32 }, (_, i) => e(48 + (i % 12), i, i + 1)).filter(
          (_, i) => i % 3 !== 0,
        ),
    },
    {
      name: 'a note held across a bar line',
      grid: '1/16',
      bars: 2,
      events: (e) => [e(60, 0, 4), e(67, 12, 20), e(64, 24, 25)],
    },
  ];

  for (const c of cases) {
    it(`reproduces the snapped take exactly: ${c.name}`, async () => {
      const t = at(c.grid);
      const total = c.bars * GRID_STEPS[c.grid];
      const take = quantizeTake(c.events(t.ev), {
        bpm: 120,
        bars: c.bars,
        grid: c.grid,
        startAt: t.startAt,
        endAt: t.startAt + total * t.step,
      });
      const code = takeCode(take, { sound: 'piano', bpm: 120, root: 'D', scale: 'minor' })!;
      expect(await heard(code, c.bars)).toEqual(expected(take));
      // It repeats after its last bar.
      const twice = await heard(code, c.bars * 2);
      expect(twice).toHaveLength(expected(take).length * 2);
    });
  }

  it('writes the code standard’s comment and bar-per-entry form', () => {
    const t = at('1/8');
    const take = quantizeTake(
      [
        t.ev(62, 0, 1),
        t.ev(65, 2, 3),
        t.ev(69, 3, 5),
        t.ev(72, 6, 7),
        t.ev(62, 8, 12),
        t.ev(65, 8, 12),
        t.ev(69, 8, 12),
        t.ev(60, 12, 16),
        t.ev(64, 12, 16),
        t.ev(67, 12, 16),
      ],
      { bpm: 120, bars: 2, grid: '1/8', startAt: t.startAt, endAt: t.startAt + 16 * t.step },
    );
    expect(takeCode(take, { sound: 'piano', bpm: 120, root: 'D', scale: 'minor' })).toBe(
      [
        '// Keys: 2 bars, 120 BPM, 1/8 grid, piano, D natural minor',
        'note("<[d4 ~ f4 a4@2 ~ c5 ~] [[d4, f4, a4]@4 [c4, e4, g4]@4]>").s("piano")',
      ].join('\n'),
    );
  });

  it('rejects a sound name the player protocol would reject', () => {
    const t = at('1/4');
    const take = quantizeTake([t.ev(60, 0, 1)], {
      bpm: 120,
      bars: 1,
      grid: '1/4',
      startAt: t.startAt,
      endAt: t.startAt + 4 * t.step,
    });
    expect(() =>
      takeCode(take, { sound: 'piano"); evil("', bpm: 120, root: 'C', scale: 'major' }),
    ).toThrow();
  });
});

describe('statedBpm', () => {
  it('reads the code standard’s setcpm form as text', () => {
    expect(statedBpm('// @details x\nsetcpm(96/4)\nnote("c3")')).toBe(96);
    expect(statedBpm('setcpm( 128.5 / 4 )')).toBe(128.5);
  });
  it('ignores other forms and commented-out calls', () => {
    expect(statedBpm('note("c3")')).toBeNull();
    expect(statedBpm('setcps(0.5)')).toBeNull();
    expect(statedBpm('setcpm(bpm/4)')).toBeNull();
    expect(statedBpm('// setcpm(90/4)\nnote("c3")')).toBeNull();
    expect(statedBpm('/* setcpm(90/4) */')).toBeNull();
  });
});
