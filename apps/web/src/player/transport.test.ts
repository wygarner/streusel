import * as core from '@strudel/core';
import * as miniModule from '@strudel/mini';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { trackClock } from './clock';
import { hasTicked, heldCycle, isStarted, seekTo, startFrom } from './transport';

// Strudel's own scheduler on a clock moved by hand: these fields are internals an upgrade could change.
interface Hap {
  value: unknown;
  whole: { begin: { valueOf(): number } };
}
interface Cyclist {
  start(): Promise<void>;
  stop(): void;
  setPattern(pattern: unknown): Promise<void>;
  setCps(cps: number): void;
}
const { mini } = miniModule as unknown as { mini: (code: string) => unknown };
const { Cyclist, pure, saw, stack } = core as unknown as {
  Cyclist: new (options: Record<string, unknown>) => Cyclist;
  pure: (v: unknown) => { slow(n: number): unknown };
  saw: { range(a: number, b: number): { slow(n: number): { segment(n: number): unknown } } };
  stack: (...pats: unknown[]) => unknown;
};
const pattern = () =>
  stack(
    (mini('<a!30 b!30 c!20>') as { fast(n: number): unknown }).fast(1),
    (mini('x*4') as { mask(p: unknown): unknown }).mask(mini('<0!60 1!20>')),
    saw.range(0, 1).slow(30).segment(4),
    pure('once').slow(4),
  );

let now: number;
let tick: () => void;
let events: { cycle: number; value: unknown; time: number }[];
let scheduler: Cyclist;

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  now = 1;
  events = [];
  scheduler = new Cyclist({
    interval: 0.05,
    getTime: () => now,
    onTrigger: (hap: Hap, _deadline: number, _duration: number, _cps: number, time: number) =>
      events.push({ cycle: hap.whole.begin.valueOf(), value: hap.value, time }),
    setInterval: (fn: () => void) => {
      tick = fn;
      return 1;
    },
    clearInterval: () => {
      tick = () => undefined;
    },
  });
  scheduler.setCps(0.5);
  await scheduler.setPattern(pattern());
});
const run = (seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 10); i++) {
    now += 0.1;
    tick();
  }
};
const heard = (from: number, to: number) =>
  events
    .filter((e) => e.cycle >= from && e.cycle < to)
    .map((e) => `${e.cycle.toFixed(4)}:${String(e.value)}`)
    .sort();

describe('transport (#173)', () => {
  it('plays after a seek what it plays on reaching that bar from bar 1', async () => {
    await scheduler.start();
    run(130);
    const reached = heard(58, 62);
    expect(reached.length).toBeGreaterThan(20);
    scheduler.stop();
    events = [];
    await scheduler.start();
    run(2);
    expect(seekTo(scheduler, 58)).toBe(true);
    expect(hasTicked(scheduler)).toBe(false);
    run(12);
    expect(hasTicked(scheduler)).toBe(true);
    expect(heard(58, 62)).toEqual(reached);
    // The clock Keys aligns to (#119) is anchored at the new position.
    const clock = trackClock(
      scheduler,
      {
        currentTime: now,
        getOutputTimestamp: () => ({ contextTime: 0, performanceTime: 0 }),
      } as never,
      1_700_000_000_000,
    )!;
    expect(clock.cycle).toBe(58);
    const first = events.find((e) => e.cycle === 58)!;
    expect(clock.at - 1_700_000_000_000).toBeCloseTo((first.time - now) * 1000, 3);
  });

  it('seeks both ways with no gap or overlap, heard within half a second', async () => {
    await scheduler.start();
    run(4);
    for (const target of [70, 5]) {
      const before = events.length;
      const last = Math.max(...events.map((e) => e.time));
      seekTo(scheduler, target);
      const asked = now;
      run(3);
      const first = events[before]!;
      expect(first.cycle).toBeGreaterThanOrEqual(target);
      const start = first.time - (first.cycle - target) / 0.5;
      expect(start).toBeGreaterThan(last - 1e-6);
      expect(start - asked).toBeLessThan(0.5);
    }
  });

  it('resumes where it paused, however long the pause, missing and repeating nothing', async () => {
    await scheduler.start();
    run(3.3);
    const cycle = heldCycle(scheduler)!;
    const paused = now;
    expect(Math.max(...events.map((e) => e.time)) - paused).toBeLessThan(0.36);
    scheduler.stop();
    expect(isStarted(scheduler)).toBe(false);
    expect(heldCycle(scheduler)).toBeNull();
    now += 60;
    expect(startFrom(scheduler, cycle)).toBe(true);
    await scheduler.start();
    run(6);
    const all = heard(0, 4);
    expect(new Set(all).size).toBe(all.length);
    expect(all.filter((e) => e.endsWith(':a'))).toHaveLength(4);
  });

  it('refuses what it cannot do: wrong state, or fields missing upstream', async () => {
    expect(seekTo(scheduler, 4)).toBe(false);
    await scheduler.start();
    expect(startFrom(scheduler, 4)).toBe(false);
    for (const bad of [null, {}, { started: true, lastEnd: 'x', num_ticks_since_cps_change: 1 }]) {
      expect(seekTo(bad, 4)).toBe(false);
      expect(startFrom(bad, 4)).toBe(false);
      expect(heldCycle(bad)).toBeNull();
      expect(isStarted(bad)).toBe(false);
    }
  });
});
