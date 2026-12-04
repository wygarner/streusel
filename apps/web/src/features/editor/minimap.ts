import { syntaxTree } from '@codemirror/language';
import type { EditorState, Extension } from '@codemirror/state';
import { EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import { highlightTree } from '@lezer/highlight';
import { streuselHighlightStyle } from './highlight-style';
import { topLevelDefinitions, type Definition } from './code-scopes';
import { findMarkHeadings, MARK_NAME_MAX, type MarkHeading } from './mark-headings';

/**
 * The minimap (#197): a proportional overview of the whole file on the right of the editor. Every
 * document line is one row, so the whole file always fits and `// MARK:` labels sit at fixed places.
 * It reads the editor's text and syntax tree only. Clicking or dragging scrolls; nothing else changes.
 * Hidden from screen readers and not focusable: the editor's own navigation covers keyboard users.
 */

export const MINIMAP_WIDTH = 88;
/** Short files don't stretch: at most this many pixels per line. */
const MAX_ROW = 3;
/** Character columns that fill the minimap's width. */
const COLUMNS = 120;
export const LABEL_HEIGHT = 15;
/** Definition labels (#206): smaller, and never moved from their line. */
export const DEF_LABEL_HEIGHT = 12;

/**
 * Which definition labels to show (#206): each sits exactly at its `y`, in order, and is skipped if
 * its box would overlap a fixed (MARK) label or a definition label already kept. Returns kept indices.
 */
export function placeDefinitionLabels(
  fixed: readonly { top: number; height: number }[],
  ys: readonly number[],
  labelHeight: number,
): number[] {
  const placed = [...fixed];
  const kept: number[] = [];
  ys.forEach((y, i) => {
    const overlaps = placed.some((b) => y < b.top + b.height && b.top < y + labelHeight);
    if (overlaps) return;
    placed.push({ top: y, height: labelHeight });
    kept.push(i);
  });
  return kept;
}

export const rowHeight = (lines: number, height: number) =>
  Math.min(MAX_ROW, height / Math.max(1, lines));

/** The top of 1-based `line`'s row. */
export const lineToY = (line: number, lines: number, height: number) =>
  (line - 1) * rowHeight(lines, height);

/** The 1-based line whose row is at `y`, clamped to the document. */
export const yToLine = (y: number, lines: number, height: number) =>
  Math.min(lines, Math.max(1, Math.floor(y / rowHeight(lines, height)) + 1));

/**
 * Label tops for sorted heading positions `ys`: pushed down so none overlap, then up from the bottom
 * so all stay inside `height`. When there are more labels than fit, the top ones overlap at 0.
 */
export function layoutLabels(ys: readonly number[], labelHeight: number, height: number): number[] {
  const tops: number[] = [];
  let next = 0;
  for (const y of ys) {
    const top = Math.max(y, next);
    tops.push(top);
    next = top + labelHeight;
  }
  let limit = height - labelHeight;
  for (let i = tops.length - 1; i >= 0; i--) {
    const top = Math.max(0, Math.min(tops[i] ?? 0, limit));
    tops[i] = top;
    limit = top - labelHeight;
  }
  return tops;
}

/** Class names from the highlight style for each highlighted range of the document. */
function highlightedRanges(state: EditorState) {
  const ranges: { from: number; to: number; cls: string }[] = [];
  highlightTree(syntaxTree(state), streuselHighlightStyle, (from, to, cls) =>
    ranges.push({ from, to, cls }),
  );
  return ranges;
}

class Minimap {
  dom: HTMLElement;
  canvas: HTMLCanvasElement;
  box: HTMLElement;
  labels: HTMLElement;
  headings: MarkHeading[] = [];
  defs: (Definition & { line: number })[] = [];
  tooltip: HTMLElement;
  colours = new Map<string, string>();
  warned = false;
  /** Measure callbacks queued before `destroy` (e.g. when the editor swaps its state) must not run. */
  destroyed = false;
  frame = 0;
  drag: { offset: number; byBox: boolean; pointer: number } | null = null;
  dark = globalThis.matchMedia?.('(prefers-color-scheme: dark)');
  onTheme = () => {
    this.colours.clear();
    this.redraw();
  };
  onScroll = () => this.measureBox();

  constructor(private view: EditorView) {
    this.dom = document.createElement('div');
    this.dom.className = 'cm-minimap';
    this.dom.setAttribute('aria-hidden', 'true');
    this.canvas = this.dom.appendChild(document.createElement('canvas'));
    this.box = this.dom.appendChild(document.createElement('div'));
    this.box.className = 'cm-minimap-viewport';
    this.labels = this.dom.appendChild(document.createElement('div'));
    this.labels.className = 'cm-minimap-labels';
    this.dom.addEventListener('pointerdown', this.onDown);
    this.dom.addEventListener('pointermove', this.onMove);
    this.dom.addEventListener('pointerup', this.onUp);
    this.dom.addEventListener('pointercancel', this.onUp);
    this.dom.addEventListener('pointerleave', this.hideTooltip);
    // Beside the minimap, inside the editor: the minimap itself clips its overflow.
    this.tooltip = document.createElement('div');
    this.tooltip.className = 'cm-minimap-tooltip';
    this.tooltip.setAttribute('aria-hidden', 'true');
    this.tooltip.hidden = true;
    view.dom.appendChild(this.tooltip);
    view.dom.appendChild(this.dom);
    view.scrollDOM.addEventListener('scroll', this.onScroll, { passive: true });
    this.dark?.addEventListener('change', this.onTheme);
    this.headings = findMarkHeadings(view.state);
    this.defs = topLevelDefinitions(view.state);
    this.redraw();
  }

  update(u: ViewUpdate) {
    const treeChanged = syntaxTree(u.startState) !== syntaxTree(u.state);
    if (u.docChanged || treeChanged) {
      this.headings = findMarkHeadings(u.state);
      this.defs = topLevelDefinitions(u.state);
    }
    if (u.docChanged || treeChanged || u.geometryChanged) this.redraw();
    else if (u.viewportChanged) this.measureBox();
  }

  /** Coalesced to one redraw per animation frame. */
  redraw() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.view.requestMeasure({
        key: this,
        read: () => ({
          width: this.dom.clientWidth,
          height: this.dom.clientHeight,
          top: this.view.scrollDOM.offsetTop,
        }),
        write: ({ width, height, top }) => {
          if (this.destroyed) return;
          this.dom.style.top = `${top}px`;
          this.drawCanvas(width, height);
          this.placeLabels(height);
          this.measureBox();
        },
      });
    });
  }

  /** The colour the highlight style gives `cls`, read once per theme from a probe element. */
  colour(cls: string): string {
    let c = this.colours.get(cls);
    if (c === undefined) {
      const probe = document.createElement('span');
      probe.className = cls;
      // Never inside contentDOM: CodeMirror's mutation observer would read the probe as an edit.
      this.dom.appendChild(probe);
      c = getComputedStyle(probe).color;
      probe.remove();
      this.colours.set(cls, c);
    }
    return c;
  }

  drawCanvas(width: number, height: number) {
    const dpr = globalThis.devicePixelRatio || 1;
    this.canvas.width = Math.max(1, Math.round(width * dpr));
    this.canvas.height = Math.max(1, Math.round(height * dpr));
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    let ctx: CanvasRenderingContext2D | null;
    try {
      ctx = this.canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (!ctx) {
      if (!this.warned) console.warn('minimap: no canvas context');
      this.warned = true;
      return;
    }
    const { state } = this.view;
    const lines = state.doc.lines;
    const row = rowHeight(lines, height);
    const col = width / COLUMNS;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.globalAlpha = 0.8;
    const plain = getComputedStyle(this.view.contentDOM).color;
    const ranges = highlightedRanges(state);
    let r = 0;
    for (let n = 1; n <= lines; n++) {
      const line = state.doc.line(n);
      const text = line.text.slice(0, COLUMNS);
      const classes: string[] = new Array<string>(text.length).fill('');
      while (r < ranges.length && (ranges[r]?.to ?? Infinity) <= line.from) r++;
      for (let i = r; i < ranges.length; i++) {
        const range = ranges[i];
        if (!range || range.from >= line.from + text.length) break;
        const a = Math.max(0, range.from - line.from);
        const b = Math.min(text.length, range.to - line.from);
        for (let k = a; k < b; k++) classes[k] = range.cls;
      }
      const y = (n - 1) * row;
      const h = Math.max(1, row * 0.75);
      let start = -1;
      for (let k = 0; k <= text.length; k++) {
        const space = k === text.length || /\s/.test(text.charAt(k));
        const boundary = space || (start >= 0 && classes[k] !== classes[start]);
        if (boundary && start >= 0) {
          const cls = classes[start] ?? '';
          ctx.fillStyle = cls ? this.colour(cls) : plain;
          ctx.fillRect(start * col, y, (k - start) * col, h);
          start = -1;
        }
        if (!space && start < 0) start = k;
      }
    }
    ctx.globalAlpha = 1;
  }

  placeLabels(height: number) {
    // From the state being drawn, so labels always match the document on screen.
    this.headings = findMarkHeadings(this.view.state);
    this.defs = topLevelDefinitions(this.view.state);
    const lines = this.view.state.doc.lines;
    const tops = layoutLabels(
      this.headings.map((h) => lineToY(h.line, lines, height)),
      LABEL_HEIGHT,
      height,
    );
    this.labels.textContent = '';
    this.headings.forEach((h, i) => {
      const label = document.createElement('div');
      label.className = 'cm-minimap-label';
      label.textContent = h.name;
      label.dataset.from = String(h.from);
      label.style.top = `${tops[i]}px`;
      this.labels.append(label);
    });
    const ys = this.defs.map((d) => lineToY(d.line, lines, height));
    const kept = placeDefinitionLabels(
      tops.map((top) => ({ top, height: LABEL_HEIGHT })),
      ys,
      DEF_LABEL_HEIGHT,
    );
    for (const i of kept) {
      const def = this.defs[i];
      if (!def) continue;
      const label = document.createElement('div');
      label.className = 'cm-minimap-label cm-minimap-def';
      label.textContent = def.name.slice(0, MARK_NAME_MAX);
      label.dataset.from = String(this.view.state.doc.line(def.line).from);
      label.style.top = `${ys[i]}px`;
      this.labels.append(label);
    }
  }

  /** The top-level definition (or else MARK section) at 1-based `line`, for the hover tooltip. */
  nameAt(line: number): string | null {
    const { state } = this.view;
    const from = state.doc.line(line).from;
    const to = state.doc.line(line).to;
    for (let n = syntaxTree(state).topNode.firstChild; n; n = n.nextSibling) {
      if (n.from > to) break;
      if (n.to < from || /Comment$/.test(n.name)) continue;
      const def = this.defs.find((d) => d.from >= n.from && d.from < n.to);
      if (def) return def.name;
    }
    const mark = [...this.headings].reverse().find((h) => h.line <= line);
    return mark?.name ?? null;
  }

  showTooltip(y: number) {
    const name = this.nameAt(yToLine(y, this.view.state.doc.lines, this.dom.clientHeight));
    if (!name) return this.hideTooltip();
    this.tooltip.textContent = name.slice(0, MARK_NAME_MAX);
    this.tooltip.style.top = `${this.dom.offsetTop + y - 9}px`;
    this.tooltip.hidden = false;
  }

  hideTooltip = () => {
    this.tooltip.hidden = true;
  };

  measureBox() {
    this.view.requestMeasure({
      key: this.box,
      read: (view) => {
        const scroller = view.scrollDOM.getBoundingClientRect();
        const topLine = view.state.doc.lineAt(
          view.lineBlockAtHeight(scroller.top - view.documentTop).from,
        ).number;
        const bottomLine = view.state.doc.lineAt(
          view.lineBlockAtHeight(scroller.bottom - view.documentTop).to,
        ).number;
        return { topLine, bottomLine, height: this.dom.clientHeight };
      },
      write: ({ topLine, bottomLine, height }) => {
        if (this.destroyed) return;
        const lines = this.view.state.doc.lines;
        const y1 = lineToY(topLine, lines, height);
        const y2 = lineToY(bottomLine + 1, lines, height);
        this.box.style.top = `${y1}px`;
        this.box.style.height = `${Math.max(4, y2 - y1)}px`;
      },
    });
  }

  /** Scrolls so `line` is at the top (`start`) or the middle (`center`) of the view. */
  scrollToLine(line: number, y: 'start' | 'center') {
    const { doc } = this.view.state;
    const from = doc.line(Math.min(doc.lines, Math.max(1, line))).from;
    this.view.dispatch({ effects: EditorView.scrollIntoView(from, { y }) });
  }

  localY(e: PointerEvent) {
    return e.clientY - this.dom.getBoundingClientRect().top;
  }

  onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    // No focus, selection or text-drag in the editor.
    e.preventDefault();
    const label = (e.target as HTMLElement).closest<HTMLElement>('.cm-minimap-label');
    if (label) {
      this.view.dispatch({
        effects: EditorView.scrollIntoView(Number(label.dataset.from), { y: 'start' }),
      });
      return;
    }
    const y = this.localY(e);
    const box = this.box.getBoundingClientRect();
    const inBox = e.clientY >= box.top && e.clientY <= box.bottom;
    this.drag = { offset: inBox ? e.clientY - box.top : 0, byBox: inBox, pointer: e.pointerId };
    this.dom.setPointerCapture?.(e.pointerId);
    this.follow(y, inBox);
  };

  onMove = (e: PointerEvent) => {
    if (!this.drag) {
      this.showTooltip(this.localY(e));
      return;
    }
    if (e.pointerId !== this.drag.pointer) return;
    this.hideTooltip();
    this.follow(this.localY(e), this.drag.byBox);
  };

  onUp = (e: PointerEvent) => {
    if (!this.drag || e.pointerId !== this.drag.pointer) return;
    this.dom.releasePointerCapture?.(e.pointerId);
    this.drag = null;
  };

  /** Dragging the box keeps the grabbed point under the pointer; elsewhere centres the pointed line. */
  follow(y: number, byBox: boolean) {
    const { lines } = this.view.state.doc;
    const height = this.dom.clientHeight;
    if (byBox) this.scrollToLine(yToLine(y - (this.drag?.offset ?? 0), lines, height), 'start');
    else this.scrollToLine(yToLine(y, lines, height), 'center');
  }

  destroy() {
    this.destroyed = true;
    if (this.frame) cancelAnimationFrame(this.frame);
    this.view.scrollDOM.removeEventListener('scroll', this.onScroll);
    this.tooltip.remove();
    this.dark?.removeEventListener('change', this.onTheme);
    this.dom.remove();
  }
}

