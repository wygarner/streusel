import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { noteToMidi } from '@strudel/core';
import { ConversionResult, DRUM_HITS } from '@streusel/shared';
import { describe, expect, it } from 'vitest';
import { DRUM_SAMPLES } from './drums.js';
import { generatePattern, PatternGenError } from './generate.js';
import { evaluateHeadless, type HeadlessEvent } from './headless.js';
import { midiToName } from './render.js';
import { checkStandard } from './standard.js';

const FIXTURE_DIR = join(import.meta.dirname, '..', 'fixtures');
const fixtures = readdirSync(FIXTURE_DIR)
  .filter((f) => f.endsWith('.json'))
  .map((f) => ({
    name: f.replace(/\.json$/, ''),
    result: ConversionResult.parse(JSON.parse(readFileSync(join(FIXTURE_DIR, f), 'utf8'))),
  }));
const fixture = (name: string) => fixtures.find((f) => f.name === name)!.result;

const barsOf = (r: ConversionResult, bpm: number) => {
  const barSec = (60 / bpm) * 4;
  const lastBar = Math.max(
    -1,
    ...r.notes.map((n) => Math.floor(Math.round(n.startSec / (barSec / 16)) / 16)),
  );
  return Math.max(1, Math.ceil(Math.round(r.durationSec / (barSec / 16)) / 16), lastBar + 1);
};

const midiOf = (v: unknown) => (typeof v === 'number' ? v : noteToMidi(String(v)));

/** What an event is, independent of timing: a drum sample or a MIDI pitch. */
const identity = (e: HeadlessEvent) =>
  'note' in e.value ? `midi:${midiOf(e.value.note)}` : `s:${String(e.value.s)}`;

