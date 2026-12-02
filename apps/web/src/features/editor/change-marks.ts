// Change marks (#180): after an AI change applies as targeted edits, each changed place is marked in the
// editor until the next AI change, the user edits it, or the marks are dismissed. Marks live only in this
// editor state: effect-only transactions add, flash and clear them, so they never touch the document, the
// undo history, the selection or the unsaved state, and they are never stored anywhere.
import {
  EditorSelection,
  RangeSet,
  StateEffect,
  StateField,
  type EditorState,
  type Extension,
  type Range,
  type Transaction,
} from '@codemirror/state';
import {
  Decoration,
  EditorView,
  GutterMarker,
  WidgetType,
  gutterLineClass,
  keymap,
  showPanel,
  type DecorationSet,
  type Panel,
} from '@codemirror/view';

/** One changed place, in the current document's positions. `from === to` for a removal. */
export interface ChangeMark {
  id: number;
  from: number;
  to: number;
}

/** A change as `applyEdits` gives it, in the original document's positions. */
interface AppliedChange {
  from: number;
  to: number;
  insert: string;
}

/** New marks (positions in the document after the transaction), or null to clear them. */
export const setMarks = StateEffect.define<readonly ChangeMark[] | null>();
/** Pulses one mark (after a jump), or every mark (`'all'`, on arrival); null ends the pulse. */
export const flashMarks = StateEffect.define<number | 'all' | null>();

interface MarksState {
  marks: readonly ChangeMark[];
  flash: number | 'all' | null;
  decorations: DecorationSet;
}

/**
 * Where each change lands in the document after all of them apply. A change that adds whole lines
 * starts or ends with a line break; the mark covers only the new lines, not the neighbour it hangs off.
 */
export function marksFor(changes: readonly AppliedChange[], firstId: number): ChangeMark[] {
  let shift = 0;
  return changes.map((c, i) => {
    let from = c.from + shift;
    let to = from + c.insert.length;
    shift += c.insert.length - (c.to - c.from);
    if (c.insert.length > 1 && c.insert.startsWith('\n')) from += 1;
    else if (c.insert.length > 1 && c.insert.endsWith('\n')) to -= 1;
    return { id: firstId + i, from, to };
  });
}

class RemovedWidget extends WidgetType {
  constructor(readonly block: boolean) {
    super();
  }
  eq(other: RemovedWidget) {
    return other.block === this.block;
  }
  toDOM() {
    const el = document.createElement(this.block ? 'div' : 'span');
    el.className = this.block ? 'cm-ai-removed-line' : 'cm-ai-removed';
    el.setAttribute('aria-hidden', 'true');
    return el;
  }
  ignoreEvent() {
    return true;
  }
}

/** A class on the line-number gutter: a bar for changed lines, a wedge below removed ones. */
class ChangedGutter extends GutterMarker {
  constructor(className: string) {
    super();
    this.elementClass = className;
  }
  eq(other: ChangedGutter) {
    return other.elementClass === this.elementClass;
  }
}
const gutterChanged = new ChangedGutter('cm-ai-gutter-changed');
const gutterRemoved = new ChangedGutter('cm-ai-gutter-removed');

function gutterClasses(state: EditorState) {
  const doc = state.doc;
  const lines = new Map<number, GutterMarker>();
  for (const m of currentMarks(state)) {
    if (m.from === m.to) {
      const line = doc.lineAt(m.from).from;
      if (!lines.has(line)) lines.set(line, gutterRemoved);
      continue;
    }
    for (let n = doc.lineAt(m.from).number; n <= doc.lineAt(m.to).number; n++)
      lines.set(doc.line(n).from, gutterChanged);
  }
  return RangeSet.of(
    [...lines].map(([from, marker]) => marker.range(from)),
    true,
  );
}

const changedLine = Decoration.line({ class: 'cm-ai-changed-line' });
const changedLinePulse = Decoration.line({ class: 'cm-ai-changed-line cm-ai-pulse' });
const changedText = Decoration.mark({ class: 'cm-ai-changed' });

/** True when [from, to) covers whole lines, so a line tint already says everything. */
const wholeLines = (state: EditorState, from: number, to: number) =>
  state.doc.lineAt(from).from === from && state.doc.lineAt(to).to === to;

function decorate(
  state: EditorState,
  marks: readonly ChangeMark[],
  flash: MarksState['flash'],
): DecorationSet {
  const out: Range<Decoration>[] = [];
  for (const m of marks) {
    const pulse = flash === 'all' || flash === m.id;
    if (m.from === m.to) {
      const block = state.doc.lineAt(m.from).from === m.from;
      out.push(
        Decoration.widget({ widget: new RemovedWidget(block), side: -1, block }).range(m.from),
      );
      continue;
    }
    const first = state.doc.lineAt(m.from).number;
    const last = state.doc.lineAt(m.to).number;
    for (let n = first; n <= last; n++)
      out.push((pulse ? changedLinePulse : changedLine).range(state.doc.line(n).from));
    if (!wholeLines(state, m.from, m.to)) out.push(changedText.range(m.from, m.to));
  }
  return Decoration.set(out, true);
}

