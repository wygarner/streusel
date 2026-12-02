// Editor hover docs (#178, task brief E1–E7): a VS Code-style card with a Strudel function's reference
// entry when the pointer rests on its name, or on Mod-k Mod-i at the cursor. The name is found in the
// Lezer syntax tree only; the code is never evaluated. Docs come from the bundled reference chunk,
// loaded on the first candidate hover. Nothing here changes the document, selection or history.
import { syntaxTree } from '@codemirror/language';
import { Prec, StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state';
import {
  EditorView,
  ViewPlugin,
  closeHoverTooltips,
  hasHoverTooltips,
  hoverTooltip,
  keymap,
  showTooltip,
  tooltips,
  type Tooltip,
  type TooltipView,
} from '@codemirror/view';
import type { ReferenceFunction } from '@streusel/strudel-docs';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { loadDocs } from '../docs/loadDocs';
import { HoverCard } from './HoverCard';
import { variableAt } from './code-scopes';

/** How long the pointer rests before a card shows (product: about half a second). */
export const HOVER_DOCS_DELAY_MS = 500;
/** The keyboard chord (VS Code's "show hover"). */
export const HOVER_DOCS_KEY = 'Mod-k Mod-i';

/** Syntax nodes that are names used as code: `s(…)`, `.lpf(…)`, `const f = lpf`. */
const NAME_NODES = new Set(['VariableName', 'PropertyName']);

/**
 * The name at `pos` that may be a Strudel function, from the syntax tree. Strings (mini-notation,
 * sound names), comments, numbers, punctuation and definitions are never names here.
 */
export function hoverNameAt(
  state: EditorState,
  pos: number,
  side: -1 | 0 | 1 = 0,
): { from: number; to: number; word: string } | null {
  const tree = syntaxTree(state);
  const sides: (-1 | 1)[] = side === 0 ? [1, -1] : [side];
  for (const s of sides) {
    const node = tree.resolveInner(pos, s);
    if (NAME_NODES.has(node.name))
      return { from: node.from, to: node.to, word: state.sliceDoc(node.from, node.to) };
  }
  return null;
}

export interface HoverDocsHandlers {
  /** Open the function in the Reference tab (showing the panel or sheet as needed). */
  openReference(name: string): void;
  /** Say something to screen readers (a polite live region next to the editor). */
  announce(text: string): void;
}

type Found = { fn: ReferenceFunction; synonym: string | null };

async function lookup(word: string): Promise<Found | null> {
  try {
    const docs = await loadDocs();
    return docs.lookupFunction(word);
  } catch {
    // No name, code or position: only that the chunk failed (task brief E3).
    console.warn('hover docs: load failed');
    return null;
  }
}

const closeExplicit = StateEffect.define<null>();
const openExplicit = StateEffect.define<Tooltip>();

/** Closes every hover docs card in `view`. */
function closeAll(view: EditorView) {
  const effects: StateEffect<unknown>[] = [];
  if (view.state.field(explicitField, false)) effects.push(closeExplicit.of(null));
  if (hasHoverTooltips(view.state)) effects.push(closeHoverTooltips);
  if (effects.length) view.dispatch({ effects });
}

const anyOpen = (view: EditorView) =>
  !!view.state.field(explicitField, false) || hasHoverTooltips(view.state);

/** The card's DOM, with a React root that is unmounted when CodeMirror removes the tooltip. */
function cardView(
  view: EditorView,
  found: Found,
  handlers: { current: HoverDocsHandlers },
  explicit: boolean,
): TooltipView {
  const dom = document.createElement('div');
  dom.className = 'streusel-hover-docs';
  dom.dataset.testid = 'hover-docs';
  dom.tabIndex = -1;
  if (explicit) {
    dom.setAttribute('role', 'dialog');
    dom.setAttribute('aria-label', `${found.fn.name} documentation`);
  } else {
    dom.setAttribute('role', 'tooltip');
  }
  dom.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    closeAll(view);
    view.focus();
  });
  const root = createRoot(dom);
  flushSync(() =>
    root.render(
      createElement(HoverCard, {
        fn: found.fn,
        synonym: found.synonym,
        onOpenReference: (name: string) => {
          closeAll(view);
          handlers.current.openReference(name);
        },
      }),
    ),
  );
  return {
    dom,
    destroy() {
      // Not during CodeMirror's update, which may run inside React's commit.
      queueMicrotask(() => root.unmount());
    },
  };
}

/** The keyboard-opened card. Closes on any document or selection change. */
const explicitField = StateField.define<Tooltip | null>({
  create: () => null,
  update(value, tr) {
    for (const e of tr.effects) {
      if (e.is(openExplicit)) return e.value;
      if (e.is(closeExplicit)) return null;
    }
    return tr.docChanged || tr.selection ? null : value;
  },
  provide: (f) => showTooltip.from(f),
});

