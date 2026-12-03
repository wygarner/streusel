import { javascript } from '@codemirror/lang-javascript';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it } from 'vitest';
import { definitionCard } from './definition-card';
import { backStack } from './go-to-definition';
import { closeLaneCard, laneCard, laneCardField, openLaneCard } from './lane-card';

const DOC = [
  'const drums = s("bd sd")', // 1
  'const snareBuild = drums.struct("x*4")', // 2
  'const tomFill = n("0 1").s("tom").gain(snareBuild)', // 3
  'const page = {', // 4
  '  fills: "- - s t",', // 5
  '}', // 6
  'const lanes = {', // 7
  '  fills: { clips: { s: snareBuild, t: tomFill, u: s("cp") } },', // 8
  '}', // 9
].join('\n');

let view: EditorView | null = null;
afterEach(() => {
  view?.destroy();
  view?.dom.remove();
  view = null;
});

function make() {
  const state = EditorState.create({
    doc: DOC,
    extensions: [javascript(), definitionCard(), laneCard()],
  });
  ensureSyntaxTree(state, state.doc.length, 5000);
  view = new EditorView({ state: state.update({}).state, parent: document.body });
  return view;
}
const letter = (v: EditorView, word: string) => {
  const line = v.state.doc.line(5);
  return line.from + line.text.indexOf(` ${word}`) + 1;
};
const card = () => document.querySelector<HTMLElement>('[data-testid="lane-card"]');
const rows = () => [...card()!.querySelectorAll<HTMLElement>('.cm-laneCard-row')];
const crumbs = () => card()!.querySelector('.cm-laneCard-crumbs')!.textContent;
const key = (k: string, init: KeyboardEventInit = {}) =>
  card()!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...init }));

describe('lane card', () => {
  it('lists the lane clips with the hovered one current', () => {
    const v = make();
    expect(openLaneCard(v, letter(v, 's'))).toBe(true);
    expect(crumbs()).toBe('fills');
    expect(rows().map((r) => r.textContent)).toEqual([
      'ssnareBuildline 2',
      'ttomFillline 3',
      'us("cp")line 8',
    ]);
    expect(rows()[0]!.getAttribute('aria-current')).toBe('true');
    expect(rows()[1]!.hasAttribute('aria-current')).toBe(false);
  });

  it('does not open on a rest', () => {
    const v = make();
    expect(openLaneCard(v, v.state.doc.line(5).from + 10)).toBe(false);
    expect(card()).toBeNull();
  });

  it('drills into a clip and its instruments, and back by breadcrumb, Back and keys', () => {
    const v = make();
    openLaneCard(v, letter(v, 't'));
    rows()[1]!.click();
    expect(crumbs()).toBe('fills › tomFill');
    expect(card()!.querySelector('.cm-laneCard-code .cm-content')!.textContent).toBe(
      'const tomFill = n("0 1").s("tom").gain(snareBuild)',
    );
    expect(rows().map((r) => r.textContent)).toEqual(['snareBuildline 2']);
    rows()[0]!.click();
    expect(crumbs()).toBe('fills › tomFill › snareBuild');
    expect(rows().map((r) => r.textContent)).toEqual(['drumsline 1']);
    rows()[0]!.click();
    expect(crumbs()).toBe('fills › tomFill › snareBuild › drums');
    expect(card()!.querySelector('.cm-laneCard-usesTitle')!.textContent).toBe(
      'Uses no other definitions',
    );
    key('Backspace');
    expect(crumbs()).toBe('fills › tomFill › snareBuild');
    key('ArrowLeft', { altKey: true });
    expect(crumbs()).toBe('fills › tomFill');
    card()!.querySelector<HTMLElement>('.cm-laneCard-back')!.click();
    expect(crumbs()).toBe('fills');
    rows()[0]!.click();
    rows()[0]!.click();
    card()!.querySelector<HTMLElement>('.cm-laneCard-crumbs button')!.click();
    expect(crumbs()).toBe('fills');
  });

  it('shows names already on the path but does not follow them', () => {
    make();
    const doc =
      'const a = b\nconst b = a\nconst p = { l: "x" }\nconst lanes = { l: { clips: { x: a } } }';
    view!.dispatch({ changes: { from: 0, to: view!.state.doc.length, insert: doc } });
    ensureSyntaxTree(view!.state, view!.state.doc.length, 5000);
    const line = view!.state.doc.line(3);
    openLaneCard(view!, line.from + line.text.indexOf('x'));
    rows()[0]!.click(); // a → uses b
    rows()[0]!.click(); // b → uses a, already on the path
    expect(crumbs()).toBe('l › a › b');
    expect(rows()[0]!.getAttribute('aria-disabled')).toBe('true');
    rows()[0]!.click();
    expect(crumbs()).toBe('l › a › b');
  });

  it('moves between rows with the arrow keys', () => {
    const v = make();
    openLaneCard(v, letter(v, 's'));
    rows()[0]!.focus();
    key('ArrowDown');
    expect(document.activeElement).toBe(rows()[1]);
    key('ArrowUp');
    expect(document.activeElement).toBe(rows()[0]);
  });

  it('Go to definition jumps, closes the card, and Go Back returns to the letter', () => {
    const v = make();
    const pos = letter(v, 't');
    openLaneCard(v, pos);
    rows()[1]!.click();
    card()!.querySelector<HTMLElement>('.cm-definitionCard-go')!.click();
    expect(card()).toBeNull();
    expect(v.state.sliceDoc(v.state.selection.main.from, v.state.selection.main.to)).toBe(
      'tomFill',
    );
    expect(backStack(v).at(-1)).toBe(pos);
  });

  it('closes on Escape and on any edit, and never changes the document', () => {
    const v = make();
    openLaneCard(v, letter(v, 's'));
    rows()[0]!.click();
    expect(v.state.doc.toString()).toBe(DOC);
    key('Escape');
    expect(card()).toBeNull();
    openLaneCard(v, letter(v, 's'));
    v.dispatch({ changes: { from: 0, insert: ' ' } });
    expect(v.state.field(laneCardField)).toBeNull();
    expect(closeLaneCard(v)).toBe(false);
  });

  it('starts again at the lane list when reopened', () => {
    const v = make();
    openLaneCard(v, letter(v, 's'));
    rows()[0]!.click();
    closeLaneCard(v);
    openLaneCard(v, letter(v, 's'));
    expect(crumbs()).toBe('fills');
  });
});
