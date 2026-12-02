import {
  EditorSelection,
  Prec,
  StateEffect,
  StateField,
  type EditorState,
  type Extension,
} from '@codemirror/state';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  keymap,
  type DecorationSet,
  type PluginValue,
} from '@codemirror/view';
import { occurrences, variableAt } from './code-scopes';
import { isMac } from './definition-card';
import { symbolAt, type Range } from './lane-targets';

/**
 * VS Code-style navigation (#206, spec §6 and §8): F12 and Cmd/Ctrl+click go to a definition, Go
 * Back returns, Cmd/Ctrl underlines what can be followed, and the variable under the cursor has its
 * occurrences highlighted. Only the selection and scroll change: never the document or history.
 */

export const BACK_LIMIT = 20;

/** Positions to return to, per editor, in memory only. */
const backStacks = new WeakMap<EditorView, number[]>();

export function backStack(view: EditorView): number[] {
  let stack = backStacks.get(view);
  if (!stack) backStacks.set(view, (stack = []));
  return stack;
}

/** Goes to `target`, remembering `origin` (the cursor, or where Cmd/Ctrl+click landed) for Go Back. */
function jump(view: EditorView, target: Range, origin = view.state.selection.main.head) {
  const stack = backStack(view);
  stack.push(origin);
  if (stack.length > BACK_LIMIT) stack.splice(0, stack.length - BACK_LIMIT);
  view.dispatch({
    selection: EditorSelection.single(target.from, target.to),
    effects: EditorView.scrollIntoView(target.from, { y: 'center' }),
    userEvent: 'select',
  });
  view.focus();
}

/** F12: follow the symbol at the cursor. */
export function goToDefinition(view: EditorView): boolean {
  const sym = symbolAt(view.state, view.state.selection.main.head);
  if (!sym) return false;
  jump(view, sym.target);
  return true;
}

/** Go Back. Returns false with nothing to go back to, so the key keeps its usual meaning. */
export function goBack(view: EditorView): boolean {
  const pos = backStack(view).pop();
  if (pos === undefined) return false;
  const at = Math.min(pos, view.state.doc.length);
  view.dispatch({
    selection: EditorSelection.cursor(at),
    effects: EditorView.scrollIntoView(at, { y: 'center' }),
    userEvent: 'select',
  });
  return true;
}

const modKey = (e: MouseEvent | KeyboardEvent) => (isMac() ? e.metaKey : e.ctrlKey);

// ── Cmd/Ctrl underline ────────────────────────────────────────────────────────────────────────────

const setLink = StateEffect.define<Range | null>();
const linkMark = Decoration.mark({ class: 'cm-gotoLink' });

export const linkField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    for (const e of tr.effects)
      if (e.is(setLink))
        return e.value
          ? Decoration.set([linkMark.range(e.value.from, e.value.to)])
          : Decoration.none;
    return tr.docChanged ? Decoration.none : value;
  },
  provide: (f) => EditorView.decorations.from(f),
});

class LinkTracker implements PluginValue {
  pointer: { x: number; y: number } | null = null;
  mod = false;
  shown: Range | null = null;
  onKey = (e: KeyboardEvent) => {
    this.mod = modKey(e);
    this.refresh();
  };
  onBlur = () => {
    this.mod = false;
    this.refresh();
  };

  constructor(private view: EditorView) {
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
    window.addEventListener('blur', this.onBlur);
  }

  move(e: MouseEvent) {
    this.pointer = { x: e.clientX, y: e.clientY };
    this.mod = modKey(e);
    this.refresh();
  }

  leave() {
    this.pointer = null;
    this.refresh();
  }

  refresh() {
    let next: Range | null = null;
    if (this.mod && this.pointer) {
      const pos = this.view.posAtCoords(this.pointer);
      const sym = pos === null ? null : symbolAt(this.view.state, pos);
      next = sym ? { from: sym.from, to: sym.to } : null;
    }
    if (next?.from === this.shown?.from && next?.to === this.shown?.to) return;
    this.shown = next;
    this.view.dispatch({ effects: setLink.of(next) });
  }

  destroy() {
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKey);
    window.removeEventListener('blur', this.onBlur);
  }
}

const linkTracker = ViewPlugin.fromClass(LinkTracker, {
  eventHandlers: {
    mousemove(e) {
      this.move(e);
    },
    mouseleave() {
      this.leave();
    },
  },
});

// ── Occurrences ───────────────────────────────────────────────────────────────────────────────────

const occurrenceMark = Decoration.mark({ class: 'cm-occurrence' });

function occurrenceDecorations(state: EditorState): DecorationSet {
  const main = state.selection.main;
  if (!main.empty) return Decoration.none;
  const variable = variableAt(state, main.head);
  if (!variable) return Decoration.none;
  return Decoration.set(
    occurrences(state, variable.def).map((o) => occurrenceMark.range(o.from, o.to)),
  );
}

export const occurrenceField = StateField.define<DecorationSet>({
  create: occurrenceDecorations,
  update: (value, tr) => (tr.selection || tr.docChanged ? occurrenceDecorations(tr.state) : value),
  provide: (f) => EditorView.decorations.from(f),
});

// ── Extension ─────────────────────────────────────────────────────────────────────────────────────

export function codeNavigation(): Extension {
  return [
    linkField,
    linkTracker,
    occurrenceField,
    Prec.highest(
      keymap.of([
        { key: 'F12', run: goToDefinition, preventDefault: true },
        {
          mac: 'Ctrl--',
          win: 'Alt-ArrowLeft',
          linux: 'Alt-ArrowLeft',
          run: goBack,
          preventDefault: true,
        },
      ]),
    ),
    // Before basicSetup's Mod+click (add a cursor): only on symbols, which go to the definition.
    Prec.highest(
      EditorView.domEventHandlers({
        mousedown(e, view) {
          if (e.button !== 0 || !modKey(e)) return false;
          const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
          if (pos === null) return false;
          const sym = symbolAt(view.state, pos);
          if (!sym) return false;
          e.preventDefault();
          jump(view, sym.target, pos);
          return true;
        },
      }),
    ),
    EditorView.theme({
      '.cm-gotoLink': { textDecoration: 'underline', cursor: 'pointer' },
      '.cm-occurrence': {
        backgroundColor: 'color-mix(in srgb, var(--code-definition) 18%, transparent)',
        borderRadius: '2px',
      },
    }),
  ];
}
