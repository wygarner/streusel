// Strudel's own visuals and sliders, inside the sandboxed player (#68, task brief E5–E7).
// Everything here runs in the opaque-origin frame. The frame itself is the visual area: Create shows it
// in the side panel (#128) or below the editor while a visual is active. The parent only ever learns
// `visual: boolean` and the sliders' positions in the code it sent.
import * as core from '@strudel/core';
import * as draw from '@strudel/draw';
import { registerWidgetType } from '@strudel/transpiler';
import { STRUDEL_VISUALS } from '@streusel/shared';
import { looped } from './loop';
import { MAX_SLIDERS, SliderSpec, type SliderId } from '../protocol/player';

/** The most inline (`._pianoroll()`) visuals drawn at once; each gets an equal-height row. */
export const MAX_INLINE_ROWS = 4;

type Painter = (
  ctx: CanvasRenderingContext2D,
  time: number,
  haps: unknown[],
  drawTime: number[],
) => void;
type PatternProto = Record<string, (this: core.Pattern, ...args: unknown[]) => core.Pattern>;
const proto = core.Pattern.prototype as unknown as PatternProto;

let visualUsed = false;
let inlineRows: string[] = [];
let warnedRows = false;
const sliderValues = new Map<string, number>();
const knownSliders = new Set<string>();
/** The evaluation's `.draw()` calls by animation id, to re-run after a seek (#173). */
const draws = new Map<unknown, () => void>();

/** Records each `.draw()` (piano rolls and scopes use it), then calls through. */
function recordDraws(): void {
  const original = proto.draw;
  if (typeof original !== 'function') return;
  proto.draw = function (this: core.Pattern, ...args: unknown[]) {
    const id = (args[1] as { id?: unknown } | undefined)?.id ?? 1;
    // It queries the pattern itself, so it needs the loop too. Returns the pattern as it was.
    const view = looped(this);
    const run = () => void original.apply(view, args);
    run();
    draws.set(id, run);
    return this;
  };
}

/** Pause: stops animations and keeps the last frame on screen. */
export function freezeVisuals(): void {
  draw.cleanupDraw(false);
}

/** After the position jumped: each visual drops what was ahead and fetches what is ahead now. */
export function redrawVisuals(): void {
  for (const run of draws.values()) run();
}

/** Marks that the code being evaluated draws something, then calls through. */
function track(name: string): void {
  const original = proto[name];
  if (typeof original !== 'function') return;
  proto[name] = function (this: core.Pattern, ...args: unknown[]) {
    visualUsed = true;
    return original.apply(this, args);
  };
}

/**
 * A row's canvas. Made here, so Strudel's `getDrawContext` finds it instead of creating one: its own
 * canvases get a debounced resize listener that resets them to the frame's full height, undoing
 * `layoutRows` (#128).
 */
function rowCanvas(index: number): CanvasRenderingContext2D | null {
  const id = `inline-visual-${index}`;
  const canvas = document.createElement('canvas');
  canvas.id = id;
  canvas.style.cssText = 'pointer-events:none;width:100%;position:fixed;left:0';
  document.body.prepend(canvas);
  layoutRows();
  const ctx = draw.getDrawContext(id) as CanvasRenderingContext2D | null;
  return ctx;
}

/**
 * Lays the inline rows out top to bottom: as each is added, so code that fails later leaves them in
 * shape (#131), and whenever the frame is resized (the visuals redraw on their next frame).
 */
function layoutRows(): void {
  const count = inlineRows.length;
  inlineRows.forEach((id, index) => {
    const canvas = document.getElementById(id) as HTMLCanvasElement | null;
    if (!canvas) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.style.top = `${(index * 100) / count}%`;
    canvas.style.height = `${100 / count}%`;
    canvas.width = Math.max(1, Math.round(window.innerWidth * ratio));
    canvas.height = Math.max(1, Math.round((window.innerHeight / count) * ratio));
  });
}

function removeRows(): void {
  for (const id of inlineRows) document.getElementById(id)?.remove();
  inlineRows = [];
  warnedRows = false;
}

