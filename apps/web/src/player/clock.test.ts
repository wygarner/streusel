import { describe, expect, it } from 'vitest';
import { trackClock } from './clock';

describe('trackClock (#119)', () => {
  // No output timestamp: `at` = now + (contextTime − currentTime + latency) s.
  const ctx = {
    currentTime: 10,
    getOutputTimestamp: () => ({ contextTime: 0, performanceTime: 0 }),
    outputLatency: 0.02,
    baseLatency: 0.01,
  };
  const now = 1_700_000_000_000;
  const playing = {
    started: true,
    cps: 0.5,
    latency: 0.1,
    num_cycles_at_cps_change: 4,
    seconds_at_cps_change: 9.5,
    num_ticks_since_cps_change: 3,
  };

  it('anchors the cps-change cycle at the time it is heard', () => {
    // Cycle 4 is scheduled for 9.5 + 0.1 = 9.6 s, heard 0.4 s before now plus 30 ms latency.
    const clock = trackClock(playing, ctx, now)!;
    expect(clock.cycle).toBe(4);
    expect(clock.cps).toBe(0.5);
    expect(clock.at).toBeCloseTo(now - 400 + 30, 6);
  });

  it('gives nothing while stopped, before the first tick, or with bad fields', () => {
    expect(trackClock(null, ctx, now)).toBeNull();
    expect(trackClock({ ...playing, started: false }, ctx, now)).toBeNull();
    expect(trackClock({ ...playing, num_ticks_since_cps_change: 0 }, ctx, now)).toBeNull();
    expect(trackClock({ ...playing, seconds_at_cps_change: undefined }, ctx, now)).toBeNull();
    expect(trackClock({ ...playing, cps: 0 }, ctx, now)).toBeNull();
    expect(trackClock({ ...playing, cps: 11 }, ctx, now)).toBeNull();
    expect(trackClock({ ...playing, num_cycles_at_cps_change: -1 }, ctx, now)).toBeNull();
    expect(trackClock({ ...playing, cps: '0.5' }, ctx, now)).toBeNull();
  });
});
