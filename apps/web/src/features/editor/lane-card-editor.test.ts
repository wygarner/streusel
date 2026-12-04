import { history, redo, undo, undoDepth } from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState, StateEffect, Transaction } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it } from 'vitest';
import type { SliderSpec } from '../../protocol/player';
import { definitionCard } from './definition-card';
import { diff, laneCardEdit } from './lane-card-editor';
import { playbackHighlights, setHighlights } from './playback-highlights';
import { closeLaneCard, laneCard, laneCardField, openLaneCard } from './lane-card';
import {
  setSliders,
  sliderEdit,
  sliderField,
  sliderWidgets,
  type SliderHandlers,
} from './slider-widgets';

const DOC = [
  'const drums = s("bd sd").gain(slider(0.8, 0, 1))', // 1
  'const snareBuild = drums.struct("x*4")', // 2
  'const tomFill = n("0 1").s("tom")', // 3
  'const page = {', // 4
  '  fills: "- - s t",', // 5
  '}', // 6
  'const lanes = {', // 7
  '  fills: { clips: { s: snareBuild, t: tomFill } },', // 8
  '}', // 9
].join('\n');

let view: EditorView | null = null;
afterEach(() => {
  view?.destroy();
  view?.dom.remove();
  view = null;
});

const drags: [string, number, string][] = [];
const handlers: SliderHandlers = {
  drag: (_v, id, value, phase) => void drags.push([id, value, phase]),
};

function make(doc = DOC) {
  const state = EditorState.create({
    doc,
    extensions: [
      javascript(),
      history(),
      sliderWidgets(handlers),
      playbackHighlights(),
      definitionCard(),
      laneCard({ sliders: handlers }),
    ],
  });
  ensureSyntaxTree(state, state.doc.length, 5000);
  view = new EditorView({ state: state.update({}).state, parent: document.body });
  return view;
}
const at = (v: EditorView, line: number, text: string) => {
  const l = v.state.doc.line(line);
  return l.from + l.text.indexOf(text);
};
const card = () => document.querySelector<HTMLElement>('[data-testid="lane-card"]');
const rows = () => [...card()!.querySelectorAll<HTMLElement>('.cm-laneCard-row')];
const crumbs = () => card()!.querySelector('.cm-laneCard-crumbs')!.textContent;
/** The card's code editor. */
const code = () => {
  const dom = card()?.querySelector<HTMLElement>('[data-testid="lane-card-code"]');
  return dom ? EditorView.findFromDOM(dom) : null;
};
/** Types into the card's code as the user would. */
const type = (c: EditorView, from: number, to: number, insert: string) =>
  c.dispatch({ changes: { from, to, insert }, userEvent: 'input.type' });
/** Opens the card on `s` and drills into snareBuild. */
function openSnareBuild(v: EditorView) {
  openLaneCard(v, at(v, 5, ' s ') + 1);
  rows()[0]!.click();
  expect(crumbs()).toBe('fills › snareBuild');
  return code()!;
}

describe('lane card on a lane name (#219, criterion 38)', () => {
  it('opens at the lane list with no row current', () => {
    const v = make();
    expect(openLaneCard(v, at(v, 5, 'fills') + 1)).toBe(true);
    expect(crumbs()).toBe('fills');
    expect(rows().map((r) => r.textContent)).toEqual(['ssnareBuildline 2', 'ttomFillline 3']);
    expect(rows().some((r) => r.hasAttribute('aria-current'))).toBe(false);
  });

  it('keeps the definition card for a lane whose clips cannot be listed, and none in the lanes table', () => {
    const v = make('const c = f()\nconst page = { l: "x" }\nconst lanes = { l: { clips: c } }');
    expect(openLaneCard(v, at(v, 2, 'l:') + 1)).toBe(false);
    expect(openLaneCard(v, at(v, 3, 'l:') + 1)).toBe(false);
  });
});

