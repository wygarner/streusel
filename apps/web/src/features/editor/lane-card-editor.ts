import { defaultKeymap, redo, undo } from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import { bracketMatching } from '@codemirror/language';
import {
  Annotation,
  Compartment,
  EditorState,
  StateEffect,
  StateField,
  Transaction,
  type ChangeSpec,
  type Extension,
  type StateCommand,
} from '@codemirror/state';
import {
  Decoration,
  drawSelection,
  EditorView,
  type DecorationSet,
  keymap,
  lineNumbers,
  type Command,
  type ViewUpdate,
} from '@codemirror/view';
import { streuselHighlighting } from './highlight-style';
import type { Range } from './lane-targets';
import { highlightField } from './playback-highlights';
import {
  replaceSliders,
  sliderEdit,
  sliderField,
  sliderWidgets,
  type PlacedSlider,
  type SliderHandlers,
} from './slider-widgets';

/**
 * The lane card's code editor (#219, spec §10, task brief E2–E6): a small CodeMirror view showing one
 * definition, bound to its range of the main document. The main document is the only source of truth:
 *
 * - an edit here is forwarded to the main view at once (one undo history, unsaved state, change marks);
 * - Cmd/Ctrl+Z here undoes in the main view;
 * - after any main update, the range is mapped and this view is brought back in line with the main text.
 *
 * Nothing is evaluated. The view is destroyed with the card level that made it.
 */

/** Marks main-view transactions that came from the lane card, so the card stays open through them. */
export const laneCardEdit = Annotation.define<true>();
/** Marks this view's own catch-up with the main text, so it isn't forwarded back. */
const fromMain = Annotation.define<true>();

export interface BoundEditorOptions {
  /** Escape in the code: closes the card. */
  onEscape(): void;
  /** The code was edited from here (debounced refreshes of the rest of the card hang off this). */
  onEdit(): void;
  /** The bound range is gone: the definition was deleted. */
  onGone(): void;
  /** Slider drags, the same handlers as the main editor's. */
  sliders: SliderHandlers;
}

/** Main views whose next scroll-into-view is skipped: undo/redo run from the card (see `onMain`). */
const holdScroll = new WeakSet<EditorView>();

/**
 * Keeps the main editor where it is for undo/redo run from the card. History scrolls the editor to the
 * change, which would move the playlist row (and the card on it) out of view and close the card.
 */
export const cardScrollHold: Extension = EditorView.scrollHandler.of((view) => {
  if (!holdScroll.has(view)) return false;
  holdScroll.delete(view);
  return true;
});

/** The main editor's playback highlights inside the card's range, in the card's positions (#219). */
const setMirror = StateEffect.define<DecorationSet>();
const mirrorField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, tr) {
    let next = marks.map(tr.changes);
    for (const e of tr.effects) if (e.is(setMirror)) next = e.value;
    return next;
  },
  provide: (f) => EditorView.decorations.from(f),
});
const playing = Decoration.mark({ class: 'cm-strudel-playing' });

/** The main view's highlight marks between `range`, shifted into the card. */
function marksIn(main: EditorState, range: Range): DecorationSet {
  const marks = main.field(highlightField, false)?.decorations;
  if (!marks) return Decoration.none;
  const out = [];
  for (let it = marks.iter(range.from); it.value && it.from < range.to; it.next())
    if (it.to <= range.to && it.from >= range.from)
      out.push(playing.range(it.from - range.from, it.to - range.from));
  return Decoration.set(out, true);
}

/** A history command run on the main view from the card (one undo history, spec §10). */
function onMain(main: EditorView, command: StateCommand): Command {
  return () =>
    command({
      state: main.state,
      dispatch: (tr) => {
        if (tr.scrollIntoView) {
          holdScroll.add(main);
          // Dropped if CodeMirror ends up not scrolling at all.
          setTimeout(() => holdScroll.delete(main), 500);
        }
        main.dispatch(tr);
      },
    });
}

/** The sliders of `main` inside `range`, in the card's positions. */
function slidersIn(main: EditorState, range: Range): PlacedSlider[] {
  return (main.field(sliderField, false) ?? [])
    .filter((s) => s.from >= range.from && s.to <= range.to)
    .map((s) => ({ ...s, from: s.from - range.from, to: s.to - range.from }));
}

export class BoundEditor {
  readonly view: EditorView;
  private range: Range;
  private readOnly = new Compartment();
  private numbers = new Compartment();
  private firstLine: number;
  private lastSliders: readonly PlacedSlider[] | undefined;
  private lastMarks: DecorationSet | undefined;
  private gone = false;

  constructor(
    private main: EditorView,
    range: Range,
    private options: BoundEditorOptions,
  ) {
    this.range = { ...range };
    this.firstLine = main.state.doc.lineAt(range.from).number;
    this.lastSliders = main.state.field(sliderField, false);
    this.view = new EditorView({
      state: EditorState.create({
        doc: main.state.sliceDoc(range.from, range.to),
        extensions: this.extensions(),
      }),
      dispatchTransactions: (trs, view) => this.dispatch(trs, view),
    });
    this.view.dom.dataset.testid = 'lane-card-code';
    this.lastMarks = main.state.field(highlightField, false)?.decorations;
    const sliders = slidersIn(main.state, range);
    this.view.dispatch({
      effects: [replaceSliders.of(sliders), setMirror.of(marksIn(main.state, range))],
    });
  }

