import { history, undo } from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it } from 'vitest';
import { inlineClips, laneProblems, laneStandard } from './lane-standard';

const DOC = [
  'const playlist = {',
  '  keys:  "x v",',
  '  fills: "s t",',
  '}',
  'const lanes = {',
  "  keys:  { color: 'violet', clips: keysClips },",
  "  fills: { color: 'orange', clips: { s: snareBuild, t: tomFill } },",
  '}',
  'const keysClips = { x: keysBase, v: keysVar }',
  'function keysBase() { return note("c") }',
  'function keysVar() { return note("e") }',
].join('\n');

let view: EditorView | null = null;
afterEach(() => {
  view?.destroy();
  view = null;
});
const stateOf = (doc: string) => {
  const s = EditorState.create({ doc, extensions: [javascript(), history(), laneStandard()] });
  ensureSyntaxTree(s, s.doc.length, 5000);
  return s.update({}).state;
};

describe('the standard clip form', () => {
  it('flags a clips variable and keys that aren’t standard letters', () => {
    const state = stateOf(DOC);
    const { variables, keys } = laneProblems(state);
    expect(variables.map((v) => [v.lane, state.sliceDoc(v.use.from, v.use.to)])).toEqual([
      ['keys', 'keysClips'],
    ]);
    // t (fill) is standard; s is not.
    expect(keys.map((k) => k.key)).toEqual(['s']);
  });

  it('inlines the variable and removes its declaration, as one undo step', () => {
    view = new EditorView({ state: stateOf(DOC), parent: document.body });
    const button = view.contentDOM.querySelector<HTMLButtonElement>('.cm-laneInline')!;
    expect(button.getAttribute('aria-label')).toBe("Write keys's clips inline");
    expect(view.contentDOM.querySelectorAll('.cm-laneNonStandard')).toHaveLength(2);
    button.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true }));
    const doc = view.state.doc.toString();
    expect(doc).toContain("  keys:  { color: 'violet', clips: { x: keysBase, v: keysVar } },");
    expect(doc).not.toContain('const keysClips');
    expect(doc).toContain('function keysBase()');
    undo(view);
    expect(view.state.doc.toString()).toBe(DOC);
  });

  it('keeps a declaration that something else still uses', () => {
    const doc = `${DOC}\nconst again = keysClips`;
    const state = stateOf(doc);
    const v = laneProblems(state).variables[0]!;
    expect('object' in v && v.only).toBe(false);
    const next = state.update(inlineClips(state, v as Parameters<typeof inlineClips>[1])).state;
    expect(next.doc.toString()).toContain('const keysClips = { x: keysBase, v: keysVar }');
    expect(next.doc.toString()).toContain('clips: { x: keysBase, v: keysVar } },');
  });
});