describe('editing in the lane card (#219, criteria 31, 36)', () => {
  it('shows the whole definition as code, numbered from its line', () => {
    const v = make();
    const c = openSnareBuild(v);
    expect(c.state.doc.toString()).toBe('const snareBuild = drums.struct("x*4")');
    expect(card()!.querySelector('.cm-lineNumbers .cm-gutterElement:last-child')!.textContent).toBe(
      '2',
    );
  });

  const save = () => card()!.querySelector<HTMLButtonElement>('.cm-laneCard-save')!;
  const discard = () => card()!.querySelector<HTMLButtonElement>('.cm-laneCard-discard')!;

  it('keeps edits as a draft until Save, then writes them as one undo step (2026-12-03)', () => {
    const v = make();
    const c = openSnareBuild(v);
    expect(save().disabled).toBe(true);
    type(c, c.state.doc.length - 2, c.state.doc.length - 2, ' x');
    type(c, c.state.doc.length - 2, c.state.doc.length - 2, ' y');
    // The file and its history are untouched.
    expect(v.state.doc.toString()).toBe(DOC);
    expect(undoDepth(v.state)).toBe(0);
    expect(card()!.textContent).toContain('Unsaved changes');
    expect(save().disabled).toBe(false);
    save().click();
    expect(v.state.doc.line(2).text).toBe('const snareBuild = drums.struct("x*4 x y")');
    expect(undoDepth(v.state)).toBe(1);
    expect(v.state.field(laneCardField)).not.toBeNull();
    expect(crumbs()).toBe('fills › snareBuild');
    expect(save().disabled).toBe(true);
    expect(card()!.textContent).not.toContain('Unsaved changes');
    undo(v);
    expect(v.state.doc.toString()).toBe(DOC);
    expect(c.state.doc.toString()).toBe('const snareBuild = drums.struct("x*4")');
  });

  it('saves with Cmd/Ctrl+S, and doesn’t move the main editor’s selection', () => {
    const v = make();
    v.dispatch({ selection: { anchor: 3 } });
    const c = openSnareBuild(v);
    type(c, 0, 0, '// a\n');
    c.contentDOM.dispatchEvent(
      new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }),
    );
    expect(v.state.doc.line(2).text).toBe('// a');
    expect(v.state.selection.main.head).toBe(3);
  });

  it('undoes and redoes the draft in the card, and shows the editor’s undo while clean', () => {
    const v = make();
    const c = openSnareBuild(v);
    type(c, 0, 0, '// a\n');
    c.contentDOM.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }),
    );
    expect(c.state.doc.toString()).toBe('const snareBuild = drums.struct("x*4")');
    expect(v.state.doc.toString()).toBe(DOC);
    expect(save().disabled).toBe(true);
    type(c, 0, 0, '// b\n');
    save().click();
    undo(v);
    expect(c.state.doc.toString()).toBe('const snareBuild = drums.struct("x*4")');
    redo(v);
    expect(c.state.doc.toString()).toBe('// b\nconst snareBuild = drums.struct("x*4")');
    expect(v.state.field(laneCardField)).not.toBeNull();
  });

  it('still closes on an edit made in the editor itself, dropping a draft', () => {
    const v = make();
    const c = openSnareBuild(v);
    type(c, 0, 0, '// a\n');
    v.dispatch({ changes: { from: 0, insert: ' ' }, userEvent: 'input.type' });
    expect(v.state.field(laneCardField)).toBeNull();
    expect(v.state.doc.toString()).toBe(` ${DOC}`);
  });

  it('keeps Backspace and arrows for the code; Escape discards and closes', () => {
    const v = make();
    const c = openSnareBuild(v);
    c.dispatch({ selection: { anchor: 5 } });
    c.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
    expect(crumbs()).toBe('fills › snareBuild');
    expect(c.state.doc.toString()).toBe('cons snareBuild = drums.struct("x*4")');
    c.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(card()).toBeNull();
    expect(v.state.doc.toString()).toBe(DOC);
  });

  it('Discard drops the draft and closes', () => {
    const v = make();
    const c = openSnareBuild(v);
    expect(discard().disabled).toBe(true);
    type(c, 0, 0, 'x');
    discard().click();
    expect(card()).toBeNull();
    expect(v.state.doc.toString()).toBe(DOC);
  });

  it('with unsaved changes, stays open on scroll, a click outside and focus leaving, and locks navigation', () => {
    const v = make();
    const c = openSnareBuild(v);
    type(c, 0, 0, 'x');
    v.scrollDOM.dispatchEvent(new Event('scroll'));
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(card()).not.toBeNull();
    const back = card()!.querySelector<HTMLElement>('.cm-laneCard-back')!;
    expect(back.getAttribute('aria-disabled')).toBe('true');
    back.click();
    expect(crumbs()).toBe('fills › snareBuild');
    expect(rows()[0]!.getAttribute('aria-disabled')).toBe('true');
    // Clean again: navigation comes back, and scrolling closes as before.
    c.contentDOM.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }),
    );
    expect(back.hasAttribute('aria-disabled')).toBe(false);
    v.scrollDOM.dispatchEvent(new Event('scroll'));
    expect(card()).toBeNull();
  });

  it('is read-only while the editor is', () => {
    const v = make();
    const c = openSnareBuild(v);
    expect(c.state.readOnly).toBe(false);
    // The workspace does this through a compartment while an AI change streams.
    v.dispatch({ effects: StateEffect.appendConfig.of(EditorState.readOnly.of(true)) });
    expect(c.state.readOnly).toBe(true);
  });

  it('says so when the definition is deleted from the card and saved', () => {
    const v = make();
    const c = openSnareBuild(v);
    type(c, 0, c.state.doc.length, '');
    expect(code()).toBe(c);
    save().click();
    expect(card()!.textContent).toContain('This definition is gone.');
    expect(code()).toBeNull();
  });

  it('says so when the clip leaves the lane, and lists the lane again', async () => {
    const v = make();
    openSnareBuild(v);
    const from = at(v, 8, 's: snareBuild, ');
    v.dispatch({
      changes: { from, to: from + 's: snareBuild, '.length },
      annotations: laneCardEdit.of(true),
    });
    expect(v.state.field(laneCardField)!.gone).toBe(true);
    await new Promise((r) => requestAnimationFrame(r));
    expect(card()!.textContent).toContain('This clip is no longer in the lane.');
    card()!.querySelector<HTMLElement>('.cm-laneCard-back')!.click();
    expect(rows().map((r) => r.textContent)).toEqual(['ttomFillline 3']);
  });

  it('refreshes the Uses list once an edit is saved', async () => {
    const v = make();
    const c = openSnareBuild(v);
    expect(rows().map((r) => r.textContent)).toEqual(['drumsline 1']);
    type(c, c.state.doc.length, c.state.doc.length, '.gain(tomFill)');
    save().click();
    await new Promise((r) => requestAnimationFrame(r));
    expect(rows().map((r) => r.textContent)).toEqual(['drumsline 1', 'tomFillline 3']);
    expect(code()).toBe(c);
  });

  it('destroys its code editor when the card closes', () => {
    const v = make();
    const c = openSnareBuild(v);
    closeLaneCard(v);
    expect(c.dom.isConnected).toBe(false);
  });

  it('keeps the card and the document in line through random edits, saves and undo/redo', () => {
    const v = make();
    const c = openSnareBuild(v);
    const lines = DOC.split('\n');
    const before = lines[0]!;
    const after = lines.slice(2).join('\n');
    let seed = 7;
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed % n;
    };
    for (let i = 0; i < 300; i++) {
      const op = rand(10);
      const dirty = !save().disabled;
      if (op < 6) {
        const len = c.state.doc.length;
        const from = rand(len + 1);
        const to = Math.min(len, from + rand(3));
        // Never empty the code: that ends the card's editor (tested above).
        if (to - from >= len) continue;
        type(c, from, to, ['', 'a', '\n', 'xy'][rand(4)]!);
      } else if (op < 8) save().click();
      // Main undo/redo only while clean: an edit outside the card would close it.
      else if (!dirty) (op === 8 ? undo : redo)(v);
      expect(v.state.field(laneCardField)).not.toBeNull();
      // Saved, the document is the rest plus the card's text.
      if (save().disabled)
        expect(v.state.doc.toString()).toBe(`${before}\n${c.state.doc.toString()}\n${after}`);
    }
  });
});

