import { javascript } from '@codemirror/lang-javascript';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { auditionCode } from './audition';
import { laneClips, laneEntry, type Clip } from './lane-targets';

const DOC = [
  '// a track', // 1
  'setcpm(120/4)', // 2
  "await samples('github:tidalcycles/dirt-samples')", // 3
  'const drums = s("bd sd").gain(slider(0.8, 0, 1))', // 4
  'const fx = (p) => p.room(0.2)', // 5
  'const snareBuild = fx(drums.struct("x*4"))', // 6
  'const tomFill = n("0 1").s("tom")', // 7
  'const bassClips = { i: note("c2").s(tomFill), j: tomFill }', // 8
  'const page = {', // 9
  '  fills: "- - s t",', // 10
  '  bass: "i j",', // 11
  '}', // 12
  'const lanes = {', // 13
  '  fills: { clips: { s: snareBuild, t: tomFill } },', // 14
  '  bass: { clips: bassClips },', // 15
  '}', // 16
  'stack(snareBuild, tomFill).pianoroll()', // 17
].join('\n');

const make = (doc = DOC) => {
  const s = EditorState.create({ doc, extensions: javascript() });
  ensureSyntaxTree(s, s.doc.length, 5000);
  return s.update({}).state;
};
const clip = (s: EditorState, lane: string, key: string): Clip =>
  laneClips(s, laneEntry(s, lane)!)!.find((c) => c.key === key)!;

describe('auditionCode (#219)', () => {
  it('keeps setup, the clip and what it uses, in source order, then plays the clip', () => {
    const s = make();
    const a = auditionCode(s, clip(s, 'fills', 's'))!;
    expect(a.code).toBe(
      [
        'setcpm(120/4)',
        "await samples('github:tidalcycles/dirt-samples')",
        'const drums = s("bd sd").gain(slider(0.8, 0, 1))',
        'const fx = (p) => p.room(0.2)',
        'const snareBuild = fx(drums.struct("x*4"))',
        'snareBuild',
      ].join('\n'),
    );
  });

  it('leaves out the playlist, the lanes, other clips and the arrangement', () => {
    const s = make();
    const { code } = auditionCode(s, clip(s, 'fills', 't'))!;
    expect(code).not.toContain('page');
    expect(code).not.toContain('lanes');
    expect(code).not.toContain('snareBuild');
    expect(code).not.toContain('pianoroll');
    expect(code.endsWith('\ntomFill')).toBe(true);
  });

  it('plays an inline clip by its value, with the definitions it uses', () => {
    const s = make();
    const { code } = auditionCode(s, clip(s, 'bass', 'i'))!;
    expect(code).toBe(
      [
        'setcpm(120/4)',
        "await samples('github:tidalcycles/dirt-samples')",
        'const tomFill = n("0 1").s("tom")',
        'note("c2").s(tomFill)',
      ].join('\n'),
    );
  });

  it('maps every kept position back to the document', () => {
    const s = make();
    const { code, toDoc } = auditionCode(s, clip(s, 'fills', 's'))!;
    const doc = s.doc.toString();
    const literal = code.indexOf('0.8');
    const at = toDoc.mapPos(literal, 1);
    expect(doc.slice(at, at + 3)).toBe('0.8');
    expect(toDoc.touchesRange(literal, literal + 3)).toBe(false);
    for (const line of code.split('\n').slice(0, -1)) {
      const from = toDoc.mapPos(code.indexOf(line), 1);
      expect(doc.slice(from, from + line.length)).toBe(line);
    }
    // The played name at the end isn't in the document.
    expect(toDoc.touchesRange(code.length - 'snareBuild'.length, code.length)).toBeTruthy();
  });

  it('keeps statements on one line apart by their own semicolons', () => {
    const s = make(
      'const a = s("bd"); const b = s("sd"); const c = a.gain(0.5)\nconst p = { l: "x" }\nconst lanes = { l: { clips: { x: c } } }',
    );
    expect(auditionCode(s, clip(s, 'l', 'x'))!.code).toBe(
      'const a = s("bd");const c = a.gain(0.5)\nc',
    );
  });

  it('is null when a definition it uses is not top-level or uses this', () => {
    const nested = make(
      'function f() { const inner = s("bd"); return { l: { clips: { x: inner } } } }\nconst p = { l: "x" }\nconst lanes = { l: { clips: { x: g } } }\nconst g = this.p',
    );
    expect(auditionCode(nested, clip(nested, 'l', 'x'))).toBeNull();
  });

  it('carries no setup statement that is not on the list', () => {
    const s = make(`hush()\nall(x => x)\n${DOC}`);
    const { code } = auditionCode(s, clip(s, 'fills', 't'))!;
    expect(code).not.toContain('hush');
    expect(code).not.toContain('all(');
  });
});
