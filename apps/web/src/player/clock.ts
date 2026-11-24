// Where Create's playing track is (#119), read from Strudel's scheduler for the `clock` message.
import { MAX_CLOCK_CPS, MAX_CLOCK_CYCLE } from '../protocol/player';
import { contextTimeToEpoch } from './keys';

/** The fields of Strudel's `Cyclist` this reads. Untyped upstream, so each one is checked. */
interface CyclistFields {
  started?: unknown;
  cps?: unknown;
  latency?: unknown;
  num_cycles_at_cps_change?: unknown;
  seconds_at_cps_change?: unknown;
  num_ticks_since_cps_change?: unknown;
}

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/**
 * The track's position as `{ at, cycle, cps }`: `cycle` is heard at epoch ms `at`. Strudel schedules
 * the event at cycle `c` for AudioContext time
 * `(c − num_cycles_at_cps_change) / cps + seconds_at_cps_change + latency`, so the cps-change point is an
 * exact anchor (once a tick has set it); `at` is when that context time is heard. Null when the
 * scheduler isn't playing, hasn't ticked since a start or tempo change, or a field is missing or out of
 * the protocol's bounds.
 */
export function trackClock(
  scheduler: unknown,
  ctx: Parameters<typeof contextTimeToEpoch>[0],
  nowEpochMs?: number,
): { at: number; cycle: number; cps: number } | null {
  if (!scheduler || typeof scheduler !== 'object') return null;
  const s = scheduler as CyclistFields;
  // Until the first tick after a start or tempo change, the anchor still describes the old one.
  if (
    s.started !== true ||
    !finite(s.num_ticks_since_cps_change) ||
    s.num_ticks_since_cps_change < 1
  )
    return null;
  const { cps, num_cycles_at_cps_change: cycle, seconds_at_cps_change: seconds } = s;
  const latency = finite(s.latency) ? s.latency : 0;
  if (!finite(cps) || !finite(cycle) || !finite(seconds)) return null;
  if (cps <= 0 || cps > MAX_CLOCK_CPS || cycle < 0 || cycle > MAX_CLOCK_CYCLE) return null;
  const at = contextTimeToEpoch(ctx, seconds + latency, nowEpochMs);
  return Number.isFinite(at) && at > 0 ? { at, cycle, cps } : null;
}