describe('sliders in the lane card (#219, criterion 32)', () => {
  const offset = DOC.indexOf('0.8');
  const SPEC: SliderSpec = {
    sliderId: `slider_${offset}`,
    from: offset,
    to: offset + 3,
    value: 0.8,
    min: 0,
    max: 1,
  };

  it('shows the editor’s sliders inside the shown definition', () => {
    const v = make();
    v.dispatch({ effects: setSliders.of({ code: DOC, sliders: [SPEC] }) });
    openLaneCard(v, at(v, 5, ' s ') + 1);
    rows()[0]!.click();
    rows()[0]!.click(); // drums
    expect(crumbs()).toBe('fills › snareBuild › drums');
    const c = code()!;
    expect(c.state.field(sliderField)).toEqual([{ spec: SPEC, from: offset, to: offset + 3 }]);
    expect(card()!.querySelectorAll('.cm-strudel-slider input')).toHaveLength(1);
  });

  it('keeps a drag’s rewrite in the draft, out of the file until Save', () => {
    const v = make();
    v.dispatch({ effects: setSliders.of({ code: DOC, sliders: [SPEC] }) });
    openLaneCard(v, at(v, 5, ' s ') + 1);
    rows()[0]!.click();
    rows()[0]!.click();
    const c = code()!;
    c.dispatch({
      changes: { from: offset, to: offset + 3, insert: '0.5' },
      annotations: [sliderEdit.of(SPEC.sliderId), Transaction.addToHistory.of(false)],
      userEvent: 'input.slider',
    });
    expect(v.state.doc.toString()).toBe(DOC);
    expect(c.state.doc.toString()).toContain('slider(0.5, 0, 1)');
    expect(c.state.field(sliderField)[0]).toMatchObject({ from: offset, to: offset + 3 });
    card()!.querySelector<HTMLButtonElement>('.cm-laneCard-save')!.click();
    expect(v.state.doc.line(1).text).toContain('slider(0.5, 0, 1)');
    expect(v.state.field(laneCardField)).not.toBeNull();
  });
});