const EMPTY: MarksState = { marks: [], flash: null, decorations: Decoration.none };

/** Marks still in place after a transaction: any change that touches one removes it (task brief E4). */
function mapMarks(marks: readonly ChangeMark[], tr: Transaction): ChangeMark[] {
  const out: ChangeMark[] = [];
  for (const m of marks) {
    if (tr.changes.touchesRange(m.from, m.to)) continue;
    out.push({ ...m, from: tr.changes.mapPos(m.from, 1), to: tr.changes.mapPos(m.to, -1) });
  }
  return out;
}

export const marksField = StateField.define<MarksState>({
  create: () => EMPTY,
  update(value, tr) {
    let { marks, flash } = value;
    let dirty = false;
    const incoming = tr.effects.find((e) => e.is(setMarks));
    if (incoming) {
      // Set together with the AI change that made them, so they are already in its positions.
      marks = incoming.value ?? [];
      flash = null;
      dirty = true;
    } else if (tr.docChanged && marks.length) {
      marks = mapMarks(marks, tr);
      dirty = true;
    }
    for (const e of tr.effects)
      if (e.is(flashMarks)) {
        flash = e.value;
        dirty = true;
      }
    if (!marks.length) return marks === value.marks ? value : EMPTY;
    if (!dirty) return value;
    return { marks, flash, decorations: decorate(tr.state, marks, flash) };
  },
  provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
});

export const currentMarks = (state: EditorState) => state.field(marksField, false)?.marks ?? [];

/** The mark after (dir 1) or before (dir -1) the cursor, wrapping around. */
export function neighbourMark(state: EditorState, dir: 1 | -1): ChangeMark | null {
  const marks = [...currentMarks(state)].sort((a, b) => a.from - b.from);
  if (!marks.length) return null;
  const head = state.selection.main.head;
  if (dir === 1) return marks.find((m) => m.from > head) ?? marks[0]!;
  return [...marks].reverse().find((m) => m.from < head) ?? marks[marks.length - 1]!;
}

/** How long a pulse lasts; also in the CSS animation below. */
export const PULSE_MS = 1000;

/**
 * Moves the cursor to a mark, scrolls just enough to show it and pulses it. Only ever called because
 * the user asked (a chip, the change bar or its shortcut). False when the mark is gone.
 */
export function goToMark(view: EditorView, id: number): boolean {
  const mark = currentMarks(view.state).find((m) => m.id === id);
  if (!mark) return false;
  view.dispatch({
    selection: EditorSelection.cursor(mark.from),
    effects: [EditorView.scrollIntoView(mark.from, { y: 'nearest' }), flashMarks.of(id)],
  });
  view.focus();
  setTimeout(() => {
    if (view.state.field(marksField, false)?.flash === id)
      view.dispatch({ effects: flashMarks.of(null) });
  }, PULSE_MS);
  return true;
}

function step(view: EditorView, dir: 1 | -1): boolean {
  const mark = neighbourMark(view.state, dir);
  return mark ? goToMark(view, mark.id) : false;
}

export const clearMarks = (view: EditorView) => {
  if (currentMarks(view.state).length) view.dispatch({ effects: setMarks.of(null) });
};

/** Which marks are scrolled out of sight, above and below. Zero when layout is unknown (tests). */
export function offscreen(view: EditorView): { above: number; below: number } {
  const box = view.scrollDOM.getBoundingClientRect();
  if (box.height <= 0) return { above: 0, below: 0 };
  let above = 0;
  let below = 0;
  for (const m of currentMarks(view.state)) {
    const top = view.documentTop + view.lineBlockAt(m.from).top;
    const bottom = view.documentTop + view.lineBlockAt(m.to).bottom;
    if (bottom <= box.top) above++;
    else if (top >= box.bottom) below++;
  }
  return { above, below };
}

/** The text of the change bar: the count, then which way the off-screen ones are. */
export function barText(count: number, above: number, below: number): string {
  const total = `${count} ${count === 1 ? 'change' : 'changes'}`;
  const hidden = [above ? `${above} above` : '', below ? `${below} below` : '']
    .filter(Boolean)
    .join(', ');
  return hidden ? `${total} · ${hidden}` : total;
}

