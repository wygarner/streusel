/**
 * Keys clips (#119): Keys keeps the last 30 seconds of playing, and Record turns them into a clip the user
 * trims. Boundaries are times (epoch ms, the key events' clock). The start boundary is the downbeat and the
 * grid's origin; the end boundary sits a whole number of grid steps after it. Pure and browser-safe.
 */
import {
  barMs,
  GRID_STEPS,
  MAX_BPM,
  MIN_BPM,
  quantizeTake,
  type Grid,
  type KeyEvent,
  type Take,
  type TakeNote,
} from './quantize.js';
import { takeCodeSpans, type TakeCodeOptions } from './take-code.js';

/** How much playing Keys keeps. */
export const CAPTURE_WINDOW_MS = 30_000;
/**
 * The longest clip: 30 s at 240 BPM is 30 bars, plus one for a start aligned to an earlier bar line and
 * one for rounding up to whole bars.
 */
export const MAX_CLIP_BARS = 32;
/** The most steps a clip (or a take message) can have: the longest clip on the finest grid. */
export const MAX_CLIP_STEPS = MAX_CLIP_BARS * Math.max(...Object.values(GRID_STEPS));

export interface ClipBounds {
  /** The downbeat: epoch ms. */
  startAt: number;
  /** The end: epoch ms, a whole number of steps after `startAt` (see `snapEnd`). */
  endAt: number;
}

export interface ClipOptions extends ClipBounds {
  bpm: number;
  grid: Grid;
}

/** One grid step in ms. */
export function stepMs(bpm: number, grid: Grid): number {
  return barMs(bpm) / GRID_STEPS[grid];
}

/** The most steps a clip on this grid may have. */
function maxSteps(grid: Grid): number {
  return MAX_CLIP_BARS * GRID_STEPS[grid];
}

/** The clip's length in grid steps: at least one, at most `MAX_CLIP_BARS` bars. */
export function clipLength(opts: ClipOptions): number {
  const steps = Math.round((opts.endAt - opts.startAt) / stepMs(opts.bpm, opts.grid));
  return Math.min(maxSteps(opts.grid), Math.max(1, steps));
}

/** Puts `endAt` on the grid that starts at `startAt` (the nearest step, at least one step later). */
export function snapEnd(startAt: number, endAt: number, bpm: number, grid: Grid): number {
  return startAt + clipLength({ startAt, endAt, bpm, grid }) * stepMs(bpm, grid);
}

/** Keeps both boundaries' times on a new tempo or grid, with the end back on the grid. */
export function resnap(bounds: ClipBounds, bpm: number, grid: Grid): ClipBounds {
  return { startAt: bounds.startAt, endAt: snapEnd(bounds.startAt, bounds.endAt, bpm, grid) };
}

/** Where the handles may go: the snapshot, or an aligned start before it. */
export interface ClipLimits {
  min: number;
  max: number;
}

const EPS = 1e-6;

/**
 * Moves the start handle by `delta` steps. The end keeps its time and is re-snapped from the new start.
 * Returns the bounds unchanged when the move would leave the limits or leave less than one step.
 */
export function moveStart(
  bounds: ClipBounds,
  delta: number,
  opts: { bpm: number; grid: Grid },
  limits: ClipLimits,
): ClipBounds {
  const step = stepMs(opts.bpm, opts.grid);
  const startAt = bounds.startAt + delta * step;
  if (startAt < limits.min - step / 2 || startAt > bounds.endAt - step + EPS) return bounds;
  if ((bounds.endAt - startAt) / step > maxSteps(opts.grid) + 0.5) return bounds;
  return { startAt, endAt: snapEnd(startAt, bounds.endAt, opts.bpm, opts.grid) };
}

/** Moves the end handle by `delta` steps, within the limits and at least one step after the start. */
export function moveEnd(
  bounds: ClipBounds,
  delta: number,
  opts: { bpm: number; grid: Grid },
  limits: ClipLimits,
): ClipBounds {
  const step = stepMs(opts.bpm, opts.grid);
  const length =
    Math.round(
      (snapEnd(bounds.startAt, bounds.endAt, opts.bpm, opts.grid) - bounds.startAt) / step,
    ) + delta;
  if (length < 1 || length > maxSteps(opts.grid)) return bounds;
  const endAt = bounds.startAt + length * step;
  if (endAt > limits.max + step / 2) return bounds;
  return { startAt: bounds.startAt, endAt };
}