describe('generatePattern', () => {
  it('rejects input that is not a conversion result', () => {
    expect(() => generatePattern({ notes: 'nope' })).toThrow(PatternGenError);
  });

  it.each(fixtures)('$name: output is reviewable (snapshot)', async ({ name, result }) => {
    await expect(generatePattern(result).code).toMatchFileSnapshot(
      `../__snapshots__/${name}.strudel.js`,
    );
  });

  it.each(fixtures)(
    '$name: note and drum parts keep every onset and pitch within one 16th cell',
    async ({ result }) => {
      const { code, bpm } = generatePattern(result);
      const bars = barsOf(result, bpm);
      const { cps, events } = await evaluateHeadless(code, { cycles: bars });
      expect(cps).toBeCloseTo(bpm / 60 / 4, 6);

      const barSec = (60 / bpm) * 4;
      const cellCycles = 1 / 16;
      const remaining = [...events];
      const expected = new Set<string>();
      const renderedAsChords = (note: (typeof result.notes)[number]) =>
        note.kind === 'pitched' &&
        ((note.stem === 'piano' && code.includes('keys: chord(')) ||
          (note.stem === 'other' && code.includes('other: chord(')) ||
          (note.stem === 'guitar' && code.includes('rhythmGuitar: chord(')));
      // Vocals are dropped and chordal parts intentionally use a supported voicing instead of the
      // input MIDI register. Note parts and drums retain their round-trip contract.
      for (const n of result.notes.filter(
        (note) => note.kind === 'drum' || (note.stem !== 'vocals' && !renderedAsChords(note)),
      )) {
        const id = n.kind === 'drum' ? `s:${DRUM_SAMPLES[n.hit]}` : `midi:${n.midi}`;
        const cycle = n.startSec / barSec;
        const match = events.find(
          (e) => identity(e) === id && Math.abs(e.cycleStart - cycle) <= cellCycles + 1e-9,
        );
        expect(match, `${id} at ${n.startSec}s`).toBeDefined();
        expected.add(`${id}@${match!.cycleStart}`);
      }
      if (!code.includes(': chord(')) {
        // No invented events in note-only output (duplicates on one cell collapse).
        for (const e of remaining)
          expect(expected.has(`${identity(e)}@${e.cycleStart}`)).toBe(true);
        expect(events.length).toBe(expected.size);
      }
    },
  );

  it('writes supported chord names and voices their pitch classes', async () => {
    const { code } = generatePattern(fixture('chords'));
    const { events } = await evaluateHeadless(code, { cycles: 2 });
    const at = (c: number) =>
      events
        .filter((e) => e.cycleStart === c)
        .map((e) => midiOf(e.value.note))
        .sort();
    expect(new Set(at(0).map((midi) => midi % 12))).toEqual(new Set([0, 4, 7]));
    expect(new Set(at(1.5).map((midi) => midi % 12))).toEqual(new Set([2, 7, 11]));
    expect(code).toContain('chord("<[C@8 Am@8] [F@8 G@8]>")');
  });

  it('uses only the eight mapped drum samples, one line per non-empty hit type', async () => {
    const { code } = generatePattern(fixture('drums-all-hits'));
    const { events } = await evaluateHeadless(code, { cycles: 1 });
    const allowed = new Set(Object.values(DRUM_SAMPLES));
    expect(allowed.size).toBe(DRUM_HITS.length);
    for (const e of events) expect(allowed.has(String(e.value.s))).toBe(true);
    expect(code.match(/^ {4}[a-z]+: s\(/gm)).toHaveLength(8);
    for (const hit of DRUM_HITS) expect(code).toContain(`    ${hit}: s(`);

    const basic = generatePattern(fixture('drums-basic')).code;
    expect(basic.match(/^ {4}[a-z]+: s\(/gm)).toHaveLength(3);
  });

  it('repeated-bar shorthand schedules the same events as the expanded bars', async () => {
    const result = fixture('repeated-bars');
    const compressed = generatePattern(result);
    const expanded = generatePattern(result, { compress: false });
    expect(compressed.code).toMatch(/!\d/);
    expect(expanded.code).not.toMatch(/!\d/);
    expect(compressed.code).not.toMatch(/ ~>/); // no spurious trailing silent bar
    const cycles = barsOf(result, compressed.bpm) * 2; // two full loops
    const a = await evaluateHeadless(compressed.code, { cycles });
    const b = await evaluateHeadless(expanded.code, { cycles });
    expect(a.events).toEqual(b.events);
  });

  it('every part line and every mix line can be commented out and still evaluates', async () => {
    const { code } = generatePattern(fixture('multi-stem'));
    const lines = code.split('\n');
    const partLines = lines
      .map((l, i) => [l, i] as const)
      .filter(
        ([l]) =>
          /^ {4}[a-z]+: s\(/.test(l) ||
          /^ {2}(?:bass|rhythmGuitar|leadGuitar|guitar|keys|other): /.test(l),
      );
    const mixLines = lines
      .map((l, i) => [l, i] as const)
      .filter(([l]) => /^ {2}.*\.color\(/.test(l));
    expect(partLines.length).toBe(4);
    expect(mixLines.length).toBe(3);
    const mute = (indexes: number[]) =>
      lines.map((l, j) => (indexes.includes(j) ? `// ${l}` : l)).join('\n');
    const full = await evaluateHeadless(code, { cycles: 2 });
    for (const [, i] of [...partLines, ...mixLines]) {
      const { events } = await evaluateHeadless(mute([i]), { cycles: 2 });
      expect(events.length).toBeGreaterThan(0);
      expect(events.length).toBeLessThan(full.events.length);
    }
    // Muting every drum part leaves the drums mix line valid (an empty stack is silence).
    const drumPartIndexes = partLines
      .filter(([line]) => /^ {4}[a-z]+: s\(/.test(line))
      .map(([, index]) => index);
    const noDrums = await evaluateHeadless(mute(drumPartIndexes), { cycles: 2 });
    expect(
      noDrums.events.some(
        (e) => 's' in e.value && e.value.s !== 'sawtooth' && e.value.s !== 'triangle',
      ),
    ).toBe(false);
    expect(noDrums.events.length).toBeGreaterThan(0);
  });

  it.each(fixtures.filter((f) => f.name !== 'empty'))(
    '$name: follows the code standard for imports',
    ({ result }) => {
      expect(checkStandard(generatePattern(result).code, { kind: 'import' })).toEqual({
        ok: true,
        failures: [],
      });
    },
  );

  it('colours every instrument and gives each a volume slider', async () => {
    const { code } = generatePattern(fixture('multi-stem'));
    const { events } = await evaluateHeadless(code, { cycles: 1 });
    const colours = new Map<string, Set<unknown>>();
    for (const e of events) {
      const key = String(e.value.s);
      colours.set(key, (colours.get(key) ?? new Set()).add(e.value.color));
    }
    expect(colours.get('bd')).toEqual(new Set(['orange']));
    expect(colours.get('sawtooth')).toEqual(new Set(['dodgerblue']));
    expect(colours.get('triangle')).toEqual(new Set(['silver']));
    for (const e of events) expect(e.value.gain).toBe(0.8);
  });

  it('never renders vocals, even from older results that carry vocal notes', () => {
    const { code } = generatePattern(fixture('multi-stem'));
    expect(
      fixture('multi-stem').notes.some((n) => n.kind === 'pitched' && n.stem === 'vocals'),
    ).toBe(true);
    expect(code).not.toMatch(/vocal/i);
  });

  it('turns a vocals-only older result into silence', async () => {
    const result = ConversionResult.parse({
      durationSec: 2,
      tempoBpm: 120,
      notes: [
        {
          kind: 'pitched',
          stem: 'vocals',
          startSec: 0,
          endSec: 1,
          midi: 72,
          velocity: 0.8,
        },
      ],
    });
    const { code } = generatePattern(result);
    expect((await evaluateHeadless(code, { cycles: 1 })).events).toEqual([]);
    expect(code).not.toMatch(/vocal/i);
  });

  it('names nothing from the source audio: only the fixed header', () => {
    const { code } = generatePattern(fixture('multi-stem'));
    const comments = code.split('\n').filter((l) => l.trim().startsWith('//'));
    expect(comments[0]).toBe(
      '// @details Imported from audio with Streusel. Sections, instruments and chords are estimates.',
    );
  });

  it('derives a tempo when the result has none', () => {
    const g = generatePattern(fixture('missing-tempo'));
    expect(g.tempoSource).toBe('derived');
    expect(Math.abs(g.bpm - 100)).toBeLessThanOrEqual(2);
  });

  it('falls back to 120 BPM when timing is too sparse to derive one', () => {
    const g = generatePattern(fixture('sparse-no-tempo'));
    expect(g).toMatchObject({ tempoSource: 'fallback', bpm: 120 });
    expect(g.code.split('\n')[1]).toBe('setcpm(120/4)');
  });

  it('uses the conversion tempo when present', () => {
    expect(generatePattern(fixture('multi-stem'))).toMatchObject({
      tempoSource: 'result',
      bpm: 95.5,
    });
  });

  it('turns an empty result into valid, silent, editable code', async () => {
    const { code } = generatePattern(fixture('empty'));
    const { cps, events } = await evaluateHeadless(code, { cycles: 4 });
    expect(cps).toBe(0.5);
    expect(events).toEqual([]);
    // No instruments to group or mix, but the header, tempo and piano roll still follow the standard.
    expect(checkStandard(code, { kind: 'import' }).failures.map((f) => f.code)).toEqual([
      'instruments',
      'mix',
    ]);
  });

  it('names every MIDI note so Strudel reads it back', () => {
    for (let m = 0; m <= 127; m++) expect(noteToMidi(midiToName(m))).toBe(m);
  });
});
