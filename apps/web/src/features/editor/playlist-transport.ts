import type { Extension } from '@codemirror/state';
import { EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import { barOf, formatTime, sectionAt, type SongMap } from '../player/songMap';
import type { TrackPosition } from '../player/usePlayer';
import { sectionSpans, type PlaylistSection } from './playlist-section';
import { layoutField, TRAIL, type PlaylistLayout } from './playlist-scroll';

/**
 * Create's transport in the playlist header (#173, moved here from the bar above the editor): the
 * section row is the seek strip, with the heard part filled and a playhead, and the header's corner
 * holds Loop section and the position. Display and requests only: nothing here changes the document,
 * selection or history, and nothing is evaluated.
 *
 * The header widget draws empty slots (`.cm-playlistSeek`, `.cm-playlistCorner`); this plugin fills
 * them and handles their events by delegation, so a rebuilt header needs no rewiring.
 */

export interface PlaylistTransport {
  position(): TrackPosition;
  /** Whether the track is playing, so the position moves by itself. */
  moving: boolean;
  looping: boolean;
  /** Moves to this bar, counted from 0. */
  seek(bar: number): void;
  toggleLoop(): void;
  /** Changes whenever a still position may have moved (a seek, Stop, Open). */
  revision: string;
}

export interface TransportSource {
  get(): PlaylistTransport | undefined;
}

const PAGE_BARS = 8;

/** The playlist's sections as a song map (the seek and loop ranges), or null without a section. */
export function playlistMap(section: PlaylistSection | null): SongMap | null {
  if (!section || section.bars < 1) return null;
  return {
    bars: section.bars,
    sections: sectionSpans(section).map((s) => ({
      name: s.name,
      start: s.from,
      bars: s.to - s.from,
    })),
  };
}

/** A stable key for a map, so listeners hear only real changes. */
export const mapKey = (map: SongMap | null) => (map ? JSON.stringify(map) : '');

export function positionText(map: SongMap, bar: number) {
  const name = sectionAt(map, bar)?.name;
  return `Bar ${bar + 1} of ${map.bars}${name ? ` · ${name}` : ''}`;
}

/** Where `cycle` is drawn, in characters from the opening quote: inside its bar's column. */
export function playheadAt(layout: PlaylistLayout, cycle: number) {
  const { columns, contentWidth } = layout;
  const bars = columns.length;
  if (!bars) return 0;
  const wrapped = ((cycle % bars) + bars) % bars;
  const bar = Math.min(bars - 1, barOf(wrapped));
  const start = columns[bar]!;
  const end = bar + 1 < bars ? columns[bar + 1]! : contentWidth;
  return start + (wrapped - bar) * (end - start);
}

class TransportPlugin {
  frame = 0;
  drag: number | null = null;
  lastText = '';
  root: Element | null = null;

  constructor(
    readonly view: EditorView,
    readonly source: TransportSource,
  ) {
    view.contentDOM.addEventListener('pointerdown', this.onPointerDown, true);
    view.contentDOM.addEventListener('keydown', this.onKeyDown);
    view.contentDOM.addEventListener('click', this.onClick);
    // The header is drawn after this; fill it once it is there.
    view.requestMeasure({ read: () => null, write: () => this.docViewUpdate() });
    this.schedule();
  }

  get layout() {
    return this.view.state.field(layoutField, false) ?? null;
  }
  get map() {
    return playlistMap(this.layout?.section ?? null);
  }

  update(u: ViewUpdate) {
    if (u.docChanged || u.viewportChanged || u.geometryChanged) this.lastText = '';
    this.schedule();
  }

  /** After the DOM is updated: a new or rebuilt header gets filled at once. */
  docViewUpdate() {
    const root = this.view.contentDOM.querySelector('.cm-playlistHeader');
    if (root !== this.root) {
      this.root = root;
      this.lastText = '';
    }
    this.draw();
  }

  /** Redraws now (nothing is written when nothing shown changed), and every frame while playing. */
  schedule() {
    const t = this.source.get();
    this.draw();
    if (this.frame || !t?.moving) return;
    const tick = () => {
      this.frame = 0;
      this.draw();
      if (this.source.get()?.moving) this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  draw() {
    const t = this.source.get();
    const layout = this.layout;
    const map = this.map;
    const root = this.view.contentDOM.querySelector<HTMLElement>('.cm-playlistHeader');
    if (!layout || !map || !root) return;
    const strip = root.querySelector<HTMLElement>('.cm-playlistSeek');
    const corner = root.querySelector<HTMLElement>('.cm-playlistCorner');
    if (!strip || !corner) return;
    const pos = t?.position() ?? { cycle: 0, cps: null };
    const cycle = this.drag ?? pos.cycle % map.bars;
    const bar = Math.min(map.bars - 1, barOf(cycle));
    const at = this.drag !== null ? (layout.columns[this.drag] ?? 0) : playheadAt(layout, cycle);
    const fill = strip.querySelector<HTMLElement>('.cm-playlistSeek-fill');
    if (fill) fill.style.width = `${at}ch`;

    const text = positionText(map, bar);
    const time = pos.cps ? formatTime(cycle / pos.cps) : null;
    const short = `${bar + 1}/${map.bars}${time ? ` ${time}` : ''}`;
    const key = `${text}|${short}|${t?.looping}|${!!t}|${map.sections.length}`;
    if (key === this.lastText) return;
    this.lastText = key;
    strip.setAttribute('aria-valuenow', String(bar + 1));
    strip.setAttribute('aria-valuemax', String(map.bars));
    strip.setAttribute('aria-valuetext', text);
    const label = corner.querySelector<HTMLElement>('.cm-playlistPosition');
    if (label) {
      label.textContent = short;
      label.title = time ? `${text} · ${time}` : text;
    }
    const loop = corner.querySelector<HTMLButtonElement>('.cm-playlistLoop');
    if (loop) {
      loop.hidden = !t || map.sections.length === 0;
      loop.setAttribute('aria-pressed', String(!!t?.looping));
      loop.classList.toggle('cm-playlistLoop-on', !!t?.looping);
    }
  }

  announce(text: string) {
    const live = this.view.contentDOM.querySelector<HTMLElement>('.cm-playlistAnnounce');
    if (live) live.textContent = text;
  }

  seek(bar: number, announce: boolean) {
    const map = this.map;
    const t = this.source.get();
    if (!map || !t) return;
    const to = Math.min(Math.max(0, bar), map.bars - 1);
    t.seek(to);
    this.lastText = '';
    this.draw();
    if (announce) this.announce(`Moved to ${positionText(map, to)}`);
  }

  /** The bar under the pointer, from the strip's columns. */
  barAt(strip: HTMLElement, clientX: number) {
    const layout = this.layout;
    if (!layout) return 0;
    const box = strip.getBoundingClientRect();
    // The strip is as wide as the track: the bars plus the room for + bars after them.
    const ch = box.width / (layout.contentWidth + TRAIL);
    const x = ch > 0 ? (clientX - box.left) / ch : 0;
    let bar = 0;
    layout.columns.forEach((c, i) => {
      if (x >= c - 0.5) bar = i;
    });
    return bar;
  }

  onPointerDown = (e: PointerEvent) => {
    const strip = (e.target as HTMLElement | null)?.closest<HTMLElement>('.cm-playlistSeek');
    if (!strip || e.button !== 0 || !this.source.get()) return;
    e.preventDefault();
    e.stopPropagation();
    strip.focus({ preventScroll: true });
    this.drag = this.barAt(strip, e.clientX);
    this.draw();
    const move = (m: PointerEvent) => {
      this.drag = this.barAt(strip, m.clientX);
      this.draw();
    };
    const finish = (commit: boolean) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      const target = this.drag;
      this.drag = null;
      if (commit && target !== null) this.seek(target, true);
      else this.draw();
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    // On the window: the pointer may be released outside the strip.
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
  };

  onKeyDown = (e: KeyboardEvent) => {
    const strip = (e.target as HTMLElement | null)?.closest<HTMLElement>('.cm-playlistSeek');
    const map = this.map;
    if (!strip || !map) return;
    const bar = Number(strip.getAttribute('aria-valuenow') ?? '1') - 1;
    const to: Record<string, number> = {
      ArrowRight: bar + 1,
      ArrowUp: bar + 1,
      ArrowLeft: bar - 1,
      ArrowDown: bar - 1,
      PageUp: bar + PAGE_BARS,
      PageDown: bar - PAGE_BARS,
      Home: 0,
      End: map.bars - 1,
    };
    const target = to[e.key];
    if (target === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    this.seek(target, false);
  };

  onClick = (e: MouseEvent) => {
    const loop = (e.target as HTMLElement | null)?.closest('.cm-playlistLoop');
    const t = this.source.get();
    const map = this.map;
    if (!loop || !t || !map) return;
    e.preventDefault();
    const was = t.looping;
    t.toggleLoop();
    const name = sectionAt(map, barOf(t.position().cycle % map.bars))?.name ?? '';
    this.announce(was ? 'Loop off' : `Looping ${name}`);
  };

  destroy() {
    cancelAnimationFrame(this.frame);
    this.view.contentDOM.removeEventListener('pointerdown', this.onPointerDown, true);
    this.view.contentDOM.removeEventListener('keydown', this.onKeyDown);
    this.view.contentDOM.removeEventListener('click', this.onClick);
  }
}

const transportPlugin = (source: TransportSource) =>
  ViewPlugin.define((view) => new TransportPlugin(view, source));

/** Redraws after the transport changed outside the editor (play, pause, a loop, a seek). */
export function refreshTransport(view: EditorView) {
  view.dispatch({});
}

export function playlistTransport(source: TransportSource): Extension {
  return [
    transportPlugin(source),
    EditorView.theme({
      '.cm-playlistSeek': {
        cursor: 'pointer',
        outline: 'none',
      },
      '.cm-playlistSeek:focus-visible': {
        boxShadow: 'inset 0 0 0 2px var(--ring)',
      },
      '.cm-playlistSeek-fill': {
        position: 'absolute',
        left: '0',
        top: '0',
        bottom: '0',
        width: '0',
        pointerEvents: 'none',
        backgroundColor: 'color-mix(in srgb, var(--primary) 22%, transparent)',
        borderRight: '2px solid var(--primary)',
        boxSizing: 'border-box',
      },
      '.cm-playlistCorner': {
        position: 'absolute',
        left: '6px',
        top: '2px',
        height: '1.4em',
        display: 'flex',
        alignItems: 'center',
        gap: '3px',
        overflow: 'hidden',
        fontSize: '11px',
        whiteSpace: 'nowrap',
      },
      '.cm-playlistLoop': {
        padding: '0 3px',
        border: '1px solid var(--border)',
        borderRadius: '4px',
        backgroundColor: 'var(--card)',
        color: 'var(--foreground)',
        font: 'inherit',
        lineHeight: '1.3',
        cursor: 'pointer',
      },
      '.cm-playlistLoop[hidden]': { display: 'none' },
      '.cm-playlistLoop-on': {
        backgroundColor: 'var(--primary)',
        color: 'var(--primary-foreground)',
        borderColor: 'var(--primary)',
      },
      '.cm-playlistLoop:focus-visible': { outline: '2px solid var(--ring)' },
      '.cm-playlistPosition': {
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        fontVariantNumeric: 'tabular-nums',
      },
      '.cm-playlistAnnounce': {
        position: 'absolute',
        width: '1px',
        height: '1px',
        overflow: 'hidden',
        clip: 'rect(0 0 0 0)',
      },
    }),
  ];
}