  /** Where the definition is in the main document now. */
  get bound(): Range {
    return { ...this.range };
  }

  private extensions(): Extension[] {
    const { main } = this;
    return [
      // Highest precedence: Escape closes the card even when CodeMirror would use it.
      keymap.of([
        {
          key: 'Escape',
          run: () => {
            this.options.onEscape();
            return true;
          },
        },
        { key: 'Mod-z', run: onMain(main, undo), preventDefault: true },
        { key: 'Mod-Shift-z', run: onMain(main, redo), preventDefault: true },
        { key: 'Mod-y', run: onMain(main, redo), preventDefault: true },
      ]),
      // No Tab binding, so Tab moves focus on rather than inserting (spec §10, accessibility).
      keymap.of(defaultKeymap),
      this.numbers.of(this.lineNumbers()),
      drawSelection(),
      bracketMatching(),
      javascript(),
      streuselHighlighting(),
      sliderWidgets(this.options.sliders),
      mirrorField,
      EditorView.lineWrapping,
      this.readOnly.of(EditorState.readOnly.of(main.state.readOnly)),
      EditorView.contentAttributes.of({ 'aria-label': 'Definition code' }),
      EditorView.theme({
        '&': { fontSize: '12px', backgroundColor: 'transparent', color: 'var(--foreground)' },
        '.cm-content': { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' },
        '.cm-gutters': {
          backgroundColor: 'transparent',
          border: 'none',
          color: 'var(--muted-foreground)',
        },
        '&.cm-focused': { outline: '2px solid var(--ring)', outlineOffset: '-2px' },
        '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--foreground)' },
      }),
    ];
  }

  private lineNumbers(): Extension {
    const offset = this.firstLine - 1;
    return lineNumbers({ formatNumber: (n) => String(n + offset) });
  }

  /** This view's transactions: applied here, and edits forwarded to the main view. */
  private dispatch(trs: readonly Transaction[], view: EditorView) {
    view.update(trs);
    if (this.gone) return;
    for (const tr of trs) {
      if (!tr.docChanged || tr.annotation(fromMain)) continue;
      const changes: ChangeSpec[] = [];
      const offset = this.range.from;
      tr.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) =>
        changes.push({ from: fromA + offset, to: toA + offset, insert: inserted.toString() }),
      );
      const slider = tr.annotation(sliderEdit);
      const userEvent = tr.annotation(Transaction.userEvent);
      this.main.dispatch({
        changes,
        annotations: [
          laneCardEdit.of(true),
          ...(slider ? [sliderEdit.of(slider)] : []),
          ...(tr.annotation(Transaction.addToHistory) === false
            ? [Transaction.addToHistory.of(false)]
            : []),
        ],
        ...(userEvent ? { userEvent } : {}),
      });
      this.options.onEdit();
    }
  }

  /** Called on every main-view update: follows the range and catches up with the main text. */
  mainUpdate(u: ViewUpdate) {
    if (this.gone) return;
    const effects = [];
    if (u.startState.readOnly !== u.state.readOnly)
      effects.push(this.readOnly.reconfigure(EditorState.readOnly.of(u.state.readOnly)));
    if (u.docChanged) {
      const from = u.changes.mapPos(this.range.from, -1);
      const to = u.changes.mapPos(this.range.to, 1);
      if (to <= from) {
        this.gone = true;
        this.options.onGone();
        return;
      }
      this.range = { from, to };
      const line = u.state.doc.lineAt(from).number;
      if (line !== this.firstLine) {
        this.firstLine = line;
        effects.push(this.numbers.reconfigure(this.lineNumbers()));
      }
    }
    const text = u.state.sliceDoc(this.range.from, this.range.to);
    const mine = this.view.state.doc.toString();
    const catchUp = text === mine ? null : diff(mine, text);
    const sliders = u.state.field(sliderField, false);
    if (catchUp || sliders !== this.lastSliders) {
      this.lastSliders = sliders;
      effects.push(replaceSliders.of(slidersIn(u.state, this.range)));
    }
    const marks = u.state.field(highlightField, false)?.decorations;
    if (catchUp || marks !== this.lastMarks) {
      this.lastMarks = marks;
      effects.push(setMirror.of(marksIn(u.state, this.range)));
    }
    // Undo/redo leave the cursor at the end of what they changed, as in any editor.
    const history = u.transactions.some((t) => t.isUserEvent('undo') || t.isUserEvent('redo'));
    const selection =
      history && catchUp ? { anchor: catchUp.from + catchUp.insert.length } : undefined;
    if (!catchUp && !effects.length && !selection) return;
    this.view.dispatch({
      ...(catchUp ? { changes: catchUp } : {}),
      ...(selection ? { selection } : {}),
      effects,
      annotations: fromMain.of(true),
    });
  }

  destroy() {
    this.gone = true;
    this.view.destroy();
  }
}

/** The smallest single replacement turning `a` into `b`, so the cursor here stays put. */
export function diff(a: string, b: string): { from: number; to: number; insert: string } {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  return { from: start, to: endA, insert: b.slice(start, endB) };
}
