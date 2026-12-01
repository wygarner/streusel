// Seeking and pausing Create's track (#173). Strudel's `Cyclist` has no seek, and its `pause()` keeps
// the clock's phase, so a later start would skip ahead through the paused time. Both are done here with
// the scheduler's own fields: `lastEnd` is the cycle its next tick queries from, and a tick with
// `num_ticks_since_cps_change` at 0 re-anchors the clock there. Untyped upstream, so each is checked.
import { MAX_CLOCK_CYCLE } from '../protocol/player';

interface CyclistFields {
  started: boolean;
  lastEnd: number;
  num_ticks_since_cps_change: number;
}

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

function fields(scheduler: unknown): CyclistFields | null {
  if (!scheduler || typeof scheduler !== 'object') return null;
  const s = scheduler as Partial<CyclistFields>;
  return typeof s.started === 'boolean' && finite(s.lastEnd) && finite(s.num_ticks_since_cps_change)
    ? (s as CyclistFields)
    : null;
}

export const isStarted = (scheduler: unknown): boolean => fields(scheduler)?.started === true;

/** The cycle everything before which has been scheduled: where a paused track resumes. */
export function heldCycle(scheduler: unknown): number | null {
  const s = fields(scheduler);
  return s?.started && s.lastEnd >= 0 && s.lastEnd <= MAX_CLOCK_CYCLE ? s.lastEnd : null;
}

/** Makes a stopped scheduler's next start begin at `cycle`. */
export function startFrom(scheduler: unknown, cycle: number): boolean {
  const s = fields(scheduler);
  if (!s || s.started) return false;
  s.lastEnd = cycle;
  return true;
}

/**
 * Moves a playing scheduler to `cycle` from its next tick, at the clock's current phase: no restart, and
 * neither a gap nor an overlap with what is already scheduled.
 */
export function seekTo(scheduler: unknown, cycle: number): boolean {
  const s = fields(scheduler);
  if (!s?.started) return false;
  s.lastEnd = cycle;
  s.num_ticks_since_cps_change = 0;
  return true;
}

/** Whether a tick has run since the last start, seek or tempo change. */
export const hasTicked = (scheduler: unknown): boolean =>
  (fields(scheduler)?.num_ticks_since_cps_change ?? 0) >= 1;
