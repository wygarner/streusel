import * as core from '@strudel/core';
import * as miniModule from '@strudel/mini';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { songCycle } from '../protocol/loop';
import { trackClock } from './clock';
import { bounded, looped, setLoop, setUntil } from './loop';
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
  setLoop(null);
  await scheduler.setPattern(looped(pattern() as core.Pattern));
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

describe('an audition played once (#219)', () => {
  it('starts nothing at or after until, whatever the loop', () => {
    setLoop({ start: 0, end: 1 });
    const p = bounded(looped(mini('a b') as core.Pattern)) as unknown as {
      queryArc(b: number, e: number): Hap[];
    };
    const list = (b: number, e: number) =>
      p.queryArc(b, e).map((h) => `${h.whole.begin.valueOf()}${String(h.value)}`);
    setUntil(1);
    expect(list(0, 3)).toEqual(['0a', '0.5b']);
    // Looping again from the middle of the second pass: that pass ends at 2.
    setUntil(2);
    expect(list(1.5, 3)).toEqual(['1.5b']);
    setUntil(null);
    expect(list(0, 2)).toEqual(['0a', '0.5b', '1a', '1.5b']);
    setLoop(null);
  });

  it('on the real scheduler, one pass of a one-bar loop is heard and no more', async () => {
    setLoop({ start: 0, end: 1 });
    setUntil(1);
    await scheduler.setPattern(bounded(looped(mini('a b c d') as core.Pattern)));
    startFrom(scheduler, 0);
    await scheduler.start();
    run(10);
    expect(events.map((e) => String(e.value))).toEqual(['a', 'b', 'c', 'd']);
    setUntil(null);
    setLoop(null);
  });
});

describe('looping a section', () => {
  const LOOP = { start: 58, end: 62 };

  it('repeats exactly, in time, with the song’s own content', async () => {
    await scheduler.start();
    run(130);
    const reached = heard(58, 62);
    scheduler.stop();
    events = [];
    setLoop(LOOP);
    startFrom(scheduler, 58);
    await scheduler.start();
    run(30);
    const pass = (n: number) =>
      events
        .filter((e) => e.cycle >= 58 + 4 * n && e.cycle < 62 + 4 * n)
        .map((e) => `${(e.cycle - 4 * n).toFixed(4)}:${String(e.value)}`)
        .sort();
    for (const n of [0, 1, 2]) expect(pass(n)).toEqual(reached);
    // One bar is 2 s: every event is heard when the steady clock says.
    const zero = events[0]!.time - events[0]!.cycle * 2;
    for (const e of events) expect(e.time - e.cycle * 2).toBeCloseTo(zero, 3);
    expect(songCycle(heldCycle(scheduler)!, LOOP)).toBeGreaterThanOrEqual(58);
    expect(songCycle(heldCycle(scheduler)!, LOOP)).toBeLessThan(62);
  });

  it('a one-bar loop, and a query over several passes, split correctly', () => {
    setLoop({ start: 2, end: 3 });
    const p = looped(mini('<a b c d>') as core.Pattern) as unknown as {
      queryArc(b: number, e: number, controls?: object): Hap[];
    };
    const list = (b: number, e: number) =>
      p
        .queryArc(b, e)
        .map((h) => `${h.whole.begin.valueOf()}${String(h.value)}`)
        .sort();
    expect(list(0, 6)).toEqual(['0a', '1b', '2c', '3c', '4c', '5c']);
    expect(list(4, 5)).toEqual(['4c']);
    setLoop(null);
    expect(list(0, 5)).toEqual(['0a', '1b', '2c', '3d', '4a']);
  });

  it('collects visual painters once, however many passes a query covers', () => {
    const painters: unknown[] = [];
    const source = new (
      core.Pattern as unknown as new (
        q: (s: { controls: { painters: unknown[] } }) => unknown[],
      ) => core.Pattern
    )((s) => {
      s.controls.painters.push('p');
      return [];
    });
    setLoop({ start: 0, end: 1 });
    (looped(source) as unknown as { queryArc(b: number, e: number, c: object): unknown }).queryArc(
      0,
      4,
      { painters },
    );
    expect(painters).toEqual(['p']);
  });
});