/**
 * Snaps the clip `[startAt, endAt)` to the grid measured from `startAt`. As for a take: an onset up to half
 * a step before the start counts as on it; same-step onsets stack; lengths are whole steps, at least one,
 * cut at the next onset. New for clips: onsets that snap to the end boundary or later are left out, notes
 * are cut at the end boundary, and the clip is padded with rests up to a whole bar.
 */
export function quantizeClip(events: readonly KeyEvent[], opts: ClipOptions): Take {
  const len = clipLength(opts);
  const step = stepMs(opts.bpm, opts.grid);
  const endAt = opts.startAt + len * step;
  const bars = Math.ceil(len / GRID_STEPS[opts.grid]);
  const inside = events.filter((e) => Math.round((e.on - opts.startAt) / step) < len);
  return quantizeTake(inside, {
    bpm: opts.bpm,
    bars,
    grid: opts.grid,
    startAt: opts.startAt,
    endAt,
  });
}

/** A token of the clip view: offsets into `code`, and its steps counted from the start boundary. */
export interface ClipSpan {
  start: number;
  end: number;
  /** First step, counted from the start boundary (negative before it). */
  step: number;
  len: number;
  rest: boolean;
  /** Within the boundaries (it will be inserted). */
  inside: boolean;
}

export interface ClipView {
  /** The snapshot written as Keys code (no comment line), its bar lines on the clip's grid. */
  code: string;
  spans: ClipSpan[];
  /** Epoch ms of the view's first step: a whole number of bars before the start boundary. */
  viewStart: number;
  /** Steps in the view before the start boundary. */
  stepsBefore: number;
  /** The clip's length in steps. */
  length: number;
}

/** Quantizes `[startAt, startAt + steps)` with notes cut at its end; a partial last bar is sliced. */
function region(
  events: readonly KeyEvent[],
  startAt: number,
  steps: number,
  bpm: number,
  grid: Grid,
): TakeNote[][] {
  if (steps <= 0) return [];
  const per = GRID_STEPS[grid];
  const endAt = startAt + steps * stepMs(bpm, grid);
  const take = quantizeTake(events, {
    bpm,
    bars: Math.ceil(steps / per),
    grid,
    startAt,
    endAt,
  });
  return take.steps
    .slice(0, steps)
    .map((slot, i) => slot.map((n) => ({ midi: n.midi, len: Math.min(n.len, steps - i) })));
}

/**
 * The whole snapshot `[from, to]` as code for the clip editor (#119), with each token's place. Inside the
 * boundaries the notes are exactly `quantizeClip`'s; before and after, the snapshot is snapped on the same
 * grid. Rests never straddle a boundary. Null when the snapshot has no notes.
 */
export function clipView(
  events: readonly KeyEvent[],
  opts: ClipOptions & { from: number; to: number },
  code: TakeCodeOptions,
): ClipView | null {
  const per = GRID_STEPS[opts.grid];
  const step = stepMs(opts.bpm, opts.grid);
  const bar = barMs(opts.bpm);
  const length = clipLength(opts);
  const endAt = opts.startAt + length * step;
  const barsBefore =
    opts.from < opts.startAt ? Math.ceil((opts.startAt - opts.from) / bar - EPS) : 0;
  const stepsBefore = barsBefore * per;
  const viewStart = opts.startAt - barsBefore * bar;
  const viewEnd = Math.max(opts.to, endAt);
  const totalBars = Math.max(1, Math.ceil((viewEnd - viewStart) / bar - EPS));
  const stepsAfter = totalBars * per - stepsBefore - length;

  const before = events.filter((e) => (e.on - opts.startAt) / step < -0.5);
  const clip = quantizeClip(events, opts).steps.slice(0, length);
  const after = events.filter((e) => Math.round((e.on - opts.startAt) / step) >= length);
  const steps = [
    ...region(before, viewStart, stepsBefore, opts.bpm, opts.grid),
    ...clip,
    ...region(after, endAt, stepsAfter, opts.bpm, opts.grid),
  ];
  const take: Take = { bars: totalBars, grid: opts.grid, stepsPerBar: per, steps };
  const written = takeCodeSpans(take, {
    ...code,
    comment: false,
    breaks: [stepsBefore, stepsBefore + length],
  });
  if (!written) return null;
  return {
    code: written.code,
    spans: written.spans.map((s) => ({
      ...s,
      step: s.step - stepsBefore,
      inside: s.step >= stepsBefore && s.step + s.len <= stepsBefore + length,
    })),
    viewStart,
    stepsBefore,
    length,
  };
}

