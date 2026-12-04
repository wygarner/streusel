import { javascript } from '@codemirror/lang-javascript';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { CARD_MAX_LINES, cardLines } from './definition-card';

const state = (doc: string) => {
  const s = EditorState.create({ doc, extensions: javascript() });
  ensureSyntaxTree(s, s.doc.length, 5000);
  // The state keeps the tree it was created with: an empty transaction picks up the full parse.
  return s.update({}).state;
};
const defRange = (s: EditorState, name: string) => {
  const from = s.doc.toString().indexOf(name);
  return { from, to: from + name.length };
};

describe('cardLines', () => {
  it('shows the whole statement when it is short', () => {
    const s = state('setcpm(30)\nconst kick = s("bd*4")\n  .gain(0.8)\nkick');
    expect(cardLines(s, defRange(s, 'kick'))).toEqual({ lines: [2, 3], more: false });
  });

  it('cuts long statements to 8 lines and says there is more', () => {
    const body = Array.from({ length: 20 }, (_, i) => `  p${i}: ${i},`).join('\n');
    const s = state(`const big = {\n${body}\n}`);
    const { lines, more } = cardLines(s, defRange(s, 'big'));
    expect(lines).toHaveLength(CARD_MAX_LINES);
    expect(lines[0]).toBe(1);
    expect(more).toBe(true);
  });

  it('shows a lanes-table entry from its own line', () => {
    const s = state(
      'const lanes = {\n  kick: { clips: { x: 1 } },\n  fills: {\n    clips: { s: a, t: b },\n  },\n}',
    );
    expect(cardLines(s, defRange(s, 'fills'))).toEqual({ lines: [3, 4, 5], more: false });
  });
});