describe('audition controls in the card (#219)', () => {
  it('has Play on each clip row, and in the header at every level for the clip the path started from', () => {
    const v = make();
    openLaneCard(v, at(v, 5, 't"'));
    const plays = () => [...card()!.querySelectorAll<HTMLElement>('.cm-laneCard-play')];
    const header = () =>
      card()!.querySelector<HTMLElement>('.cm-laneCard-headerPlay')?.getAttribute('aria-label');
    // At the lane list: the hovered letter's clip.
    expect(header()).toBe('Play tomFill');
    expect(plays().map((b) => b.getAttribute('aria-label'))).toEqual([
      'Play tomFill',
      'Play snareBuild',
      'Play tomFill',
    ]);
    expect(card()!.querySelector('.cm-laneCard-loop')!.getAttribute('aria-pressed')).toBe('false');
    rows()[0]!.click(); // snareBuild
    expect(header()).toBe('Play snareBuild');
    rows()[0]!.click(); // drums, an instrument of snareBuild
    expect(crumbs()).toBe('fills › snareBuild › drums');
    expect(header()).toBe('Play snareBuild');
    expect(plays()).toHaveLength(1);
  });

  it('plays the lane’s first clip from a lane name’s card', () => {
    const v = make();
    openLaneCard(v, at(v, 5, 'fills') + 1);
    expect(
      card()!.querySelector<HTMLElement>('.cm-laneCard-headerPlay')!.getAttribute('aria-label'),
    ).toBe('Play snareBuild');
  });

  it('shows the playing clip’s highlights inside the card’s code', () => {
    const v = make();
    const c = openSnareBuild(v);
    const from = DOC.indexOf('x*4');
    v.dispatch({
      effects: setHighlights.of({ evalId: 'e1', code: DOC, ranges: [[from, from + 1]] }),
    });
    const marks: string[] = [];
    c.state.facet(EditorView.decorations).forEach((d) => {
      if (typeof d === 'function') return;
      d.between(0, c.state.doc.length, (a, b) => void marks.push(c.state.sliceDoc(a, b)));
    });
    expect(marks).toContain('x');
  });
});

describe('auditioning a draft (2026-12-03)', () => {
  it('plays the card’s unsaved code, with the file’s other definitions', () => {
    const played: { code: string; doc: string }[] = [];
    const state = EditorState.create({
      doc: DOC,
      extensions: [
        javascript(),
        history(),
        laneCard({
          sliders: handlers,
          audition: {
            play: (r) => void played.push({ code: r.code, doc: r.doc }),
            pause: () => {},
            stop: () => {},
            setLoop: () => {},
          },
        }),
      ],
    });
    ensureSyntaxTree(state, state.doc.length, 5000);
    view = new EditorView({ state: state.update({}).state, parent: document.body });
    const c = openSnareBuild(view);
    const end = c.state.doc.length - 2;
    type(c, end, end, ' x');
    card()!.querySelector<HTMLButtonElement>('.cm-laneCard-play')!.click();
    expect(played).toHaveLength(1);
    expect(played[0]!.code).toContain('drums.struct("x*4 x")');
    expect(played[0]!.code).toContain('const drums =');
    expect(played[0]!.doc).toContain('drums.struct("x*4 x")');
    expect(view.state.doc.toString()).toBe(DOC);
  });
});

describe('diff', () => {
  it('is the smallest single replacement', () => {
    expect(diff('abcdef', 'abXdef')).toEqual({ from: 2, to: 3, insert: 'X' });
    expect(diff('abc', 'abc')).toEqual({ from: 3, to: 3, insert: '' });
    expect(diff('aaa', 'aaaa')).toEqual({ from: 3, to: 3, insert: 'a' });
    expect(diff('abc', '')).toEqual({ from: 0, to: 3, insert: '' });
  });
});
