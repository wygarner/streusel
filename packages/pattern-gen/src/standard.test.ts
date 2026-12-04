import { describe, expect, it } from 'vitest';
import { checkStandard, stripComments } from './standard.js';

const IMPORT = `// @details Imported from audio with Streusel. Sections, instruments and chords are estimates.
setcpm(120/4)

// Drums
const drums = {
  kick:  s("bd ~ ~ ~ bd ~ ~ ~"),
  snare: s("~ ~ sd ~"),
}

// Bass
const bass = note("<a1 f1 c2 g1>").s("sawtooth")

// Mix: one line per instrument. Comment a line out to mute it.
stack(
  stack(...Object.values(drums)).color("orange").gain(slider(0.8, 0, 1)),
  bass.color("dodgerblue").gain(slider(0.8, 0, 1)),
).pianoroll()
`;

const SECTIONS = `/*
@details Imported from audio with Streusel. Sections, instruments and chords are estimates.
*/
setcpm(96/4)

const chords = { A: "<Am F C G>" }

// Section A
const A = {
  drums: { kick: s("bd*4") },
  rhythmGuitar: chord(chords.A).voicing().s("gm_electric_guitar_clean"),
}

const song = [[8, A]]
const group = (g) => g === undefined ? silence : Object.getPrototypeOf(g) === Object.prototype ? stack(...Object.values(g)) : g
const play = (part) => arrange(...song.map(([bars, section]) => [bars, group(part(section))]))

stack(
  play((section) => section.drums).color('orange').gain(slider(0.8, 0, 1)),
  play((section) => section.rhythmGuitar).color("limegreen").gain(slider(0.8, 0, 1)),
).pianoroll({ fold: 1 });
`;

const CREATE = `// @details Written with Streusel Create.
setcpm(128/4)
const drums = { kick: s("bd*4"), hats: s("hh*8") }
const keys = chord("<Cm Ab>").voicing().s("piano")
stack(
  stack(...Object.values(drums)).color("orange"),
  keys.color("violet").lpf(slider(2000, 200, 8000)),
).pianoroll()
`;

const codes = (code: string, kind: 'import' | 'create') =>
  checkStandard(code, { kind }).failures.map((f) => f.code);

describe('checkStandard', () => {
  it('accepts a short import, a sectioned import and a Create track', () => {
    expect(checkStandard(IMPORT, { kind: 'import' })).toEqual({ ok: true, failures: [] });
    expect(checkStandard(SECTIONS, { kind: 'import' })).toEqual({ ok: true, failures: [] });
    expect(checkStandard(CREATE, { kind: 'create' })).toEqual({ ok: true, failures: [] });
  });

  it('needs the @details header at the top, not further down', () => {
    expect(codes(IMPORT.replace('// @details', '// @title'), 'import')).toEqual(['header']);
    expect(codes(`setcpm(120/4)\n${IMPORT}`, 'import')).toEqual(['header']);
  });

  it('needs setcpm(<bpm>/4), not setcps or a commented-out tempo', () => {
    expect(codes(IMPORT.replace('setcpm(120/4)', 'setcps(120/60/4)'), 'import')).toEqual(['tempo']);
    expect(codes(IMPORT.replace('setcpm(120/4)', '// setcpm(120/4)'), 'import')).toEqual(['tempo']);
  });

  it('needs an instrument named from the fixed list', () => {
    const renamed = CREATE.replaceAll('drums', 'beats').replaceAll('keys', 'pad');
    expect(codes(renamed, 'create')).toEqual(['instruments', 'color', 'color']);
  });

  it('needs a mix with colours, and each colour fixed to its instrument', () => {
    expect(codes(CREATE.replaceAll(/\.color\("[a-z]+"\)/g, ''), 'create')).toEqual(['mix']);
    expect(
      checkStandard(CREATE.replace('"violet"', '"pink"'), { kind: 'create' }).failures,
    ).toEqual([{ code: 'color', detail: 'keys should be violet, not pink' }]);
  });

  it('needs the track to end with a piano roll', () => {
    expect(codes(IMPORT.replace(').pianoroll()', ')'), 'import')).toEqual(['pianoroll']);
    expect(codes(IMPORT.replace(').pianoroll()', ')\n// .pianoroll()'), 'import')).toEqual([
      'pianoroll',
    ]);
    expect(codes(IMPORT.replace(').pianoroll()', ').punchcard()'), 'import')).toEqual([
      'pianoroll',
    ]);
  });

  it('needs a volume slider on every import mix line, but not in Create', () => {
    const noSlider = IMPORT.replace(
      'bass.color("dodgerblue").gain(slider(0.8, 0, 1))',
      'bass.color("dodgerblue")',
    );
    expect(checkStandard(noSlider, { kind: 'import' }).failures).toEqual([
      { code: 'sliders', detail: 'bass has no volume slider' },
    ]);
    expect(codes(noSlider, 'create')).toEqual([]);
  });

  it('ignores muted (commented-out) mix lines', () => {
    const muted = IMPORT.replace('  bass.color', '  // bass.color').replace(
      '"dodgerblue"',
      '"pink"',
    );
    expect(codes(muted, 'import')).toEqual([]);
  });

  it('with labels (Create, prompt v5): needs a label on every mix line and labels: 1 on the roll', () => {
    const labelled = CREATE.replace('.color("orange")', '.color("orange").label("drums")')
      .replace('.color("violet")', '.color("violet").label(\'keys\')')
      .replace(').pianoroll()', ').pianoroll({ labels: 1 })');
    expect(checkStandard(labelled, { kind: 'create', labels: true })).toEqual({
      ok: true,
      failures: [],
    });
    // Without the option nothing changes: imports and v4 output never need labels.
    expect(codes(CREATE, 'create')).toEqual([]);
    expect(checkStandard(CREATE, { kind: 'create', labels: true }).failures).toEqual([
      { code: 'label', detail: 'drums has no label' },
      { code: 'label', detail: 'keys has no label' },
      { code: 'label', detail: 'piano roll does not pass labels: 1' },
    ]);
    const emptyLabel = labelled.replace('.label("drums")', '.label(" ")');
    expect(checkStandard(emptyLabel, { kind: 'create', labels: true }).failures).toEqual([
      { code: 'label', detail: 'drums has no label' },
    ]);
    const noRollLabels = labelled.replace('{ labels: 1 }', '{ fold: 1 }');
    expect(checkStandard(noRollLabels, { kind: 'create', labels: true }).failures).toEqual([
      { code: 'label', detail: 'piano roll does not pass labels: 1' },
    ]);
  });

  it('reports every failure at once for code that ignores the standard', () => {
    expect(codes('setcps(0.5)\nstack(s("bd sd"), note("c3"))', 'import')).toEqual([
      'header',
      'tempo',
      'instruments',
      'mix',
      'pianoroll',
    ]);
  });
});

describe('stripComments', () => {
  it('removes line and block comments but keeps strings, including // inside them', () => {
    expect(stripComments('a // x\nb /* y\nz */ c "d // e" `f /* g */`')).toBe(
      'a \nb \n c "d // e" `f /* g */`',
    );
  });

  it('keeps escaped quotes inside strings', () => {
    expect(stripComments(`"a \\" // b" // c`)).toBe(`"a \\" // b" `);
  });
});
