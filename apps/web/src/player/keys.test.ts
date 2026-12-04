import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  contextTimeToEpoch,
  epochToContextTime,
  METRONOME_TICK_MS,
  KEY_LEAD_SECONDS,
  KeysVoices,
  MAX_HOLD_SECONDS,
  Metronome,
} from './keys';

function fakeParam() {
  return {
    value: 0.8,
    cancelScheduledValues: vi.fn(),
    setValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  };
}
function fakeCtx() {
  const gains: { gain: ReturnType<typeof fakeParam>; disconnect: ReturnType<typeof vi.fn> }[] = [];
  const ctx = {
    currentTime: 1,
    createGain: () => {
      const g = { gain: fakeParam(), connect: vi.fn((n: unknown) => n), disconnect: vi.fn() };
      gains.push(g);
      return g;
    },
  };
  return { ctx: ctx as unknown as BaseAudioContext, gains };
}
function handle() {
  return { node: { connect: vi.fn() }, stop: vi.fn(), nodes: { source: [{ stop: vi.fn() }] } };
}

describe('KeysVoices', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function setup() {
    const { ctx, gains } = fakeCtx();
    const handles: ReturnType<typeof handle>[] = [];
    const triggers: { t: number; value: Record<string, unknown> }[] = [];
    const connectToDestination = vi.fn();
    const voices = new KeysVoices({
      ctx,
      getSound: (name) =>
        name === 'piano'
          ? {
              onTrigger: async (t, value) => {
                triggers.push({ t, value });
                const h = handle();
                handles.push(h);
                return h as never;
              },
            }
          : undefined,
      connectToDestination,
    });
    return { voices, gains, handles, triggers, connectToDestination };
  }

  it('starts a note now with a long hold, routed through its own gain', async () => {
    const { voices, gains, triggers, connectToDestination } = setup();
    expect(await voices.on(0, 'piano', 62)).toBe(true);
    expect(triggers).toEqual([
      { t: 1 + KEY_LEAD_SECONDS, value: { s: 'piano', note: 62, duration: MAX_HOLD_SECONDS } },
    ]);
    expect(connectToDestination).toHaveBeenCalledWith(gains[0]);
    expect(voices.size).toBe(1);
  });

  it('can loop a curated sample for the full live key hold', async () => {
    const { voices, triggers } = setup();
    expect(await voices.on(0, 'piano', 62, { loop: { begin: 0.2, end: 0.3 } })).toBe(true);
    expect(triggers[0]?.value).toEqual({
      s: 'piano',
      note: 62,
      duration: MAX_HOLD_SECONDS,
      loop: true,
      loopBegin: 0.2,
      loopEnd: 0.3,
    });
  });

  it('holds until key-off, then fades and stops every source', async () => {
    const { voices, gains, handles } = setup();
    await voices.on(0, 'piano', 62);
    expect(gains[0]!.gain.setTargetAtTime).not.toHaveBeenCalled();
    voices.off(0);
    expect(gains[0]!.gain.setTargetAtTime).toHaveBeenCalledWith(0, 1, expect.any(Number));
    expect(handles[0]!.stop).toHaveBeenCalled();
    expect(handles[0]!.nodes.source[0]!.stop).toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(gains[0]!.disconnect).toHaveBeenCalled();
    expect(voices.size).toBe(0);
  });

  it('releases a note whose key-off arrived while it was starting', async () => {
    const { voices, gains } = setup();
    const started = voices.on(3, 'piano', 60);
    voices.off(3);
    await started;
    expect(gains[0]!.gain.setTargetAtTime).toHaveBeenCalled();
    expect(voices.size).toBe(0);
  });

  it('a new note on the same voice releases the old one and is not cut short', async () => {
    const { voices, gains } = setup();
    await voices.on(1, 'piano', 60);
    await voices.on(1, 'piano', 64);
    expect(gains[0]!.gain.setTargetAtTime).toHaveBeenCalled();
    expect(gains[1]!.gain.setTargetAtTime).not.toHaveBeenCalled();
    expect(voices.size).toBe(1);
  });

  it('steals the oldest voice beyond 64 and releases a forgotten note after the hold cap', async () => {
    const { voices, gains } = setup();
    for (let v = 0; v < 64; v++) await voices.on(v, 'piano', 60);
    expect(voices.size).toBe(64);
    // Voice ids are 0–63, so 64 held notes is the most there can be: re-using voice 0 replaces it.
    await voices.on(0, 'piano', 61);
    expect(voices.size).toBe(64);
    expect(gains[0]!.gain.setTargetAtTime).toHaveBeenCalled();
    vi.advanceTimersByTime(MAX_HOLD_SECONDS * 1000);
    expect(voices.size).toBe(0);
  });

  it('allOff releases everything, including notes still starting', async () => {
    const { voices } = setup();
    await voices.on(0, 'piano', 60);
    const starting = voices.on(1, 'piano', 62);
    voices.allOff();
    await starting;
    expect(voices.size).toBe(0);
  });

  it('refuses an unknown sound', async () => {
    const { voices } = setup();
    expect(await voices.on(0, 'nope', 60)).toBe(false);
    expect(voices.size).toBe(0);
  });
});