function plainSummary(fn: ReferenceFunction): string {
  const text = fn.description
    .replace(/[`*_[\]{}@]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > 200 ? `${text.slice(0, 200)}…` : text;
}

/** Shows the card for the name at the cursor (Mod-k Mod-i). Works with the hover toggle off. */
function showAtCursor(view: EditorView, handlers: { current: HoverDocsHandlers }): boolean {
  const state = view.state;
  const hit = hoverNameAt(state, state.selection.main.head);
  if (!hit) return true;
  void lookup(hit.word).then((found) => {
    // Only if nothing moved while the docs loaded.
    if (!found || view.state.doc !== state.doc || !view.state.selection.eq(state.selection)) return;
    view.dispatch({
      effects: openExplicit.of({
        pos: hit.from,
        end: hit.to,
        above: false,
        create: (v) => cardView(v, found, handlers, true),
      }),
    });
    const summary = plainSummary(found.fn);
    handlers.current.announce(
      `${found.fn.name} documentation${summary ? `: ${summary}` : ''}. Tab to read more, Escape to close.`,
    );
  });
  return true;
}

function cardDom(view: EditorView): HTMLElement | null {
  return view.dom.querySelector<HTMLElement>('.streusel-hover-docs');
}

/**
 * Extensions that are always installed: the keyboard card, the close rules and card styling. The
 * pointer card is separate (`hoverDocsPointer`) so the toggle can remove it (E7).
 */
export function hoverDocsBase(handlers: { current: HoverDocsHandlers }): Extension {
  return [
    explicitField,
    tooltips({ tooltipSpace: (view) => view.scrollDOM.getBoundingClientRect() }),
    Prec.high(
      keymap.of([
        { key: HOVER_DOCS_KEY, run: (view) => showAtCursor(view, handlers), preventDefault: true },
        {
          key: 'Escape',
          run: (view) => {
            if (!anyOpen(view)) return false;
            closeAll(view);
            return true;
          },
        },
        {
          key: 'Tab',
          run: (view) => {
            const card = anyOpen(view) ? cardDom(view) : null;
            if (!card) return false;
            card.focus();
            return true;
          },
        },
      ]),
    ),
    ViewPlugin.fromClass(
      class {
        constructor(readonly view: EditorView) {
          view.scrollDOM.addEventListener('scroll', this.onScroll, { passive: true });
          document.addEventListener('mousedown', this.onMouseDown, true);
          document.addEventListener('keydown', this.onKeyDown);
        }
        // Escape with focus elsewhere (the pointer card never takes focus): the editor's keymap and
        // the card's own handler cover the other cases, which leave nothing open by the time this runs.
        onKeyDown = (e: KeyboardEvent) => {
          if (e.key === 'Escape' && anyOpen(this.view)) closeAll(this.view);
        };
        onScroll = () => {
          if (anyOpen(this.view)) closeAll(this.view);
        };
        onMouseDown = (e: MouseEvent) => {
          if (!anyOpen(this.view)) return;
          const card = cardDom(this.view);
          if (card && e.target instanceof Node && card.contains(e.target)) return;
          closeAll(this.view);
        };
        destroy() {
          this.view.scrollDOM.removeEventListener('scroll', this.onScroll);
          document.removeEventListener('mousedown', this.onMouseDown, true);
          document.removeEventListener('keydown', this.onKeyDown);
        }
      },
    ),
    EditorView.theme({
      '.cm-tooltip:has(> .streusel-hover-docs)': {
        border: '1px solid var(--border)',
        borderRadius: '6px',
        backgroundColor: 'var(--popover, var(--card))',
        color: 'var(--popover-foreground, var(--foreground))',
        boxShadow: '0 4px 16px rgb(0 0 0 / 0.2)',
      },
      '.streusel-hover-docs': {
        maxWidth: 'min(28rem, calc(100vw - 2rem))',
        maxHeight: '18rem',
        overflow: 'auto',
        padding: '0.75rem',
        outline: 'none',
      },
      '.streusel-hover-docs:focus-visible': { boxShadow: 'inset 0 0 0 2px var(--ring)' },
    }),
  ];
}

/** The pointer card: shown after a short rest on a documented name (the toggle's part, E7). */
export function hoverDocsPointer(handlers: { current: HoverDocsHandlers }): Extension {
  return hoverTooltip(
    async (view, pos, side) => {
      const hit = hoverNameAt(view.state, pos, side);
      if (!hit) return null;
      // A name the file defines shadows Strudel's docs: its definition card shows instead (#206).
      if (variableAt(view.state, pos, side)) return null;
      const found = await lookup(hit.word);
      if (!found) return null;
      return {
        pos: hit.from,
        end: hit.to,
        above: false,
        create: (v) => cardView(v, found, handlers, false),
      };
    },
    { hoverTime: HOVER_DOCS_DELAY_MS, hideOnChange: true },
  );
}
