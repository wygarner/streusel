import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { noteToMidi } from '@strudel/core';
import { ConversionResult, DRUM_HITS } from '@streusel/shared';
import { describe, expect, it } from 'vitest';
import { DRUM_SAMPLES } from './drums.js';
import { generatePattern, PatternGenError } from './generate.js';
import { evaluateHeadless, type HeadlessEvent } from './headless.js';
import { midiToName } from './render.js';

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
    '$name: round trip keeps every onset and pitch within one 16th cell',
    async ({ result }) => {
      const { code, bpm } = generatePattern(result);
      const bars = barsOf(result, bpm);
      const { cps, events } = await evaluateHeadless(code, { cycles: bars });
      expect(cps).toBeCloseTo(bpm / 60 / 4, 6);

      const barSec = (60 / bpm) * 4;
      const cellCycles = 1 / 16;
      const remaining = [...events];
      const expected = new Set<string>();
      for (const n of result.notes) {
        const id = n.kind === 'drum' ? `s:${DRUM_SAMPLES[n.hit]}` : `midi:${n.midi}`;
        const cycle = n.startSec / barSec;
        const match = events.find(
          (e) => identity(e) === id && Math.abs(e.cycleStart - cycle) <= cellCycles + 1e-9,
        );
        expect(match, `${id} at ${n.startSec}s`).toBeDefined();
        expected.add(`${id}@${match!.cycleStart}`);
      }
      // No invented events: every event corresponds to an input note (duplicates on one cell collapse).
      for (const e of remaining) expect(expected.has(`${identity(e)}@${e.cycleStart}`)).toBe(true);
      expect(events.length).toBe(expected.size);
    },
  );

  it('keeps every chord member', async () => {
    const { code } = generatePattern(fixture('chords'));
    const { events } = await evaluateHeadless(code, { cycles: 2 });
    const at = (c: number) =>
      events
        .filter((e) => e.cycleStart === c)
        .map((e) => midiOf(e.value.note))
        .sort();
    expect(at(0)).toEqual([60, 64, 67]);
    expect(at(1.5)).toEqual([55, 59, 62]);
    expect(code).toContain('[c4,e4,g4]@8');
  });

  it('uses only the eight mapped drum samples, one line per non-empty hit type', async () => {
    const { code } = generatePattern(fixture('drums-all-hits'));
    const { events } = await evaluateHeadless(code, { cycles: 1 });
    const allowed = new Set(Object.values(DRUM_SAMPLES));
    expect(allowed.size).toBe(DRUM_HITS.length);
    for (const e of events) expect(allowed.has(String(e.value.s))).toBe(true);
    expect(code.match(/^\s+s\(/gm)).toHaveLength(8);

    const basic = generatePattern(fixture('drums-basic')).code;
    expect(basic.match(/^\s+s\(/gm)).toHaveLength(3);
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

  it('every stem block and every line can be commented out and still evaluates', async () => {
    const { code } = generatePattern(fixture('multi-stem'));
    const lines = code.split('\n');
    const patternLines = lines
      .map((l, i) => [l, i] as const)
      .filter(([l]) => /^ {2}(s|note)\(/.test(l));
    expect(patternLines.length).toBeGreaterThan(4);
    for (const [, i] of patternLines) {
      const muted = lines.map((l, j) => (j === i ? `// ${l}` : l)).join('\n');
      await expect(evaluateHeadless(muted, { cycles: 1 })).resolves.toBeDefined();
    }
    for (const stem of ['drums', 'bass', 'vocals', 'other']) {
      let inBlock = false;
      const muted = lines
        .map((l) => {
          if (/^ {2}\/\/ /.test(l)) inBlock = l.trim() === `// ${stem}`;
          else if (l === ')') inBlock = false;
          return inBlock ? `// ${l}` : l;
        })
        .join('\n');
      const { events } = await evaluateHeadless(muted, { cycles: 2 });
      expect(events.length).toBeGreaterThan(0);
    }
  });

  it('derives a tempo when the result has none', () => {
    const g = generatePattern(fixture('missing-tempo'));
    expect(g.tempoSource).toBe('derived');
    expect(Math.abs(g.bpm - 100)).toBeLessThanOrEqual(2);
  });

  it('falls back to 120 BPM when timing is too sparse to derive one', () => {
    const g = generatePattern(fixture('sparse-no-tempo'));
    expect(g).toMatchObject({ tempoSource: 'fallback', bpm: 120 });
    expect(g.code.startsWith('setcps(120/60/4)')).toBe(true);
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
  });

  it('names every MIDI note so Strudel reads it back', () => {
    for (let m = 0; m <= 127; m++) expect(noteToMidi(midiToName(m))).toBe(m);
  });
});
