import {
  EditorSelection,
  Prec,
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
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';
import { CLIP_TINT, CLIP_TYPES, isClipLetter } from './clip-types';
import { playlistField, sectionSpans, type PlaylistSection } from './playlist-section';
import { pinnedLine } from './sticky-definition';

/**
 * How the playlist section looks (#221, spec §2, §3, §6). Display only: nothing here changes the
 * document, selection or history.
 *
 * - Its lines don't wrap. In each row, the text before the string (indent and lane name) is pinned in
 *   a box `keyWidth` characters wide, and the string is clipped beside it and moved sideways by
 *   `--pl-x` on the content element, so all rows scroll together and the rest of the editor doesn't.
 * - Each step is at least its bar's column width, so bars line up across rows and with the header
 *   (rows written with single spaces, as the agent and the editor's commands write them).
 * - A sticky header (section names, bar numbers, the top scrollbar) and a bottom scrollbar are block
 *   widgets inside the object. Both scrollbars are native and kept in step.
 */

/** Zebra tints: percent of the text colour mixed over the editor background (spec §6). */
export const ZEBRA = { even: 0, odd: 5 } as const;
/** The playlist's text size (2026-12-04): larger than the rest of the editor's 13px. */
export const PLAYLIST_FONT = '15px';
/** Room after the last bar for the + bars button, in characters. */
export const TRAIL = 10;
/** Bar guides: percent of the text colour. */
export const GUIDE = 18;

/** The layout every decoration and widget agrees on. */
export interface PlaylistLayout {
  section: PlaylistSection;
  /** Characters from line start to the opening quote, in the widest row. */
  keyWidth: number;
  /** Characters from the opening quote to the end of the widest row's text. */
  contentWidth: number;
  /** Each bar's column start, in characters after the opening quote. */
  columns: number[];
}

/** The layout, or null when the object isn't laid out one property per line. */
export function playlistLayout(state: EditorState): PlaylistLayout | null {
  const section = state.field(playlistField, false);
  if (!section) return null;
  const doc = state.doc;
  const open = doc.lineAt(section.object.from).number;
  const close = doc.lineAt(section.object.to).number;
  const lines = new Set<number>();
  for (const row of section.rows) {
    const line = doc.lineAt(row.prop.from);
    if (line.number !== doc.lineAt(row.prop.to).number) return null;
    if (line.number === open || line.number === close || lines.has(line.number)) return null;
    lines.add(line.number);
  }
  let keyWidth = 0;
  let tail = 0;
  for (const row of section.rows) {
    const line = doc.lineAt(row.prop.from);
    keyWidth = Math.max(keyWidth, row.str.from - line.from);
    // After the last step: closing quote, comma, anything else on the line.
    const last = row.steps[row.steps.length - 1];
    tail = Math.max(tail, line.to - (last ? last.to : row.content.from));
  }
  const columns: number[] = [];
  let x = 1; // the opening quote
  section.widths.forEach((w, i) => {
    columns.push(x);
    x += w + (i < section.widths.length - 1 ? 1 : 0);
  });
  return { section, keyWidth, contentWidth: x + tail, columns };
}

export const layoutField = StateField.define<PlaylistLayout | null>({
  create: (state) => playlistLayout(state),
  update(value, tr) {
    const before = tr.startState.field(playlistField, false);
    const after = tr.state.field(playlistField, false);
    return before === after && !tr.docChanged ? value : playlistLayout(tr.state);
  },
});

// ── Header and scrollbars ────────────────────────────────────────────────────────────────────────

/** The scroll offset for one editor, in pixels, shared by both scrollbars and every row. */
class Scroll {
  x = 0;
  bars = new Set<HTMLElement>();
  syncing = false;
  constructor(readonly view: EditorView) {}

  set(x: number, from?: HTMLElement) {
    const max = this.max();
    this.x = Math.max(0, Math.min(x, max));
    this.view.contentDOM.style.setProperty('--pl-x', String(this.x));
    this.syncing = true;
    for (const bar of this.bars)
      if (bar !== from && bar.scrollLeft !== this.x) bar.scrollLeft = this.x;
    this.syncing = false;
  }

  max() {
    for (const bar of this.bars) if (!bar.isConnected) this.bars.delete(bar);
    for (const bar of this.bars) return Math.max(0, bar.scrollWidth - bar.clientWidth);
    return 0;
  }

  attach(bar: HTMLElement) {
    this.bars.add(bar);
    bar.addEventListener('scroll', () => {
      if (!this.syncing) this.set(bar.scrollLeft, bar);
    });
    // Once laid out, show the current position.
    requestAnimationFrame(() => {
      if (bar.isConnected) bar.scrollLeft = this.x;
    });
  }
}

const scrolls = new WeakMap<EditorView, Scroll>();
export function scrollOf(view: EditorView): Scroll {
  let s = scrolls.get(view);
  if (!s) scrolls.set(view, (s = new Scroll(view)));
  return s;
}

function scrollbar(view: EditorView, layout: PlaylistLayout, where: 'top' | 'bottom') {
  const bar = document.createElement('div');
  bar.className = `cm-playlistScrollbar cm-playlistScrollbar-${where}`;
  bar.style.marginLeft = `${layout.keyWidth}ch`;
  bar.setAttribute('aria-hidden', 'true');
  bar.tabIndex = -1;
  const spacer = bar.appendChild(document.createElement('div'));
  spacer.className = 'cm-playlistScrollbar-spacer';
  spacer.style.width = `${layout.contentWidth + TRAIL}ch`;
  scrollOf(view).attach(bar);
  return bar;
}

/** A stable description of what the header shows, so unchanged headers aren't rebuilt. */
function headerKey(layout: PlaylistLayout) {
  return JSON.stringify([
    layout.keyWidth,
    layout.contentWidth,
    layout.columns,
    layout.section.widths,
    sectionSpans(layout.section),
  ]);
}

/** Bar numbers wider than their column don't fit at full size: shrink them, keeping a gap. */
export function numberSize(digits: number, room: number) {
  return digits < room ? 1 : Math.max(0.5, (room - 0.35) / digits);
}

class HeaderWidget extends WidgetType {
  constructor(
    readonly layout: PlaylistLayout,
    readonly key: string,
  ) {
    super();
  }
  eq(other: HeaderWidget) {
    return other.key === this.key;
  }
  toDOM(view: EditorView) {
    const { layout } = this;
    const dom = document.createElement('div');
    dom.className = 'cm-playlistHeader';
    dom.contentEditable = 'false';

    const rows = dom.appendChild(document.createElement('div'));
    rows.className = 'cm-playlistHeader-rows';
    rows.style.marginLeft = `${layout.keyWidth}ch`;
    const track = rows.appendChild(document.createElement('div'));
    track.className = 'cm-playlistHeader-track';
    track.style.width = `${layout.contentWidth + TRAIL}ch`;

    // The section row is also the seek strip (#173): filled and labelled by the transport plugin.
    const sections = track.appendChild(document.createElement('div'));
    sections.className = 'cm-playlistHeader-sections cm-playlistSeek';
    sections.setAttribute('role', 'slider');
    sections.setAttribute('aria-label', 'Position');
    sections.setAttribute('aria-valuemin', '1');
    sections.setAttribute('aria-valuemax', String(layout.columns.length));
    sections.setAttribute('aria-valuenow', '1');
    sections.tabIndex = 0;
    const fill = sections.appendChild(document.createElement('div'));
    fill.className = 'cm-playlistSeek-fill';
    const col = (i: number) => layout.columns[i] ?? layout.contentWidth;
    for (const span of sectionSpans(layout.section)) {
      const el = sections.appendChild(document.createElement('span'));
      el.className = 'cm-playlistHeader-section';
      el.setAttribute('aria-hidden', 'true');
      el.textContent = span.name;
      el.title = span.name;
      el.style.left = `${col(span.from)}ch`;
      el.style.width = `${col(span.to) - col(span.from) - (span.to < layout.columns.length ? 1 : 0)}ch`;
    }

    const numbers = track.appendChild(document.createElement('div'));
    numbers.className = 'cm-playlistHeader-bars';
    numbers.setAttribute('aria-hidden', 'true');
    layout.section.widths.forEach((w, i) => {
      const el = numbers.appendChild(document.createElement('span'));
      el.className = 'cm-playlistHeader-bar';
      el.dataset.bar = String(i);
      if (i > 0) el.classList.add('cm-playlistBarStart');
      const label = String(i + 1);
      // The column plus the space after it, positioned at full size; the number inside may shrink.
      // Starts half a space early, so its left edge (the bar guide) sits between bars as in the rows.
      const room = w + 1;
      el.style.left = `${(layout.columns[i] ?? 0) - 0.5}ch`;
      el.style.width = `${room}ch`;
      const text = el.appendChild(document.createElement('span'));
      text.textContent = label;
      const size = numberSize(label.length, room);
      if (size < 1) text.style.fontSize = `${size}em`;
    });

    // Above the lane names, beside the seek strip: Loop section and the position (#173).
    const corner = dom.appendChild(document.createElement('div'));
    corner.className = 'cm-playlistCorner';
    corner.style.maxWidth = `calc(${layout.keyWidth}ch - 8px)`;
    const loop = corner.appendChild(document.createElement('button'));
    loop.type = 'button';
    loop.className = 'cm-playlistLoop';
    loop.textContent = '⟳';
    loop.title = 'Loop section';
    loop.setAttribute('aria-label', 'Loop section');
    loop.setAttribute('aria-pressed', 'false');
    loop.hidden = true;
    const position = corner.appendChild(document.createElement('span'));
    position.className = 'cm-playlistPosition';
    position.setAttribute('aria-hidden', 'true');
    const live = dom.appendChild(document.createElement('span'));
    live.className = 'cm-playlistAnnounce';
    live.setAttribute('aria-live', 'polite');

    // After the last bar: make the song longer (handled by the playlist bars extension).
    // Placed by a wrapper in the header's font: `ch` on the smaller button itself would be narrower.
    const slot = numbers.appendChild(document.createElement('span'));
    slot.className = 'cm-playlistAddBars-slot';
    slot.style.left = `${layout.contentWidth + 1}ch`;
    const more = slot.appendChild(document.createElement('button'));
    more.type = 'button';
    more.className = 'cm-playlistAddBars';
    more.dataset.action = 'add-bars';
    more.textContent = '+4 bars';
    more.title = 'Add 4 bars to the end';

    // Add lane (spec §5): handled by the playlist bars extension.
    const add = dom.appendChild(document.createElement('button'));
    add.type = 'button';
    add.className = 'cm-playlistAddLane';
    add.dataset.action = 'add-lane';
    add.textContent = '+ Lane';
    add.title = 'Add lane';

    dom.appendChild(scrollbar(view, layout, 'top'));
    return dom;
  }
  ignoreEvent() {
    return true;
  }
}

class BottomWidget extends WidgetType {
  constructor(
    readonly layout: PlaylistLayout,
    readonly key: string,
  ) {
    super();
  }
  eq(other: BottomWidget) {
    return other.key === this.key;
  }
  toDOM(view: EditorView) {
    const dom = document.createElement('div');
    dom.className = 'cm-playlistFooter';
    dom.contentEditable = 'false';
    dom.appendChild(scrollbar(view, this.layout, 'bottom'));
    return dom;
  }
  ignoreEvent() {
    return true;
  }
}

// ── Decorations ──────────────────────────────────────────────────────────────────────────────────

const lineDeco = Decoration.line({ class: 'cm-playlistLine' });
const sectionLine = Decoration.line({ class: 'cm-playlistLine cm-playlistSectionRow' });
const laneLine = [
  Decoration.line({ class: 'cm-playlistLine cm-playlistLane-even' }),
  Decoration.line({ class: 'cm-playlistLine cm-playlistLane-odd' }),
];

function buildDecorations(state: EditorState, layout: PlaylistLayout | null) {
  if (!layout) return { main: Decoration.none, clip: Decoration.none };
  const { section } = layout;
  const doc = state.doc;
  const main: Range<Decoration>[] = [];
  const clip: Range<Decoration>[] = [];
  const open = doc.lineAt(section.object.from);
  const close = doc.lineAt(section.object.to);
  const key = headerKey(layout);
  const rowLines = new Map(section.rows.map((r) => [doc.lineAt(r.prop.from).number, r]));
  let lane = 0;
  for (let n = open.number; n <= close.number; n++) {
    const line = doc.line(n);
    const row = rowLines.get(n);
    if (!row) {
      main.push(lineDeco.range(line.from));
      continue;
    }
    main.push((row.key === 'section' ? sectionLine : laneLine[lane++ % 2]!).range(line.from));
    if (row.str.from > line.from)
      main.push(
        Decoration.mark({
          class: 'cm-playlistKey',
          attributes: { style: `width: ${layout.keyWidth}ch` },
        }).range(line.from, row.str.from),
      );
    clip.push(
      Decoration.mark({
        class: 'cm-playlistClip',
        attributes: { style: `width: calc(100% - ${layout.keyWidth}ch)` },
      }).range(row.str.from, line.to),
    );
    main.push(Decoration.mark({ class: 'cm-playlistSteps' }).range(row.str.from, line.to));
    // Runs of a standard clip letter: a band in its colour, named where the run has room.
    if (row.key !== 'section')
      for (let i = 0; i < row.steps.length;) {
        const key = row.steps[i]!.text;
        let j = i;
        while (j + 1 < row.steps.length && row.steps[j + 1]!.text === key) j++;
        if (isClipLetter(key)) {
          const from = row.steps[i]!.from;
          const to = row.steps[j]!.to;
          const name = CLIP_TYPES[key].name;
          main.push(
            Decoration.mark({
              class: `cm-clipRun cm-clip-${key}`,
              attributes: to - from >= name.length + 1 ? { 'data-name': name } : {},
            }).range(from, to),
          );
        }
        i = j + 1;
      }
    row.steps.forEach((step, i) => {
      const w = section.widths[i] ?? 1;
      const padded = w > step.text.length;
      // A guide where each bar starts, after the first (it would cross the opening quote).
      if (!padded && i === 0) return;
      main.push(
        Decoration.mark({
          class: i > 0 ? 'cm-playlistStep cm-playlistBarStart' : 'cm-playlistStep',
          ...(padded ? { attributes: { style: `min-width: ${w}ch` } } : {}),
        }).range(step.from, step.to),
      );
    });
  }
  main.push(
    Decoration.widget({ widget: new HeaderWidget(layout, key), block: true, side: 1 }).range(
      open.to,
    ),
  );
  main.push(
    Decoration.widget({ widget: new BottomWidget(layout, key), block: true, side: -1 }).range(
      close.from,
    ),
  );
  return {
    main: Decoration.set(main, true),
    clip: Decoration.set(clip, true),
  };
}

const decoField = StateField.define<{ main: DecorationSet; clip: DecorationSet }>({
  create: (state) => buildDecorations(state, state.field(layoutField)),
  update(value, tr) {
    const before = tr.startState.field(layoutField);
    const after = tr.state.field(layoutField);
    return before === after ? value : buildDecorations(tr.state, after);
  },
});

/** A border round the row holding the cursor. */
const cursorRowDeco = Decoration.line({ class: 'cm-playlistCursorRow' });
const cursorRowField = StateField.define<DecorationSet>({
  create: (state) => cursorRow(state),
  update(value, tr) {
    if (
      !tr.selection &&
      !tr.docChanged &&
      tr.startState.field(layoutField) === tr.state.field(layoutField)
    )
      return value;
    return cursorRow(tr.state);
  },
  provide: (f) => EditorView.decorations.from(f),
});

function cursorRow(state: EditorState): DecorationSet {
  const layout = state.field(layoutField);
  if (!layout) return Decoration.none;
  const line = state.doc.lineAt(state.selection.main.head);
  const row = layout.section.rows.find((r) => r.prop.from >= line.from && r.prop.from <= line.to);
  return row ? Decoration.set([cursorRowDeco.range(line.from)]) : Decoration.none;
}

// ── Behaviour: wheel, cursor reveal, sticky header ───────────────────────────────────────────────

class PlaylistScrollPlugin {
  onWheel = (e: WheelEvent) => {
    if (!this.view.state.field(layoutField)) return;
    const target = e.target as HTMLElement | null;
    if (!target?.closest('.cm-playlistLine, .cm-playlistHeader, .cm-playlistFooter')) return;
    const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
    if (!dx || Math.abs(dx) < Math.abs(e.shiftKey ? 0 : e.deltaY)) return;
    e.preventDefault();
    const scroll = scrollOf(this.view);
    scroll.set(scroll.x + dx);
  };
  onScroll = () => this.placeHeader();
  pinHeight: number | null = null;

  constructor(readonly view: EditorView) {
    view.contentDOM.addEventListener('wheel', this.onWheel, { passive: false });
    view.scrollDOM.addEventListener('scroll', this.onScroll, { passive: true });
    view.contentDOM.style.setProperty('--pl-x', '0');
    this.placeHeader();
  }

  update(u: ViewUpdate) {
    const layout = u.state.field(layoutField);
    if (!layout) {
      if (u.startState.field(layoutField)) scrollOf(this.view).set(0);
      return;
    }
    if (u.docChanged || u.geometryChanged || u.viewportChanged) this.placeHeader();
    if (u.selectionSet || u.docChanged) this.reveal();
  }

  /** Scroll sideways so the cursor, when it is in a row, is inside the visible part of the row. */
  reveal() {
    const view = this.view;
    const head = view.state.selection.main.head;
    const layout = view.state.field(layoutField);
    if (!layout) return;
    const line = view.state.doc.lineAt(head);
    const row = layout.section.rows.find((r) => r.prop.from >= line.from && r.prop.from <= line.to);
    if (!row) return;
    // In the lane name: show the row from its start.
    if (head <= row.str.from) {
      scrollOf(view).set(0);
      return;
    }
    view.requestMeasure({
      key: 'playlist-reveal',
      read: () => {
        const coords = view.coordsAtPos(head);
        const { node } = view.domAtPos(head);
        const el = (node instanceof HTMLElement ? node : node.parentElement)?.closest(
          '.cm-playlistClip',
        );
        if (!coords || !el) return null;
        const box = el.getBoundingClientRect();
        const margin = 24;
        if (coords.left < box.left) return coords.left - box.left - margin;
        if (coords.right > box.right) return coords.right - box.right + margin;
        return null;
      },
      write: (delta) => {
        if (delta === null) return;
        const scroll = scrollOf(view);
        scroll.set(scroll.x + delta);
      },
    });
  }

  /** Keeps the header under the pinned definition line, and lets it go with the end of the object. */
  placeHeader() {
    const view = this.view;
    view.requestMeasure({
      key: 'playlist-header',
      read: () => {
        const layout = view.state.field(layoutField);
        const header = view.contentDOM.querySelector<HTMLElement>('.cm-playlistHeader');
        if (!layout || !header) return null;
        // Whether the definition line is pinned, decided as the pinned line decides it (its own DOM
        // may not be updated yet in this frame). Its height once shown, else a line plus its border.
        const scroller = view.scrollDOM.getBoundingClientRect();
        const top = view.lineBlockAtHeight(scroller.top - view.documentTop);
        const pinned = view.scrollDOM.scrollTop > 0 && pinnedLine(view.state, top.from);
        const shown = view.dom.querySelector<HTMLElement>('.cm-stickyDefinition');
        if (shown && !shown.hidden) this.pinHeight = shown.offsetHeight;
        const pin = pinned ? (this.pinHeight ?? Math.ceil(view.defaultLineHeight) + 1) : 0;
        const closeLine = view.lineBlockAt(layout.section.object.to);
        const closeTop = closeLine.top + view.documentTop - scroller.top;
        return { top: Math.min(pin, closeTop - header.offsetHeight), header };
      },
      write: (m) => {
        if (m) m.header.style.top = `${m.top}px`;
      },
    });
  }

  destroy() {
    this.view.contentDOM.removeEventListener('wheel', this.onWheel);
    this.view.scrollDOM.removeEventListener('scroll', this.onScroll);
  }
}

/**
 * End (and Cmd+→ on Mac) in a row goes to the end of the line. CodeMirror finds the end of a wrapped
 * line by screen position, which in a clipped row is the edge of the visible part.
 */
function rowEnd(extend: boolean) {
  return (view: EditorView) => {
    const layout = view.state.field(layoutField);
    if (!layout) return false;
    const { doc } = view.state;
    const rows = new Set(layout.section.rows.map((r) => doc.lineAt(r.prop.from).number));
    if (!view.state.selection.ranges.some((r) => rows.has(doc.lineAt(r.head).number))) return false;
    view.dispatch({
      selection: EditorSelection.create(
        view.state.selection.ranges.map((r) => {
          const end = doc.lineAt(r.head).to;
          return extend ? EditorSelection.range(r.anchor, end) : EditorSelection.cursor(end);
        }),
        view.state.selection.mainIndex,
      ),
      scrollIntoView: true,
      userEvent: 'select',
    });
    return true;
  };
}

export function playlistScroll(): Extension {
  return [
    playlistField,
    layoutField,
    decoField,
    cursorRowField,
    Prec.low(EditorView.decorations.from(decoField, (v) => v.main)),
    // Higher precedence is drawn inside: the clip wraps the steps, which wrap syntax colours.
    Prec.lowest(EditorView.decorations.from(decoField, (v) => v.clip)),
    ViewPlugin.fromClass(PlaylistScrollPlugin),
    Prec.high(
      keymap.of([
        { key: 'End', run: rowEnd(false), shift: rowEnd(true) },
        { mac: 'Mod-ArrowRight', run: rowEnd(false), shift: rowEnd(true) },
      ]),
    ),
    EditorView.theme({
      '.cm-playlistLine': { whiteSpace: 'pre', fontSize: PLAYLIST_FONT },
      '.cm-clipRun': { display: 'inline-block', position: 'relative', verticalAlign: 'top' },
      ...Object.fromEntries(
        Object.entries(CLIP_TYPES).map(([k, t]) => [
          `.cm-clip-${k}`,
          { backgroundColor: `color-mix(in srgb, ${t.hue} ${CLIP_TINT}%, transparent)` },
        ]),
      ),
      ...Object.fromEntries(
        Object.entries(CLIP_TYPES).map(([k, t]) => [
          `.cm-clip-${k}[data-name]::after`,
          {
            background: `linear-gradient(color-mix(in srgb, ${t.hue} ${CLIP_TINT}%, transparent), color-mix(in srgb, ${t.hue} ${CLIP_TINT}%, transparent)), var(--card)`,
            borderLeftColor: t.hue,
          },
        ]),
      ),
      // The run's name over its letters; the row being edited shows its letters.
      '.cm-clipRun[data-name]::after': {
        content: 'attr(data-name)',
        position: 'absolute',
        inset: '0',
        paddingLeft: '0.3ch',
        overflow: 'hidden',
        whiteSpace: 'nowrap',
        textOverflow: 'ellipsis',
        fontFamily: 'system-ui, sans-serif',
        fontSize: '0.85em',
        lineHeight: 'inherit',
        color: 'var(--foreground)',
        borderLeftWidth: '2px',
        borderLeftStyle: 'solid',
        boxSizing: 'border-box',
        pointerEvents: 'none',
      },
      '.cm-playlistCursorRow .cm-clipRun[data-name]::after': { display: 'none' },
      '.cm-playlistKey': {
        display: 'inline-block',
        verticalAlign: 'top',
        whiteSpace: 'pre',
      },
      // `contain: inline-size` keeps the wide rows, header and scrollbars from raising the editor's
      // minimum width, so the rest of the file keeps wrapping at the editor's width.
      '.cm-playlistClip': {
        contain: 'inline-size',
        display: 'inline-block',
        verticalAlign: 'top',
        overflow: 'hidden',
        whiteSpace: 'pre',
      },
      '.cm-playlistSteps': {
        display: 'inline-block',
        verticalAlign: 'top',
        whiteSpace: 'pre',
        transform: 'translateX(calc(-1px * var(--pl-x, 0)))',
      },
      '.cm-playlistStep': { display: 'inline-block' },
      // Bar guides (#221 §6): a faint line half a space before each bar, through the rows and header.
      '.cm-playlistStep.cm-playlistBarStart': { position: 'relative' },
      '.cm-playlistStep.cm-playlistBarStart::before': {
        content: '""',
        position: 'absolute',
        left: '-0.5ch',
        top: '0',
        bottom: '0',
        width: '1px',
        backgroundColor: `color-mix(in srgb, var(--foreground) ${GUIDE}%, transparent)`,
        pointerEvents: 'none',
      },
      '.cm-playlistHeader-bar.cm-playlistBarStart': {
        boxShadow: `inset 1px 0 0 color-mix(in srgb, var(--foreground) ${GUIDE}%, transparent)`,
      },
      // The row holding the cursor.
      '.cm-playlistCursorRow': {
        outline: '1px solid var(--ring)',
        outlineOffset: '-1px',
      },
      '.cm-playlistLane-even': {
        backgroundColor: `color-mix(in srgb, var(--foreground) ${ZEBRA.even}%, transparent)`,
      },
      '.cm-playlistLane-odd': {
        backgroundColor: `color-mix(in srgb, var(--foreground) ${ZEBRA.odd}%, transparent)`,
      },
      '.cm-playlistSectionRow': { fontStyle: 'italic', opacity: '0.8' },
      '.cm-playlistHeader': {
        fontSize: PLAYLIST_FONT,
        position: 'sticky',
        top: '0',
        zIndex: '4',
        padding: '2px 2px 0 6px',
        backgroundColor: 'var(--card)',
        borderBottom: '1px solid var(--border)',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        color: 'var(--muted-foreground)',
        userSelect: 'none',
      },
      '.cm-playlistHeader-rows': { overflow: 'hidden', contain: 'inline-size' },
      '.cm-playlistHeader-track': {
        position: 'relative',
        transform: 'translateX(calc(-1px * var(--pl-x, 0)))',
      },
      '.cm-playlistHeader-sections, .cm-playlistHeader-bars': {
        position: 'relative',
        height: '1.4em',
        whiteSpace: 'pre',
      },
      '.cm-playlistHeader-section': {
        position: 'absolute',
        top: '0',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        paddingLeft: '2px',
        borderLeft: '2px solid var(--primary)',
        color: 'var(--foreground)',
        fontWeight: '600',
        boxSizing: 'border-box',
      },
      '.cm-playlistHeader-bar': {
        position: 'absolute',
        boxSizing: 'border-box',
        paddingLeft: '0.5ch',
        top: '0',
        lineHeight: '1.4rem',
        cursor: 'pointer',
        overflow: 'hidden',
      },
      '.cm-playlistAddLane': {
        position: 'absolute',
        left: '6px',
        bottom: '14px',
        padding: '0 4px',
        border: '1px solid var(--border)',
        borderRadius: '4px',
        backgroundColor: 'var(--card)',
        color: 'var(--foreground)',
        font: 'inherit',
        fontSize: '11px',
        lineHeight: '1.4',
        cursor: 'pointer',
      },
      '.cm-playlistAddLane:hover, .cm-playlistAddBars:hover': { backgroundColor: 'var(--muted)' },
      '.cm-playlistAddBars-slot': { position: 'absolute', top: '1px' },
      '.cm-playlistAddBars': {
        padding: '0 4px',
        border: '1px solid var(--border)',
        borderRadius: '4px',
        backgroundColor: 'var(--card)',
        color: 'var(--foreground)',
        font: 'inherit',
        fontSize: '11px',
        lineHeight: '1.4',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      },
      '.cm-playlistAddBars:focus-visible': { outline: '2px solid var(--ring)' },
      '.cm-playlistAddLane:focus-visible': { outline: '2px solid var(--ring)' },
      '.cm-playlistFooter': { padding: '0 2px 0 6px', fontSize: PLAYLIST_FONT },
      '.cm-playlistScrollbar': {
        contain: 'inline-size',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        overflowX: 'auto',
        overflowY: 'hidden',
        height: '12px',
      },
      '.cm-playlistScrollbar-spacer': { height: '1px' },
    }),
  ];
}