export function minimap(): Extension {
  return [
    ViewPlugin.fromClass(Minimap),
    // CodeMirror owns the editor element's class list; a plain classList.add would be reset.
    EditorView.editorAttributes.of({ class: 'cm-hasMinimap' }),
    EditorView.theme({
      // The minimap is the scroll control (#206): no scrollbar while it is shown.
      '&.cm-hasMinimap .cm-scroller': { marginRight: `${MINIMAP_WIDTH}px`, scrollbarWidth: 'none' },
      '&.cm-hasMinimap .cm-scroller::-webkit-scrollbar': { display: 'none' },
      '.cm-minimap': {
        position: 'absolute',
        right: '0',
        bottom: '0',
        width: `${MINIMAP_WIDTH}px`,
        zIndex: '4',
        overflow: 'hidden',
        cursor: 'pointer',
        userSelect: 'none',
        touchAction: 'none',
        borderLeft: '1px solid var(--border)',
        backgroundColor: 'var(--card)',
      },
      '.cm-minimap canvas': { position: 'absolute', top: '0', left: '0' },
      '.cm-minimap-viewport': {
        position: 'absolute',
        left: '0',
        right: '0',
        backgroundColor: 'color-mix(in srgb, var(--foreground) 12%, transparent)',
        borderTop: '1px solid color-mix(in srgb, var(--foreground) 25%, transparent)',
        borderBottom: '1px solid color-mix(in srgb, var(--foreground) 25%, transparent)',
      },
      '.cm-minimap-labels': { position: 'absolute', inset: '0' },
      '.cm-minimap-tooltip': {
        position: 'absolute',
        right: `${MINIMAP_WIDTH + 4}px`,
        zIndex: '6',
        padding: '1px 6px',
        borderRadius: '4px',
        pointerEvents: 'none',
        whiteSpace: 'nowrap',
        fontFamily: 'system-ui, sans-serif',
        fontSize: '11px',
        color: 'var(--foreground)',
        backgroundColor: 'var(--muted)',
        border: '1px solid var(--border)',
      },
      '.cm-minimap-tooltip[hidden]': { display: 'none' },
      '.cm-minimap-label': {
        position: 'absolute',
        left: '4px',
        right: '4px',
        height: `${LABEL_HEIGHT}px`,
        lineHeight: `${LABEL_HEIGHT}px`,
        padding: '0 3px',
        overflow: 'hidden',
        whiteSpace: 'nowrap',
        textOverflow: 'ellipsis',
        fontFamily: 'system-ui, sans-serif',
        fontSize: '11px',
        fontWeight: 'bold',
        color: 'var(--code-heading)',
        backgroundColor: 'color-mix(in srgb, var(--card) 85%, transparent)',
        borderRadius: '3px',
      },
      '.cm-minimap-label.cm-minimap-def': {
        height: `${DEF_LABEL_HEIGHT}px`,
        lineHeight: `${DEF_LABEL_HEIGHT}px`,
        fontSize: '10px',
        fontWeight: 'normal',
        color: 'var(--code-definition)',
      },
    }),
  ];
}
