import { javascript } from '@codemirror/lang-javascript';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { symbolAt } from './lane-targets';

const DOC = [
  'const kick = s("bd*4")', // 1
  'const snareBuild = s("sd")', // 2
  'const tomFill = s("ht")', // 3
  'const bassClips = { x: s("jvbass") }', // 4
  'const bars1to28 = {', // 5
  "  kick:  'x x - -',", // 6
  '  bass:  "i i i i",', // 7
  '  fills: `- - s s`,', // 8
  '  ghost: "x - - -",', // 9
  '}', // 10
  'const lanes = {', // 11
  "  kick:  { color: 'orange', clips: { x: kick } },", // 12
  '  bass:  { color: "blue", clips: bassClips },', // 13
  '  fills: { color: "orange", clips: { s: snareBuild, t: tomFill } },', // 14
  '}', // 15
  'const mixed = { kick: 1, bass: "x" }', // 16
].join('\n');

const state = () => {
  const s = EditorState.create({ doc: DOC, extensions: javascript() });
  ensureSyntaxTree(s, s.doc.length, 5000);
  // The state keeps the tree it was created with: an empty transaction picks up the full parse.
  return s.update({}).state;
};
const inLine = (s: EditorState, line: number, word: string) =>
  s.doc.line(line).from + s.doc.line(line).text.indexOf(word) + 1;
const target = (s: EditorState, line: number, word: string) => {
  const sym = symbolAt(s, inLine(s, line, word));
  return sym
    ? {
        line: s.doc.lineAt(sym.target.from).number,
        text: s.sliceDoc(sym.target.from, sym.target.to),
      }
    : null;
};

describe('symbolAt: playlist lane names', () => {
  it('goes from a lane name straight to its clip', () => {
    const s = state();
    expect(target(s, 6, 'kick')).toEqual({ line: 1, text: 'kick' });
    expect(target(s, 7, 'bass')).toEqual({ line: 4, text: 'bassClips' });
  });

  it('goes to the lanes entry when several clips are listed inline', () => {
    expect(target(state(), 8, 'fills')).toEqual({ line: 14, text: 'fills' });
  });

  it('is null for lanes with no entry, lanes-table keys and objects with non-string values', () => {
    const s = state();
    expect(symbolAt(s, inLine(s, 9, 'ghost'))).toBeNull();
    expect(symbolAt(s, inLine(s, 12, 'kick'))).toBeNull();
    expect(symbolAt(s, inLine(s, 16, 'kick'))).toBeNull();
  });
});

describe('symbolAt: variables', () => {
  it('returns the reference range and its definition', () => {
    const s = state();
    const pos = inLine(s, 12, 'x: kick') + 3;
    const sym = symbolAt(s, pos)!;
    expect(s.sliceDoc(sym.from, sym.to)).toBe('kick');
    expect(s.doc.lineAt(sym.target.from).number).toBe(1);
  });
});
