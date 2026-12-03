import { javascript } from '@codemirror/lang-javascript';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { barSteps, lanesTable, playlistSection, sectionSpans } from './playlist-section';

export const PLAYLIST_DOC = [
  '// MARK: PLAYLIST',
  'const playlist = {',
  '  section: "intro - - - verse - - -",',
  '  kick:    "x x x x x x x x",',
  '  bass:    "- - i i [i i] i <i j> i",',
  '  fills:   "- - s t",',
  '}',
  '// MARK: LANES',
  'const lanes = {',
  "  kick:  { color: 'orange', clips: { x: kick } },",
  "  bass:  { color: 'blue', clips: bassClips },",
  "  fills: { color: 'orange', clips: { s: snareBuild, t: tomFill } },",
  '}',
  '// MARK: CLIPS',
  'const kick = s("bd*4")',
  'const snareBuild = s("sd")',
  'const tomFill = s("ht")',
  'const bassClips = { i: s("jvbass"), j: s("jvbass:2") }',
  '// MARK: ENGINE',
  'const chords = { A: "C^7 Am7", B: "F^7 G7" }',
  'stack(kick)',
].join('\n');

export const stateOf = (doc: string) => {
  const s = EditorState.create({ doc, extensions: javascript() });
  ensureSyntaxTree(s, s.doc.length, 5000);
  return s.update({}).state;
};

describe('barSteps', () => {
  it('splits on top-level whitespace, keeping groups and operator suffixes whole', () => {
    expect(barSteps('x  - [a b] <c d>*2 e@3 ~').map((s) => s.text)).toEqual([
      'x',
      '-',
      '[a b]',
      '<c d>*2',
      'e@3',
      '~',
    ]);
  });
  it('reports document positions', () => {
    expect(barSteps(' a bb', 10)).toEqual([
      { from: 11, to: 12, text: 'a' },
      { from: 13, to: 15, text: 'bb' },
    ]);
  });
  it('is empty for an empty or blank row', () => {
    expect(barSteps('')).toEqual([]);
    expect(barSteps('   ')).toEqual([]);
  });
});

describe('playlistSection', () => {
  it('finds the one playlist object, its rows, bars and column widths', () => {
    const s = stateOf(PLAYLIST_DOC);
    const p = playlistSection(s)!;
    expect(p).not.toBeNull();
    expect(s.sliceDoc(p.decl.from, p.decl.from + 14)).toBe('const playlist');
    expect(p.rows.map((r) => r.key)).toEqual(['section', 'kick', 'bass', 'fills']);
    expect(p.lanes.map((r) => r.key)).toEqual(['kick', 'bass', 'fills']);
    expect(p.sectionRow?.key).toBe('section');
    expect(p.bars).toBe(8);
    expect(p.widths).toEqual([5, 1, 1, 1, 5, 1, 5, 1]);
    expect(p.editable).toBe(true);
    const bass = p.rows[2]!;
    expect(bass.steps.map((x) => x.text)).toEqual(['-', '-', 'i', 'i', '[i i]', 'i', '<i j>', 'i']);
    expect(s.sliceDoc(bass.steps[4]!.from, bass.steps[4]!.to)).toBe('[i i]');
    expect(s.sliceDoc(bass.content.from, bass.content.to)).toBe('- - i i [i i] i <i j> i');
  });

  it('does not count objects of strings whose keys are not lanes (chords)', () => {
    const p = playlistSection(stateOf(PLAYLIST_DOC))!;
    expect(p.rows.some((r) => r.key === 'A')).toBe(false);
  });

  it('is null with two playlist objects', () => {
    const doc = PLAYLIST_DOC.replace(
      '// MARK: LANES',
      'const more = {\n  kick: "x x",\n}\n// MARK: LANES',
    );
    expect(playlistSection(stateOf(doc))).toBeNull();
  });

  it('is null when a key is neither a lane nor section', () => {
    const doc = PLAYLIST_DOC.replace('  fills:   "- - s t",', '  ghost:   "- - s t",');
    expect(playlistSection(stateOf(doc))).toBeNull();
  });

  it('is null without a lanes table', () => {
    expect(playlistSection(stateOf('const playlist = { kick: "x x" }'))).toBeNull();
  });

  it('marks rows with ${…} as not editable', () => {
    const doc = PLAYLIST_DOC.replace('"- - s t"', '`- - ${fill} t`');
    const p = playlistSection(stateOf(doc))!;
    expect(p.editable).toBe(false);
    expect(p.rows[3]!.steps.map((x) => x.text)).toEqual(['-', '-', '${fill}', 't']);
  });
});

describe('lanesTable', () => {
  it('lists entries with their colours', () => {
    const t = lanesTable(stateOf(PLAYLIST_DOC))!;
    expect(t.entries.map((e) => [e.name, e.color])).toEqual([
      ['kick', 'orange'],
      ['bass', 'blue'],
      ['fills', 'orange'],
    ]);
  });
});

describe('sectionSpans', () => {
  it('spans each name until the next one', () => {
    const p = playlistSection(stateOf(PLAYLIST_DOC))!;
    expect(sectionSpans(p)).toEqual([
      { name: 'intro', from: 0, to: 4 },
      { name: 'verse', from: 4, to: 8 },
    ]);
  });
  it('is empty without a section row, and leaves leading rests unnamed', () => {
    const none = playlistSection(stateOf(PLAYLIST_DOC.replace(/ {2}section: .*\n/, '')))!;
    expect(sectionSpans(none)).toEqual([]);
    const late = playlistSection(
      stateOf(PLAYLIST_DOC.replace('"intro - - - verse - - -"', '"- - drop -"')),
    )!;
    expect(sectionSpans(late)).toEqual([{ name: 'drop', from: 2, to: 8 }]);
  });
});
