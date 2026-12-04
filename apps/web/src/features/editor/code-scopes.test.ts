import { javascript } from '@codemirror/lang-javascript';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { occurrences, topLevelDefinitions, variableAt } from './code-scopes';

const state = (doc: string) => {
  const s = EditorState.create({ doc, extensions: javascript() });
  ensureSyntaxTree(s, s.doc.length, 5000);
  // The state keeps the tree it was created with: an empty transaction picks up the full parse.
  return s.update({}).state;
};
/** Position of the `n`th whole-word occurrence of `word`. */
const at = (s: EditorState, word: string, n = 0) => {
  const re = new RegExp(`\\b${word}\\b`, 'g');
  let m: RegExpExecArray | null = null;
  for (let i = 0; i <= n; i++) m = re.exec(s.doc.toString());
  if (!m) throw new Error(`no ${word}`);
  return m.index;
};
const defLine = (s: EditorState, word: string, n = 0) => {
  const v = variableAt(s, at(s, word, n) + 1);
  return v ? s.doc.lineAt(v.def.from).number : null;
};

describe('variableAt', () => {
  it('resolves top-level references to their definition', () => {
    const s = state('const kick = s("bd")\nconst drums = stack(kick, kick)');
    expect(defLine(s, 'kick', 1)).toBe(1);
    expect(defLine(s, 'kick', 2)).toBe(1);
    expect(defLine(s, 'kick', 0)).toBe(1); // the definition itself
  });

  it('respects arrow-function parameters and block scopes', () => {
    const s = state(
      ['const x = 1', 'const f = x => x.add(1)', 'function g() { let x = 2; return x }', 'x'].join(
        '\n',
      ),
    );
    expect(defLine(s, 'x', 2)).toBe(2); // the arrow's body `x` → its parameter
    expect(defLine(s, 'x', 4)).toBe(3); // `return x` → the block's `let x`
    expect(defLine(s, 'x', 5)).toBe(1); // the last line → top level
  });

  it('handles destructuring, var hoisting and function names', () => {
    const s = state(
      'const { music, markers } = p()\nfunction h() { if (1) { var v = 1 } return v }\nh(music, markers)',
    );
    expect(defLine(s, 'music', 1)).toBe(1);
    expect(defLine(s, 'markers', 1)).toBe(1);
    expect(defLine(s, 'v', 1)).toBe(2);
    expect(defLine(s, 'h', 1)).toBe(2);
  });

  it('is null for names the file does not define, properties, strings and comments', () => {
    const s = state('const a = note("kick").lpf(800) // kick\nstack(a)');
    expect(variableAt(s, at(s, 'note') + 1)).toBeNull();
    expect(variableAt(s, at(s, 'lpf') + 1)).toBeNull();
    expect(variableAt(s, at(s, 'kick') + 1)).toBeNull();
    expect(variableAt(s, at(s, 'kick', 1) + 1)).toBeNull();
    expect(variableAt(s, at(s, 'stack') + 1)).toBeNull();
  });
});

describe('occurrences', () => {
  it('lists the definition and the references that resolve to it, not shadowed ones', () => {
    const s = state('const x = 1\nconst f = x => x\nstack(x, x)');
    const def = variableAt(s, at(s, 'x') + 1)!.def;
    const lines = occurrences(s, def).map((o) => s.doc.lineAt(o.from).number);
    expect(lines).toEqual([1, 3, 3]);
  });
});

describe('topLevelDefinitions', () => {
  it('lists top-level names in order, with their lines, and nothing nested', () => {
    const s = state(
      'const kick = 1\nconst { a, b } = o\nfunction play(p) { const inner = 1 }\nconst bars1to28 = {\n  kick: "x"\n}',
    );
    expect(topLevelDefinitions(s).map((d) => [d.name, d.line])).toEqual([
      ['kick', 1],
      ['a', 2],
      ['b', 2],
      ['play', 3],
      ['bars1to28', 4],
    ]);
  });
});