function button(label: string, text: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'cm-ai-bar-button';
  b.setAttribute('aria-label', label);
  b.title = label;
  b.textContent = text;
  b.addEventListener('click', onClick);
  return b;
}

/** The change bar (task brief E7): a CodeMirror panel above the code, so it never scrolls away. */
function changeBar(view: EditorView): Panel {
  const dom = document.createElement('div');
  dom.className = 'cm-ai-bar';
  dom.setAttribute('role', 'toolbar');
  dom.setAttribute('aria-label', 'AI changes');
  const status = document.createElement('span');
  status.className = 'cm-ai-bar-status';
  status.setAttribute('aria-live', 'polite');
  dom.append(
    status,
    button('Previous change (Shift+Alt+F5)', '↑', () => step(view, -1)),
    button('Next change (Alt+F5)', '↓', () => step(view, 1)),
    button('Dismiss change marks', '✕', () => clearMarks(view)),
  );
  const render = () => {
    const { above, below } = offscreen(view);
    const text = barText(currentMarks(view.state).length, above, below);
    if (status.textContent !== text) status.textContent = text;
  };
  const onScroll = () => render();
  return {
    dom,
    top: true,
    mount() {
      view.scrollDOM.addEventListener('scroll', onScroll, { passive: true });
      render();
    },
    update(update) {
      if (
        update.docChanged ||
        update.viewportChanged ||
        update.geometryChanged ||
        update.transactions.length
      )
        render();
    },
    destroy() {
      view.scrollDOM.removeEventListener('scroll', onScroll);
    },
  };
}

const markKeys = keymap.of([
  { key: 'Alt-F5', run: (v) => step(v, 1), preventDefault: true },
  { key: 'Shift-Alt-F5', run: (v) => step(v, -1), preventDefault: true },
]);

/** Change marks, their gutter, the change bar and the next/previous shortcuts. */
export function changeMarks(): Extension {
  return [
    marksField,
    showPanel.from(marksField, (value) => (value.marks.length ? changeBar : null)),
    gutterLineClass.compute([marksField], gutterClasses),
    markKeys,
    EditorView.theme({
      // Background and gutter only: playback highlights (#97) use an outline, which stays on top.
      '.cm-ai-changed-line': {
        backgroundColor: 'color-mix(in srgb, var(--ai-change) 10%, transparent)',
      },
      // A light tint keeps syntax colours readable in both themes; the underline marks the exact
      // changed text without relying on colour.
      '.cm-ai-changed': {
        backgroundColor: 'color-mix(in srgb, var(--ai-change) 14%, transparent)',
        boxShadow: 'inset 0 -2px 0 var(--ai-change)',
      },
      '.cm-ai-pulse': { animation: `cm-ai-pulse ${PULSE_MS}ms ease-out 1` },
      '@keyframes cm-ai-pulse': {
        from: { backgroundColor: 'color-mix(in srgb, var(--ai-change) 40%, transparent)' },
      },
      '@media (prefers-reduced-motion: reduce)': {
        '.cm-ai-pulse': { animation: 'none' },
      },
      // On the line numbers: a solid bar for added or changed lines, a wedge where lines were removed,
      // so they differ in shape, not only colour.
      '.cm-lineNumbers .cm-ai-gutter-changed': {
        boxShadow: 'inset -3px 0 0 var(--ai-change)',
      },
      '.cm-lineNumbers .cm-ai-gutter-removed': {
        background:
          'linear-gradient(to bottom left, var(--destructive) 50%, transparent 50%) no-repeat top right / 6px 6px',
      },
      '.cm-ai-removed-line': {
        height: '0',
        borderTop: '2px dashed var(--destructive)',
      },
      '.cm-ai-removed': {
        display: 'inline-block',
        width: '0',
        height: '1em',
        verticalAlign: 'text-bottom',
        borderLeft: '2px dashed var(--destructive)',
      },
      '.cm-ai-bar': {
        display: 'flex',
        alignItems: 'center',
        gap: '4px',
        padding: '2px 8px',
        fontSize: '12px',
        fontFamily: 'var(--font-sans, inherit)',
        color: 'var(--muted-foreground)',
        backgroundColor: 'var(--muted)',
        borderBottom: '1px solid var(--border)',
      },
      '.cm-ai-bar-status': { marginRight: 'auto' },
      '.cm-ai-bar-button': {
        minWidth: '24px',
        height: '22px',
        borderRadius: '4px',
        color: 'var(--foreground)',
        background: 'transparent',
        border: 'none',
        cursor: 'pointer',
      },
      '.cm-ai-bar-button:hover': { backgroundColor: 'var(--border)' },
      '.cm-ai-bar-button:focus-visible': {
        outline: '2px solid var(--ring)',
        outlineOffset: '-2px',
      },
    }),
  ];
}
