import {
  Prec,
  StateEffect,
  StateField,
  type EditorState,
  type Extension,
  type Range,
} from '@codemirror/state';
import {
  Decoration,
  EditorView,
  keymap,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';
import { addLane, copyBars, insertBars, type CopiedBars } from './playlist-edit';
import { playlistField, type PlaylistSection } from './playlist-section';
import { layoutField } from './playlist-scroll';
import { appendBars } from './playlist-steps';

/** The header's + bars: four rest bars at the end of every row, one undo step. */
export function addBarsAtEnd(view: EditorView, n = 4): boolean {
  const section = view.state.field(playlistField, false);
  if (!section?.editable || view.state.readOnly) return false;
  const spec = appendBars(view.state, section, n);
  if (spec) view.dispatch(spec);
  return !!spec;
}

/**
 * Selecting bars across every row, copying them and paste-inserting them, the right-click menu and
 * Add lane (#221, spec §4–§5). The selection and the copied bars live in memory only: never in the
 * document, history, browser storage, the system clipboard or logs.
 */

export interface BarRange {
  /** First and last selected bar, 0-based, inclusive. */
  from: number;
  to: number;
  /** Where a Shift-extension grows from. */
  anchor: number;
}

export const setBars = StateEffect.define<BarRange | null>();

export const barsField = StateField.define<BarRange | null>({
  create: () => null,
  update(value, tr) {
    for (const e of tr.effects) if (e.is(setBars)) return e.value;
    if (!value) return value;
    if (!tr.state.field(playlistField, false)) return null;
    // Any edit or caret move that isn't a bar command ends bar mode, so typing, the arrow keys and
    // copy/paste go back to the text (#225 review). Bar commands set the selection with `setBars`.
    if (tr.docChanged || tr.selection) return null;
    return value;
  },
});

const range = (anchor: number, head: number): BarRange => ({
  from: Math.min(anchor, head),
  to: Math.max(anchor, head),
  anchor,
});

/** The copied bars, for this page only (spec §4: pasting within the open track and session). */
let copied: CopiedBars | null = null;
export const hasCopiedBars = () => copied !== null;
/** For tests. */
export const clearCopiedBars = () => {
  copied = null;
};

/** What the right-click menu (rendered by the app) needs. */
export interface PlaylistMenuRequest {
  /** Where to open it, in client coordinates. */
  x: number;
  y: number;
  /** The bar right-clicked (or under the caret). */
  bar: number;
  /** The lane right-clicked, for Add lane's position; null on the header or the section row. */
  lane: string | null;
  can: { copy: boolean; paste: boolean; addLane: boolean };
}

export interface PlaylistBarsHandlers {
  /** Opens the right-click menu. */
  openMenu(view: EditorView, request: PlaylistMenuRequest): void;
  /** Asks for a new lane's name, to add after `afterLane` (or at the end). */
  addLane(view: EditorView, afterLane: string | null): void;
}

// ── Commands ─────────────────────────────────────────────────────────────────────────────────────

export function copySelectedBars(view: EditorView): boolean {
  const section = view.state.field(playlistField, false);
  const bars = view.state.field(barsField, false);
  if (!section || !bars || !section.editable) return false;
  copied = copyBars(section, bars.from, bars.to);
  return true;
}

/** Inserts the copied bars before bar `at` (`bars` appends), and selects the pasted bars. */
export function pasteBarsAt(view: EditorView, at: number): boolean {
  const section = view.state.field(playlistField, false);
  if (!section || !copied || !section.editable) return false;
  const clip = copied;
  const spec = insertBars(section, Math.min(at, section.bars), clip);
  view.dispatch(spec);
  const start = Math.min(at, section.bars);
  view.dispatch({ effects: setBars.of(range(start, start + clip.bars - 1)) });
  return true;
}

export function addLaneAfter(view: EditorView, name: string, afterLane: string | null): boolean {
  const section = view.state.field(playlistField, false);
  if (!section) return false;
  view.dispatch(addLane(view.state, section, name, afterLane ?? undefined));
  view.focus();
  return true;
}

const can = (section: PlaylistSection) => ({
  copy: section.editable,
  paste: section.editable && copied !== null,
  addLane: true,
});

// ── Decorations ──────────────────────────────────────────────────────────────────────────────────

const selectedMark = Decoration.mark({ class: 'cm-playlistBarSelected' });
/** Selected bars: percent of the primary colour mixed over the row. */
export const BAR_SELECTED = 8;

function selectionDecorations(state: EditorState): DecorationSet {
  const section = state.field(playlistField, false);
  const bars = state.field(barsField, false);
  if (!section || !bars) return Decoration.none;
  const out: Range<Decoration>[] = [];
  for (const row of section.rows)
    for (let i = bars.from; i <= bars.to; i++) {
      const step = row.steps[i];
      if (step) out.push(selectedMark.range(step.from, step.to));
    }
  return Decoration.set(out, true);
}

// ── Pointer and keyboard ─────────────────────────────────────────────────────────────────────────

/** The row and bar at a document position inside a playlist row's string, if any. */
function barAtPos(
  section: PlaylistSection,
  pos: number,
): { bar: number; lane: string | null } | null {
  const row = section.rows.find((r) => r.str.from <= pos && pos <= r.str.to);
  if (!row) return null;
  const lane = row.key === 'section' ? null : row.key;
  let bar = row.steps.findIndex((s) => pos <= s.to);
  if (bar < 0) bar = row.steps.length;
  return { bar: Math.min(bar, Math.max(0, section.bars - 1)), lane };
}

class PlaylistBarsPlugin {
  dragging = false;

  onMouseDown = (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    const view = this.view;
    if (e.button !== 0) return;
    if (target?.closest('[data-action="add-lane"]')) {
      e.preventDefault();
      e.stopPropagation();
      this.handlers.addLane(view, null);
      return;
    }
    if (target?.closest('[data-action="add-bars"]')) {
      e.preventDefault();
      e.stopPropagation();
      addBarsAtEnd(view);
      return;
    }
    const cell = target?.closest<HTMLElement>('.cm-playlistHeader-bar');
    if (!cell) {
      if (view.state.field(barsField) && target?.closest('.cm-content')) {
        if (!target.closest('.cm-playlistHeader, .cm-playlistFooter'))
          view.dispatch({ effects: setBars.of(null) });
      }
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (!view.hasFocus) view.focus();
    const bar = Number(cell.dataset.bar);
    const current = view.state.field(barsField);
    const anchor = e.shiftKey && current ? current.anchor : bar;
    view.dispatch({ effects: setBars.of(range(anchor, bar)) });
    this.dragging = true;
    const move = (m: MouseEvent) => {
      const over = document
        .elementFromPoint(m.clientX, m.clientY)
        ?.closest<HTMLElement>('.cm-playlistHeader-bar');
      if (!over || !this.dragging) return;
      const head = Number(over.dataset.bar);
      const now = view.state.field(barsField);
      if (now && (now.from !== Math.min(anchor, head) || now.to !== Math.max(anchor, head)))
        view.dispatch({ effects: setBars.of(range(anchor, head)) });
    };
    const up = () => {
      this.dragging = false;
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };

  onContextMenu = (e: MouseEvent) => {
    const view = this.view;
    const section = view.state.field(playlistField, false);
    const target = e.target as HTMLElement | null;
    if (!section || !target) return;
    let at: { bar: number; lane: string | null } | null = null;
    const cell = target.closest<HTMLElement>('.cm-playlistHeader-bar');
    if (cell) at = { bar: Number(cell.dataset.bar), lane: null };
    else if (target.closest('.cm-playlistSteps')) {
      const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
      if (pos !== null) at = barAtPos(section, pos);
    }
    if (!at) return; // Anywhere else: the browser's menu.
    e.preventDefault();
    this.open(section, at, e.clientX, e.clientY);
  };

  constructor(
    readonly view: EditorView,
    readonly handlers: PlaylistBarsHandlers,
  ) {
    view.contentDOM.addEventListener('mousedown', this.onMouseDown, true);
    view.contentDOM.addEventListener('contextmenu', this.onContextMenu);
    view.contentDOM.addEventListener('click', this.onClick);
  }

  /** The Add lane button pressed from the keyboard (pointer presses are handled on mousedown). */
  onClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    if (e.detail === 0 && target?.closest('[data-action="add-lane"]')) {
      e.preventDefault();
      this.handlers.addLane(this.view, null);
    }
    if (e.detail === 0 && target?.closest('[data-action="add-bars"]')) {
      e.preventDefault();
      addBarsAtEnd(this.view);
    }
  };

  open(section: PlaylistSection, at: { bar: number; lane: string | null }, x: number, y: number) {
    const view = this.view;
    const bars = view.state.field(barsField);
    if (!bars || at.bar < bars.from || at.bar > bars.to)
      view.dispatch({ effects: setBars.of(range(at.bar, at.bar)) });
    this.handlers.openMenu(view, { x, y, bar: at.bar, lane: at.lane, can: can(section) });
  }

  /** Shift+F10 or the menu key: opens the menu at the caret's bar, or the selected bars. */
  openFromKeyboard(): boolean {
    const view = this.view;
    const section = view.state.field(playlistField, false);
    if (!section) return false;
    const bars = view.state.field(barsField);
    const head = view.state.selection.main.head;
    const at = bars ? { bar: bars.from, lane: null } : barAtPos(section, head);
    if (!at) return false;
    const coords = bars
      ? view.contentDOM
          .querySelector(`.cm-playlistHeader-bar[data-bar="${bars.from}"]`)
          ?.getBoundingClientRect()
      : view.coordsAtPos(head);
    const x = coords ? coords.left : 0;
    const y = coords ? coords.bottom : 0;
    this.open(section, at, x, y);
    return true;
  }

  update(u: ViewUpdate) {
    // Only when the selection or the header itself changes: not on every keystroke.
    if (
      u.startState.field(barsField) !== u.state.field(barsField) ||
      (u.state.field(barsField) &&
        u.startState.field(layoutField, false) !== u.state.field(layoutField, false))
    )
      this.shadeHeader();
  }

  /** The header is a widget: its selected cells are marked on its DOM. */
  shadeHeader() {
    const bars = this.view.state.field(barsField);
    this.view.requestMeasure({
      key: 'playlist-bars-header',
      read: () => null,
      write: () => {
        for (const cell of this.view.contentDOM.querySelectorAll<HTMLElement>(
          '.cm-playlistHeader-bar',
        )) {
          const n = Number(cell.dataset.bar);
          const on = !!bars && n >= bars.from && n <= bars.to;
          cell.classList.toggle('cm-playlistBarSelected', on);
          if (on) cell.setAttribute('aria-selected', 'true');
          else cell.removeAttribute('aria-selected');
        }
      },
    });
  }

  destroy() {
    this.view.contentDOM.removeEventListener('mousedown', this.onMouseDown, true);
    this.view.contentDOM.removeEventListener('contextmenu', this.onContextMenu);
    this.view.contentDOM.removeEventListener('click', this.onClick);
  }
}

export function playlistBars(handlers: PlaylistBarsHandlers): Extension {
  const plugin = ViewPlugin.define((view) => new PlaylistBarsPlugin(view, handlers));
  const whenSelected =
    (run: (view: EditorView, bars: BarRange, section: PlaylistSection) => boolean) =>
    (view: EditorView) => {
      const bars = view.state.field(barsField, false);
      const section = view.state.field(playlistField, false);
      return bars && section ? run(view, bars, section) : false;
    };
  const move = (by: number, extend: boolean) =>
    whenSelected((view, bars, section) => {
      const head = bars.anchor === bars.from ? bars.to : bars.from;
      const next = Math.max(0, Math.min(section.bars - 1, (extend ? head : bars.from) + by));
      view.dispatch({ effects: setBars.of(extend ? range(bars.anchor, next) : range(next, next)) });
      return true;
    });
  const openMenu = (view: EditorView) => view.plugin(plugin)?.openFromKeyboard() ?? false;
  return [
    barsField,
    plugin,
    EditorView.decorations.compute([barsField, playlistField], selectionDecorations),
    Prec.highest(
      keymap.of([
        { key: 'Mod-c', run: whenSelected((view) => (copySelectedBars(view), true)) },
        {
          key: 'Mod-v',
          run: whenSelected((view, bars) => (pasteBarsAt(view, bars.from), true)),
        },
        {
          key: 'Escape',
          run: whenSelected((view) => (view.dispatch({ effects: setBars.of(null) }), true)),
        },
        { key: 'ArrowLeft', run: move(-1, false), shift: move(-1, true) },
        { key: 'ArrowRight', run: move(1, false), shift: move(1, true) },
        { key: 'Shift-F10', run: openMenu },
        { key: 'ContextMenu', run: openMenu },
      ]),
    ),
    EditorView.theme({
      '.cm-playlistBarSelected': {
        // A light tint keeps comments ≥ 4.5:1; the underline makes the selection easy to see.
        backgroundColor: `color-mix(in srgb, var(--primary) ${BAR_SELECTED}%, transparent)`,
        boxShadow: 'inset 0 -2px 0 var(--primary)',
      },
      '.cm-playlistHeader-bar.cm-playlistBarSelected': {
        color: 'var(--foreground)',
        fontWeight: '600',
      },
    }),
  ];
}
