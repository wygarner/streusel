import { javascript } from '@codemirror/lang-javascript';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { soundInsertion, type SoundToInsert } from './sound-insertion';

const STARTER = 'setcps(120/60/4)\n\nstack(\n  s("bd ~ sd ~"),\n  s("hh*8"),\n)\n';
const BRK: SoundToInsert = { name: 'brk' };
const TR808: SoundToInsert = { name: 'RolandTR808', drums: ['bd', 'sd', 'hh'] };

/** Inserts `sound` where `|` is (or over `[…]`), and returns the new document. */
function insert(marked: string, sound: SoundToInsert): string {
  const sel = /\[([^\]]*)\]/.exec(marked);
  let doc: string;
  let from: number;
  let to: number;
  if (sel) {
    doc = marked.replace(sel[0], sel[1]!);
    from = sel.index;
    to = from + sel[1]!.length;
  } else {
    from = to = marked.indexOf('|');
    doc = marked.replace('|', '');
  }
  const state = EditorState.create({ doc, extensions: [javascript()] });
  const change = soundInsertion(state, from, to, sound);
  return doc.slice(0, change.from) + change.insert + doc.slice(change.to);
}

describe('soundInsertion', () => {
  it('outside a string, inserts a playable s("name") (the "brk is not defined" bug)', () => {
    expect(insert(`${STARTER}|`, BRK)).toBe(`${STARTER}s("brk")`);
    expect(insert(`|${STARTER}`, BRK)).toBe(`s("brk")${STARTER}`);
    expect(insert('stack(\n  |\n)', BRK)).toBe('stack(\n  s("brk")\n)');
  });

  it('inside a string, inserts the name, spaced from the tokens around it', () => {
    expect(insert('s("|")', BRK)).toBe('s("brk")');
    expect(insert('s("hh*8|")', BRK)).toBe('s("hh*8 brk")');
    expect(insert('s("|hh*8")', BRK)).toBe('s("brk hh*8")');
    expect(insert('s("bd |")', BRK)).toBe('s("bd brk")');
    expect(insert('s("<bd |>")', BRK)).toBe('s("<bd brk>")');
    expect(insert('s(`bd |`)', BRK)).toBe('s(`bd brk`)');
  });

  it('replaces a selection inside a string', () => {
    expect(insert('s("bd [sd] hh")', BRK)).toBe('s("bd brk hh")');
  });

  it('a bank chains onto the call whose string the cursor is in', () => {
    expect(insert('s("bd s|d")', TR808)).toBe('s("bd sd").bank("RolandTR808")');
    expect(insert('s("bd sd|").gain(0.8)', TR808)).toBe('s("bd sd").bank("RolandTR808").gain(0.8)');
  });

  it('a bank chains right after a closing parenthesis', () => {
    expect(insert('s("bd sd")|', TR808)).toBe('s("bd sd").bank("RolandTR808")');
  });

  it('a bank anywhere else inserts a short starter using its drums', () => {
    expect(insert('stack(\n  |\n)', TR808)).toBe('stack(\n  s("bd sd").bank("RolandTR808")\n)');
    expect(insert('|', { name: 'X', drums: [] })).toBe('s("bd sd").bank("X")');
  });

  it('a name that is not in a string is never left bare', () => {
    for (const marked of [`${STARTER}|`, '|', 'setcps(1)|', 'stack(|)', 'note("c3").s(|)']) {
      const out = insert(marked, BRK);
      expect(out).toContain('"brk"');
    }
  });

  it('starter code follows the code standard’s form: double-quoted mini-notation, no stray text (#68)', () => {
    // A starter `s("…")` (optionally with a bank), or a bank chained onto the call before the cursor.
    const FORM = /^(?:s\("[^"`']*"\))?(?:\.bank\("[A-Za-z0-9_.-]+"\))?$/;
    for (const sound of [BRK, TR808, { name: 'gm_piano' }])
      for (const doc of ['', STARTER, 'stack(\n  \n)']) {
        const at = doc === STARTER ? doc.length : doc.indexOf('\n  ') + 3;
        const state = EditorState.create({ doc, extensions: [javascript()] });
        const pos = doc === '' ? 0 : at;
        const { insert: text } = soundInsertion(state, pos, pos, sound);
        expect(text.trim(), `${sound.name} in ${JSON.stringify(doc)}`).toMatch(FORM);
        expect(text.trim()).not.toBe('');
      }
  });
});