/**
 * Where the playing track was (#119): `cycle` was heard at epoch ms `at`, at `cps` cycles per second.
 * Untrusted numbers from Create's player; one cycle is one bar.
 */
export interface TrackClock {
  at: number;
  cycle: number;
  cps: number;
}

/** The track's tempo in BPM (one bar per cycle), or null when it is outside Keys' range. */
export function clockBpm(clock: TrackClock): number | null {
  // Rounded so a tempo like setcpm(120/4) reads as exactly 120, not 119.99999…
  const bpm = Math.round(clock.cps * 240 * 1000) / 1000;
  return Number.isFinite(bpm) && bpm >= MIN_BPM && bpm <= MAX_BPM ? bpm : null;
}

/** Epoch ms of the track's bar line at or before `t`. */
export function barLineAtOrBefore(t: number, clock: TrackClock): number {
  const cycleAt = clock.cycle + ((t - clock.at) * clock.cps) / 1000;
  const barLine = Math.floor(cycleAt + EPS);
  return clock.at + ((barLine - clock.cycle) * 1000) / clock.cps;
}

/** A captured key event, with the track's clock when the file was playing as it was pressed. */
export interface CapturedEvent extends KeyEvent {
  clock: TrackClock | null;
}

/**
 * Where a new clip starts and ends, and its tempo (#119). When the first note was played over the
 * running track (with a tempo Keys supports), the start is the track's bar line at or before it (a note
 * up to half a step early counts as on the bar line, as snapping does) and the
 * tempo is the track's; otherwise the start is the first note and the tempo `fallbackBpm`. The end is
 * the last release, on the grid. Null when there are no notes.
 */
export function initialClip(
  events: readonly CapturedEvent[],
  opts: { fallbackBpm: number; grid: Grid; snapshotAt: number },
): (ClipBounds & { bpm: number; aligned: boolean }) | null {
  if (events.length === 0) return null;
  const first = events.reduce((a, b) => (b.on < a.on ? b : a));
  const lastOff = Math.max(...events.map((e) => e.off ?? opts.snapshotAt));
  const trackBpm = first.clock ? clockBpm(first.clock) : null;
  const aligned = first.clock !== null && trackBpm !== null;
  const bpm = aligned ? trackBpm! : opts.fallbackBpm;
  const startAt = aligned
    ? barLineAtOrBefore(first.on + stepMs(bpm, opts.grid) / 2, first.clock!)
    : first.on;
  return { startAt, endAt: snapEnd(startAt, lastOff, bpm, opts.grid), bpm, aligned };
}

/**
 * The code the sandboxed player plays for a take or clip (#119): the tempo line, the take's code, and,
 * when playback starts at step `from`, the pattern moved earlier by that much. One bar is one cycle and
 * the pattern repeats every `bars` cycles, so playing on from cycle 0 loops from `from` round to it.
 * With `once`, events from the end of the take on are dropped, so stopping a little after the end (to
 * let the last note ring) can't start the next pass.
 */
export function takePlaybackCode(
  take: Take,
  opts: TakeCodeOptions,
  from = 0,
  once = false,
): string {
  const body = takeCodeSpans(take, opts)?.code;
  if (!body) return `setcpm(${opts.bpm}/4)\nsilence`;
  const per = take.stepsPerBar;
  const shift = from > 0 ? `.early(${from}/${per})` : '';
  const end = once ? `.filterWhen((t) => t < ${take.steps.length - from}/${per})` : '';
  return `setcpm(${opts.bpm}/4)\n${body}${shift}${end}`;
}
