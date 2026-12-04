import { history, undo } from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it } from 'vitest';
import { addBarsAtEnd, playlistBars } from './playlist-bars';
import { playlistScroll } from './playlist-scroll';
import { clipBars, cursorBar, laneMarks, playlistSteps, selectionBars } from './playlist-steps';
import { laneClips, laneEntry } from './lane-targets';

const DOC = [
  'const playlist = {',
  '  section: "intro - - -",',
  '  kick:    "x - x -",',
  '  fills:   "- - s t",',
  '}',
  'const lanes = {',
  "  kick:  { color: 'orange', clips: { x: kick } },",
  "  fills: { color: 'red', clips: { s: snareBuild, t: tomFill, l: longFill } },",
  '}',
  'function kick() { return s("bd*4") }',
  'const snareBuild = s("sd")',
  'const tomFill = () => s("ht")',
  'function longFill() {',
  '  return arrange([2, s("sd*8")], [1, s("ht*4")])',
  '    .lpf(saw.range(300, 2150).slow(17))',
  '}',
].join('\n');

let view: EditorView | null = null;
afterEach(() => {
  view?.destroy();
  view = null;
});

function make(doc = DOC) {
  const state = EditorState.create({
    doc,
    extensions: [
      javascript(),
      history(),
      playlistScroll(),
      playlistBars({ openMenu: () => {}, addLane: () => {} }),
      playlistSteps(),
    ],
  });
  ensureSyntaxTree(state, state.doc.length, 5000);
  view = new EditorView({ state: state.update({}).state, parent: document.body });
  return view;
}
const line = (v: EditorView, key: string) =>
  v.state.doc
    .toString()
    .split('\n')
    .find((l) => l.trimStart().startsWith(`${key}:`))!;
const posIn = (v: EditorView, key: string, col: number) => {
  const l = line(v, key);
  const start = v.state.doc.toString().indexOf(l);
  return start + l.indexOf('"') + 1 + col;
};
/** Types `text` as the user would: through the input handlers. */
function type(v: EditorView, text: string) {
  for (const ch of text) {
    const { from, to } = v.state.selection.main;
    const handled = v.state
      .facet(EditorView.inputHandler)
      .some((h) => h(v, from, to, ch, () => v.state.update({ changes: { from, to, insert: ch } })));
    if (!handled) v.dispatch({ changes: { from, to, insert: ch }, userEvent: 'input.type' });
  }
}
const key = (v: EditorView, k: string, shiftKey = false) =>
  v.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true }));

describe('clip lengths', () => {
  it('reads arrange([n, …], …) at the root of a clip, through functions and method chains', () => {
    const v = make();
    const clips = laneClips(v.state, laneEntry(v.state, 'fills')!)!;
    expect(clips.map((c) => [c.key, clipBars(v.state, c)])).toEqual([
      ['s', null],
      ['t', null],
      ['l', 3],
    ]);
  });
});

