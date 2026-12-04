import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import { bracketMatching, ensureSyntaxTree } from '@codemirror/language';
import {
  Annotation,
  Compartment,
  EditorState,
  StateEffect,
  StateField,
  Transaction,
  type Extension,
} from '@codemirror/state';
import {
  Decoration,
  drawSelection,
  EditorView,
  type DecorationSet,
  keymap,
  lineNumbers,
  type ViewUpdate,
} from '@codemirror/view';
import { streuselHighlighting } from './highlight-style';
import type { Range } from './lane-targets';
import { highlightField } from './playback-highlights';
import {
  replaceSliders,
  sliderField,
  sliderWidgets,
  type PlacedSlider,
  type SliderHandlers,
} from './slider-widgets';

/**
 * The lane card's code editor (#219, spec §10): a small CodeMirror view showing one definition, bound
 * to its range of the main document. Edits here are a **draft** (2026-12-03, operator): the file is
 * unchanged, and the main editor doesn't move, until Save.
 *
 * - typing, slider drags and undo/redo stay in this view, with its own history;
 * - Save writes the draft into the main document as one undo step, without scrolling the main editor;
 * - while clean, any main update is mirrored here (text, sliders, playback highlights). While dirty, the
 *   range is only followed, and the draft is kept.
 *
 * Nothing is evaluated. The view is destroyed with the card level that made it.
 */

/** Marks main-view transactions that came from the lane card, so the card stays open through them. */
export const laneCardEdit = Annotation.define<true>();
/** Marks this view's own catch-up with the main text, so it isn't counted as a draft edit. */
const fromMain = Annotation.define<true>();

export interface BoundEditorOptions {
  /** Escape in the code: discards the draft and closes the card. */
  onEscape(): void;
  /** Cmd/Ctrl+S in the code: saves the draft. */
  onSave(): void;
  /** The draft changed, or became clean or dirty. */
  onEdit(): void;
  /** The bound range is gone: the definition was deleted. */
  onGone(): void;
  /** Slider drags, the same handlers as the main editor's. */
  sliders: SliderHandlers;
}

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
  private lastMarks: DecorationSet | undefined | null;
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
        {
          key: 'Mod-s',
          run: () => {
            this.options.onSave();
            return true;
          },
          preventDefault: true,
        },
      ]),
      // The draft's own history: Cmd/Ctrl+Z undoes edits not yet saved.
      history(),
      keymap.of(historyKeymap),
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

  /** This view's transactions: applied here only. The file changes on Save. */
  private dispatch(trs: readonly Transaction[], view: EditorView) {
    view.update(trs);
    if (this.gone) return;
    if (trs.some((tr) => tr.docChanged && !tr.annotation(fromMain))) {
      // A draft that no longer differs from the file shows the file's highlights again.
      if (!this.dirty) this.mirror(this.main.state, true);
      else if (this.lastMarks !== null) {
        this.lastMarks = null;
        view.dispatch({ effects: setMirror.of(Decoration.none), annotations: fromMain.of(true) });
      }
      this.options.onEdit();
    }
  }

  /** The file's text for the bound range. */
  private get saved(): string {
    return this.main.state.sliceDoc(this.range.from, this.range.to);
  }

  /** Whether the card's code differs from the file. */
  get dirty(): boolean {
    return !this.gone && this.view.state.doc.toString() !== this.saved;
  }

  /** Writes the draft into the file: one undo step, without moving the main editor's view. */
  save(): boolean {
    if (!this.dirty || this.main.state.readOnly) return false;
    const change = diff(this.saved, this.view.state.doc.toString());
    const offset = this.range.from;
    this.main.dispatch({
      changes: { from: change.from + offset, to: change.to + offset, insert: change.insert },
      annotations: laneCardEdit.of(true),
      userEvent: 'input.laneCard',
    });
    return true;
  }

  /** Puts the file's text back into the card. */
  discard() {
    if (!this.dirty) return;
    const change = diff(this.view.state.doc.toString(), this.saved);
    this.view.dispatch({
      changes: change,
      annotations: [fromMain.of(true), Transaction.addToHistory.of(false)],
    });
    this.mirror(this.main.state, true);
  }

  /** The main state with the draft applied: what an audition of the draft plays. */
  draftState(): EditorState {
    const state = this.main.state;
    if (!this.dirty) return state;
    const change = diff(this.saved, this.view.state.doc.toString());
    const next = state.update({
      changes: {
        from: change.from + this.range.from,
        to: change.to + this.range.from,
        insert: change.insert,
      },
    }).state;
    ensureSyntaxTree(next, next.doc.length, 200);
    return next;
  }

  /** Sliders and playback highlights from the file, while the card shows the file's text. */
  private mirror(main: EditorState, force: boolean) {
    const effects = [];
    const sliders = main.field(sliderField, false);
    if (force || sliders !== this.lastSliders) {
      this.lastSliders = sliders;
      effects.push(replaceSliders.of(slidersIn(main, this.range)));
    }
    const marks = main.field(highlightField, false)?.decorations;
    if (force || marks !== this.lastMarks) {
      this.lastMarks = marks;
      effects.push(setMirror.of(marksIn(main, this.range)));
    }
    if (effects.length) this.view.dispatch({ effects, annotations: fromMain.of(true) });
  }

  /** Called on every main-view update: follows the range, and catches up with the file while clean. */
  mainUpdate(u: ViewUpdate) {
    if (this.gone) return;
    // Whether the card matched the file before this update: a draft is never overwritten.
    const wasClean =
      this.view.state.doc.toString() === u.startState.sliceDoc(this.range.from, this.range.to);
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
    if (!wasClean) {
      if (effects.length) this.view.dispatch({ effects, annotations: fromMain.of(true) });
      // Saved elsewhere to the same text (or the file now matches): the card shows the file again.
      if (!this.dirty) {
        this.mirror(u.state, true);
        this.options.onEdit();
      }
      return;
    }
    const text = u.state.sliceDoc(this.range.from, this.range.to);
    const mine = this.view.state.doc.toString();
    const catchUp = text === mine ? null : diff(mine, text);
    // Undo/redo in the editor leave the cursor at the end of what they changed, as in any editor.
    const history = u.transactions.some((t) => t.isUserEvent('undo') || t.isUserEvent('redo'));
    const selection =
      history && catchUp ? { anchor: catchUp.from + catchUp.insert.length } : undefined;
    if (catchUp || effects.length || selection)
      this.view.dispatch({
        ...(catchUp ? { changes: catchUp } : {}),
        ...(selection ? { selection } : {}),
        effects,
        // The file's own changes aren't the draft's to undo.
        annotations: [fromMain.of(true), Transaction.addToHistory.of(false)],
      });
    this.mirror(u.state, !!catchUp);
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
