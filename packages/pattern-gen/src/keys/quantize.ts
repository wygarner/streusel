/**
 * Snapping a live Keys recording to the grid (#100). Input is key events stamped in epoch ms by the
 * parent (never audio output times), so audio latency cannot move a note.
 */

export const GRIDS = ['1/4', '1/8', '1/16', '1/8t', '1/16t'] as const;
export type Grid = (typeof GRIDS)[number];

/** Grid steps in one 4/4 bar. */
export const GRID_STEPS: Readonly<Record<Grid, number>> = {
  '1/4': 4,
  '1/8': 8,
  '1/16': 16,
  '1/8t': 12,
  '1/16t': 24,
};

export const GRID_LABELS: Readonly<Record<Grid, string>> = {
  '1/4': '1/4',
  '1/8': '1/8',
  '1/16': '1/16',
  '1/8t': '1/8 triplet',
  '1/16t': '1/16 triplet',
};

export const TAKE_BARS = [1, 2, 4, 8] as const;
export const MIN_BPM = 40;
export const MAX_BPM = 240;

export interface KeyEvent {
  midi: number;
  /** Press time, epoch ms. */
  on: number;
  /** Release time, epoch ms, or null when still held when recording ended. */
  off: number | null;
}

export interface TakeNote {
  midi: number;
  /** Length in grid steps, at least 1. */
  len: number;
}

export interface Take {
  bars: number;
  grid: Grid;
  stepsPerBar: number;
  /** One entry per step across the whole take: the notes starting on that step (empty: none). */
  steps: TakeNote[][];
}

export interface QuantizeOptions {
  bpm: number;
  bars: number;
  grid: Grid;
  /** Epoch ms of the first downbeat after the count-in. */
  startAt: number;
  /** Epoch ms when recording ended (Stop, or the end of the last bar). Held notes end here. */
  endAt: number;
}

export function barMs(bpm: number): number {
  return (4 * 60_000) / bpm;
}

/**
 * Snaps events to the grid: an onset rounds to the nearest step (a note up to half a step before the
 * downbeat counts as the first step; earlier ones are dropped); onsets on the same step stack as a chord;
 * a length rounds to whole steps, at least one, and ends no later than the next onset or the take's end.
 * Stopping early leaves the remaining steps as rests.
 */
export function quantizeTake(events: readonly KeyEvent[], opts: QuantizeOptions): Take {
  const stepsPerBar = GRID_STEPS[opts.grid];
  const total = opts.bars * stepsPerBar;
  const stepMs = barMs(opts.bpm) / stepsPerBar;
  const takeEnd = opts.startAt + total * stepMs;
  const steps: TakeNote[][] = Array.from({ length: total }, () => []);
  const toStep = (t: number) => (t - opts.startAt) / stepMs;

  // Snap onsets and raw ends.
  const snapped: { midi: number; step: number; end: number }[] = [];
  for (const e of events) {
    const exact = toStep(e.on);
    if (exact < -0.5) continue;
    const step = Math.max(0, Math.round(exact));
    if (step >= total) continue;
    const off = Math.min(e.off ?? opts.endAt, opts.endAt, takeEnd);
    const end = Math.max(step + 1, Math.round(toStep(Math.max(off, e.on))));
    snapped.push({ midi: e.midi, step, end });
  }

  const onsetSteps = [...new Set(snapped.map((s) => s.step))].sort((a, b) => a - b);
  for (const s of snapped) {
    const next = onsetSteps.find((step) => step > s.step) ?? total;
    const len = Math.max(1, Math.min(s.end, next) - s.step);
    const slot = steps[s.step]!;
    const same = slot.find((n) => n.midi === s.midi);
    if (same) same.len = Math.max(same.len, len);
    else slot.push({ midi: s.midi, len });
  }
  for (const slot of steps) slot.sort((a, b) => a.midi - b.midi);
  return { bars: opts.bars, grid: opts.grid, stepsPerBar, steps };
}

export function noteCount(take: Take): number {
  return take.steps.reduce((sum, slot) => sum + slot.length, 0);
}