describe('typing in a lane', () => {
  it('sets the bar right of the cursor and moves to the next', () => {
    const v = make();
    v.dispatch({ selection: { anchor: posIn(v, 'kick', 4) } });
    type(v, '-x');
    expect(line(v, 'kick')).toBe('  kick:    "x - - x",');
    expect(v.state.selection.main.head).toBe(posIn(v, 'kick', 7));
  });

  it('ignores spaces and brackets, and refuses keys the lane does not play', () => {
    const v = make();
    v.dispatch({ selection: { anchor: posIn(v, 'kick', 0) } });
    type(v, ' [*s');
    expect(line(v, 'kick')).toBe('  kick:    "x - x -",');
    expect(document.querySelector('.cm-playlistNotice')?.textContent).toBe(
      '“s” isn’t a clip in kick. It plays x (kick).',
    );
  });

  it('extends every row when typing after the last bar', () => {
    const v = make();
    v.dispatch({ selection: { anchor: posIn(v, 'kick', 7) } });
    type(v, 'x');
    expect(line(v, 'kick')).toBe('  kick:    "x - x - x",');
    expect(line(v, 'fills')).toBe('  fills:   "- - s t -",');
    expect(line(v, 'section')).toBe('  section: "intro - - - -",');
  });

  it('fills a clip’s whole length, extending the song, as one undo step', () => {
    const v = make();
    v.dispatch({ selection: { anchor: posIn(v, 'fills', 4) } });
    type(v, 'l');
    expect(line(v, 'fills')).toBe('  fills:   "- - l l l",');
    expect(line(v, 'kick')).toBe('  kick:    "x - x - -",');
    undo(v);
    expect(v.state.doc.toString()).toBe(DOC);
  });

  it('fills a selection of bars with the key typed', () => {
    const v = make();
    v.dispatch({ selection: { anchor: posIn(v, 'kick', 0), head: posIn(v, 'kick', 5) } });
    type(v, 'x');
    expect(line(v, 'kick')).toBe('  kick:    "x x x -",');
  });

  it('Backspace and Delete put rests back; arrows move by bar', () => {
    const v = make();
    v.dispatch({ selection: { anchor: posIn(v, 'fills', 6) } });
    key(v, 'Backspace');
    expect(line(v, 'fills')).toBe('  fills:   "- - - t",');
    expect(v.state.selection.main.head).toBe(posIn(v, 'fills', 4));
    key(v, 'ArrowRight');
    expect(v.state.selection.main.head).toBe(posIn(v, 'fills', 6));
    key(v, 'Delete');
    expect(line(v, 'fills')).toBe('  fills:   "- - - -",');
    key(v, 'ArrowLeft');
    key(v, 'ArrowLeft');
    expect(v.state.selection.main.head).toBe(posIn(v, 'fills', 4));
  });

  it('refuses other edits that would break a lane, but allows removing a whole row', () => {
    const v = make();
    const at = posIn(v, 'kick', 1);
    v.dispatch({ changes: { from: at, to: at + 1, insert: '[x x]' }, userEvent: 'input.paste' });
    expect(line(v, 'kick')).toBe('  kick:    "x - x -",');
    v.dispatch({ changes: { from: at, to: at + 1 }, userEvent: 'delete.cut' });
    expect(line(v, 'kick')).toBe('  kick:    "x - x -",');
    v.dispatch({ changes: { from: at + 1, to: at + 2, insert: 'x' }, userEvent: 'input.paste' });
    expect(line(v, 'kick')).toBe('  kick:    "x x x -",');
    const l = line(v, 'fills');
    const start = v.state.doc.toString().indexOf(l);
    v.dispatch({ changes: { from: start, to: start + l.length + 1 }, userEvent: 'delete.cut' });
    expect(v.state.doc.toString()).not.toContain('fills:   "');
    // Programmatic edits (the AI, undo) aren't checked.
    undo(v);
    expect(line(v, 'fills')).toBe('  fills:   "- - s t",');
  });

  it('keeps keys and quotes fixed, but lets a whole row go', () => {
    const v = make();
    const doc = v.state.doc.toString();
    const k = doc.indexOf('  kick:') + 2;
    const open = posIn(v, 'kick', -1);
    const close = posIn(v, 'kick', 7);
    const s = doc.indexOf('section:');
    for (const change of [
      { from: k + 1, insert: 'z' }, // inside the key
      { from: k, insert: 'z' }, // before it
      { from: k + 4, insert: 'z' }, // after it
      { from: k, to: k + 2 }, // part of it
      { from: open, to: open + 1 }, // the opening quote
      { from: close, to: close + 1 }, // the closing quote
      { from: open, to: close + 1, insert: '"x"' }, // the whole string
      { from: s, to: s + 7, insert: 'part' }, // the section key
      { from: close + 1, to: close + 2 }, // the comma
      { from: close + 1, insert: 'z' }, // between the quote and the comma
      { from: close + 1, to: close + 2, insert: ';' }, // the comma, replaced
      { from: doc.indexOf('  kick:'), to: close + 1 }, // a row without its comma
    ]) {
      v.dispatch({ changes: change, userEvent: 'input.type' });
      expect(v.state.doc.toString()).toBe(doc);
    }
    // The section row's text is still free; a whole row may be removed.
    const sc = posIn(v, 'section', 0);
    v.dispatch({ changes: { from: sc, to: sc + 5, insert: 'verse' }, userEvent: 'input.type' });
    expect(line(v, 'section')).toBe('  section: "verse - - -",');
    const l = line(v, 'kick');
    const start = v.state.doc.toString().indexOf(l);
    v.dispatch({ changes: { from: start, to: start + l.length + 1 }, userEvent: 'delete.cut' });
    expect(v.state.doc.toString()).not.toContain('kick:    "');
  });

  it('leaves a row that already breaks the rule editable, and marks what is wrong', () => {
    const v = make(DOC.replace('"x - x -"', '"x [x x] y -"'));
    const marks: string[] = [];
    laneMarks(v.state).between(0, v.state.doc.length, (_a, _b, d) => {
      marks.push(d.spec.attributes.title);
    });
    expect(marks).toEqual(['A bar is one clip letter or “-”', '“y” isn’t a clip in kick']);
  });

  it('marks a run of a long clip that isn’t its length', () => {
    const v = make(DOC.replace('"- - s t"', '"l l - -"'));
    const marks: string[] = [];
    laneMarks(v.state).between(0, v.state.doc.length, (_a, _b, d) => {
      marks.push(d.spec.attributes.title);
    });
    expect(marks).toEqual(['longFill is 3 bars; this run is 2']);
  });
});

describe('bars in the header and the selection', () => {
  it('counts the bars a selection covers', () => {
    const v = make();
    v.dispatch({ selection: { anchor: posIn(v, 'kick', 2), head: posIn(v, 'kick', 6) } });
    expect(selectionBars(v.state)?.text).toBe('2 bars · 2–3');
    v.dispatch({ selection: { anchor: posIn(v, 'kick', 2), head: posIn(v, 'fills', 7) } });
    expect(selectionBars(v.state)?.text).toBe('3 bars · 2–4');
    v.dispatch({ selection: { anchor: 0, head: 5 } });
    expect(selectionBars(v.state)).toBeNull();
  });

  it('marks the cursor’s bar number', () => {
    const v = make();
    v.dispatch({ selection: { anchor: posIn(v, 'fills', 4) } });
    expect(cursorBar(v.state)).toBe(2);
    const marked = [...v.contentDOM.querySelectorAll('.cm-playlistBarCursor')];
    expect(marked.map((el) => (el as HTMLElement).dataset.bar)).toEqual(['2']);
  });

  it('+4 bars adds rests to every row', () => {
    const v = make();
    expect(v.contentDOM.querySelector('[data-action="add-bars"]')).not.toBeNull();
    addBarsAtEnd(v);
    expect(line(v, 'kick')).toBe('  kick:    "x - x - - - - -",');
    expect(line(v, 'section')).toBe('  section: "intro - - - - - - -",');
  });
});