describe('epochToContextTime', () => {
  it('maps through the output timestamp when there is one', () => {
    const ctx = {
      currentTime: 10,
      getOutputTimestamp: () => ({ contextTime: 9.9, performanceTime: performance.now() - 100 }),
    };
    const stampEpoch = performance.timeOrigin + ctx.getOutputTimestamp().performanceTime;
    expect(epochToContextTime(ctx, stampEpoch + 500)).toBeCloseTo(10.4, 2);
  });
  it('falls back to currentTime minus the reported latency', () => {
    const ctx = {
      currentTime: 10,
      getOutputTimestamp: () => ({ contextTime: 0, performanceTime: 0 }),
      baseLatency: 0.01,
      outputLatency: 0.02,
    };
    expect(epochToContextTime(ctx, 2_000, 1_000)).toBeCloseTo(10.97, 5);
  });
});

describe('Metronome', () => {
  function ctx() {
    const oscs: { start: ReturnType<typeof vi.fn>; frequency: { value: number } }[] = [];
    const c = {
      currentTime: 0,
      destination: {},
      getOutputTimestamp: () => ({ contextTime: 0, performanceTime: 0 }),
      createOscillator: () => {
        const o = {
          frequency: { value: 0 },
          connect: (g: unknown) => g,
          start: vi.fn(),
          stop: vi.fn(),
          onended: null,
        };
        oscs.push(o);
        return o;
      },
      createGain: () => ({ gain: fakeParam(), connect: (n: unknown) => n, disconnect: vi.fn() }),
    };
    return { c: c as unknown as AudioContext, oscs };
  }

  it('schedules one click per beat, accenting each bar’s first beat', () => {
    const { c, oscs } = ctx();
    const now = 1_000_000;
    expect(new Metronome(c).start(now + 1000, 120, 8, now)).toBe(true);
    expect(oscs).toHaveLength(8);
    expect(oscs.map((o) => o.start.mock.calls[0]![0])).toEqual([1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5]);
    expect(oscs.map((o) => o.frequency.value > 1500)).toEqual([
      true,
      false,
      false,
      false,
      true,
      false,
      false,
      false,
    ]);
  });

  it('refuses a start time in the past or more than 5 s ahead', () => {
    const { c, oscs } = ctx();
    const m = new Metronome(c);
    expect(m.start(900, 120, 4, 1_000)).toBe(false);
    expect(m.start(7_000, 120, 4, 1_000)).toBe(false);
    expect(oscs).toHaveLength(0);
  });
});

describe('contextTimeToEpoch (#119)', () => {
  it('inverts epochToContextTime with and without an output timestamp', () => {
    const stamped = {
      currentTime: 10,
      getOutputTimestamp: () => ({ contextTime: 9.9, performanceTime: performance.now() - 100 }),
    };
    const epoch = performance.timeOrigin + performance.now() + 750;
    expect(contextTimeToEpoch(stamped, epochToContextTime(stamped, epoch))).toBeCloseTo(epoch, 0);
    const plain = {
      currentTime: 10,
      getOutputTimestamp: () => ({ contextTime: 0, performanceTime: 0 }),
      outputLatency: 0.02,
    };
    expect(contextTimeToEpoch(plain, epochToContextTime(plain, 2_000, 1_000), 1_000)).toBeCloseTo(
      2_000,
      6,
    );
  });
});

describe('Metronome, continuous (#119)', () => {
  function ctx() {
    const starts: number[] = [];
    const oscs: { stop: ReturnType<typeof vi.fn> }[] = [];
    const c = {
      currentTime: 0,
      destination: {},
      getOutputTimestamp: () => ({ contextTime: 0, performanceTime: 0 }),
      createOscillator: () => {
        const o = {
          frequency: { value: 0 },
          connect: (g: unknown) => g,
          start: (t: number) => starts.push(t),
          stop: vi.fn(),
          onended: null,
        };
        oscs.push(o);
        return o;
      },
      createGain: () => ({ gain: fakeParam(), connect: (n: unknown) => n, disconnect: vi.fn() }),
    };
    return { c, starts, oscs };
  }

  it('clicks on every beat for as long as it runs, past the bounded 36, until stopped', () => {
    vi.useFakeTimers();
    try {
      const { c, starts } = ctx();
      const m = new Metronome(c as unknown as AudioContext);
      const now = 1_000_000;
      // 240 BPM: a beat every 0.25 s, the first at 0.1 s.
      expect(m.start(now + 100, 240, undefined, now)).toBe(true);
      expect(m.running).toBe(true);
      for (let i = 0; i < 120; i++) {
        c.currentTime += METRONOME_TICK_MS / 1000;
        vi.advanceTimersByTime(METRONOME_TICK_MS);
      }
      // 12 s of ticks schedule beats up to 12.2 s: 0.1 + 0.25 k ≤ 12.2 → 49 clicks, each once.
      expect(starts).toHaveLength(49);
      expect(new Set(starts.map((t) => t.toFixed(6))).size).toBe(49);
      expect(starts[48]).toBeCloseTo(12.1, 6);
      m.stop();
      expect(m.running).toBe(false);
      c.currentTime += 1;
      vi.advanceTimersByTime(1000);
      expect(starts).toHaveLength(49);
    } finally {
      vi.useRealTimers();
    }
  });

  it('skips beats a late tick missed instead of bunching them', () => {
    vi.useFakeTimers();
    try {
      const { c, starts } = ctx();
      const m = new Metronome(c as unknown as AudioContext);
      expect(m.start(1_000_000, 120, undefined, 1_000_000)).toBe(true);
      const before = starts.length;
      // The page stalls for 2 s: beats at 0.5–2.0 s have passed.
      c.currentTime = 2.05;
      vi.advanceTimersByTime(METRONOME_TICK_MS);
      expect(starts.slice(before).every((t) => t >= 2.03)).toBe(true);
      m.stop();
    } finally {
      vi.useRealTimers();
    }
  });
});