/** `._pianoroll()` and friends: the transpiler passes a widget id first; draw into the next free row. */
function inline(name: string) {
  return function (this: core.Pattern, widgetId: unknown, options: unknown = {}) {
    visualUsed = true;
    if (inlineRows.length >= MAX_INLINE_ROWS) {
      if (!warnedRows) console.warn('Too many inline visuals', { count: inlineRows.length + 1 });
      warnedRows = true;
      return this;
    }
    const index = inlineRows.length;
    inlineRows.push(`inline-visual-${index}`);
    const ctx = rowCanvas(index);
    const opts = typeof options === 'object' && options !== null ? options : {};
    const method = proto[name];
    if (!ctx || typeof method !== 'function') return this;
    return method.call(this, {
      ...opts,
      ctx,
      id: typeof widgetId === 'string' ? widgetId : index + 2,
    });
  };
}

/** A slider plays its value from the code until the editor drags it (`slider` messages). */
export function sliderWithID(id: unknown, value: unknown): unknown {
  const key = String(id);
  const initial = Number(value);
  return core.ref(() => sliderValues.get(key) ?? initial);
}

/** Called once at startup, before `evalScope`. */
export function setupVisuals(): Record<string, unknown> {
  recordDraws();
  for (const name of [...STRUDEL_VISUALS, 'draw', 'onPaint', 'wordfall', 'fscope', 'tscope'])
    track(name);
  for (const name of STRUDEL_VISUALS) {
    registerWidgetType(`_${name}`);
    proto[`_${name}`] = inline(name) as PatternProto[string];
  }
  window.addEventListener('resize', layoutRows);
  return { ...draw, sliderWithID };
}

/**
 * Runs `onPaint` painters (pitchwheel, spiral, punchcard) the way strudel.cc's editor does. `onFrame`
 * sees every frame's events first (playback highlighting, #97).
 */
export function createDrawer(onFrame?: (haps: unknown[], time: number) => void): draw.Drawer {
  return new draw.Drawer(
    (haps: unknown[], time: number, drawer: { drawTime: number[] }, painters: Painter[]) => {
      onFrame?.(haps, time);
      if (painters.length === 0) return;
      const ctx = draw.getDrawContext() as CanvasRenderingContext2D;
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      for (const painter of painters) {
        try {
          painter(ctx, time, haps, drawer.drawTime);
        } catch {
          console.warn('Visual failed', { visual: 'painter' });
        }
      }
    },
    [-2, 2],
  );
}

/** Before each evaluation: stop animations but keep the last frame, so an error leaves it frozen. */
export function beforeEvaluate(): void {
  visualUsed = false;
  draws.clear();
  draw.cleanupDraw(false);
  removeRows();
}

/** After a successful evaluation: whether to show the visual area, and the sliders to show in the editor. */
export function afterEvaluate(widgets: unknown[]): { visual: boolean; sliders: SliderSpec[] } {
  if (!visualUsed) draw.cleanupDraw(true);
  sliderValues.clear();
  knownSliders.clear();
  const sliders: SliderSpec[] = [];
  for (const widget of widgets) {
    if (sliders.length >= MAX_SLIDERS) break;
    const w = widget as Record<string, unknown>;
    if (w.type !== 'slider') continue;
    const parsed = SliderSpec.safeParse({
      sliderId: `slider_${String(w.from)}`,
      from: w.from,
      to: w.to,
      value: Number(w.value),
      min: w.min,
      max: w.max,
      step: w.step ?? undefined,
    });
    // A slider whose value isn't a number literal (e.g. a variable) gets no editor control.
    if (!parsed.success) continue;
    sliders.push(parsed.data);
    knownSliders.add(parsed.data.sliderId);
  }
  return { visual: visualUsed, sliders };
}

/** A dragged value from the editor. Unknown ids (from an older evaluation) are ignored. */
export function setSlider(sliderId: SliderId, value: number): void {
  if (knownSliders.has(sliderId)) sliderValues.set(sliderId, value);
}

export function clearVisuals(): void {
  draws.clear();
  draw.cleanupDraw(true);
  removeRows();
}
