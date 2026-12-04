import { MAX_CLIP_BARS } from '@streusel/pattern-gen';
import { describe, expect, it, vi } from 'vitest';
import {
  MAX_CLOCK_CPS,
  MAX_CLOCK_CYCLE,
  MAX_HIGHLIGHTS,
  MAX_TAKE_STEPS,
  ParentToPlayer,
  PlayerToParent,
  readFromParent,
  readFromPlayer,
  sendToPlayer,
  truncate,
} from './player';

describe('player protocol', () => {
  it('sendToPlayer refuses anything that is not a typed parent message', () => {
    const target = { postMessage: vi.fn() } as unknown as Window;
    expect(() =>
      sendToPlayer(target, { v: 1, type: 'evaluate', id: 'e1', code: 'x', key: 'sk' } as never),
    ).not.toThrow();
    // Unknown keys are stripped, so nothing extra can ride along.
    expect((target.postMessage as ReturnType<typeof vi.fn>).mock.calls[0]![0]).toEqual({
      v: 1,
      type: 'evaluate',
      id: 'e1',
      code: 'x',
    });
    expect(() => sendToPlayer(target, { v: 1, type: 'secret' } as never)).toThrow();
  });

  it('readFromPlayer needs the player window, the opaque origin and a valid shape', () => {
    const player = {} as Window;
    const ev = (data: unknown, source: unknown, origin = 'null') =>
      ({ data, source, origin }) as MessageEvent;
    expect(readFromPlayer(ev({ v: 1, type: 'ready' }, player), player)).toEqual({
      v: 1,
      type: 'ready',
    });
    expect(readFromPlayer(ev({ v: 1, type: 'ready' }, {}), player)).toBeNull();
    expect(
      readFromPlayer(ev({ v: 1, type: 'ready' }, player, 'http://localhost'), player),
    ).toBeNull();
    expect(readFromPlayer(ev({ v: 1, type: 'nope' }, player), player)).toBeNull();
    expect(readFromPlayer(ev({ v: 1, type: 'ready' }, player), null)).toBeNull();
  });

  it('readFromParent accepts only the embedding parent', () => {
    const parent = {} as Window;
    const msg = { v: 1, type: 'stop' };
    expect(readFromParent({ data: msg, source: parent } as MessageEvent, parent)).toEqual(msg);
    expect(readFromParent({ data: msg, source: {} } as MessageEvent, parent)).toBeNull();
  });

  it('accepts preview and bounded catalog messages', () => {
    expect(
      ParentToPlayer.parse({ v: 1, type: 'preview', id: 'p1', group: 'piano', name: 'piano' }),
    ).toMatchObject({ type: 'preview' });
    const catalog = {
      v: 1,
      type: 'catalog',
      groups: [
        {
          id: 'drum-machines',
          status: 'ok',
          entries: [{ name: 'RolandTR808', variants: 2, drums: ['bd', 'sd'] }],
        },
      ],
    };
    expect(PlayerToParent.parse(catalog)).toEqual(catalog);
  });

  it('rejects invalid names and catalog size violations', () => {
    expect(
      ParentToPlayer.safeParse({
        v: 1,
        type: 'preview',
        id: 'p1',
        group: 'piano',
        name: 'a");fetch("x',
      }).success,
    ).toBe(false);
    expect(
      PlayerToParent.safeParse({
        v: 1,
        type: 'catalog',
        groups: Array.from({ length: 17 }, () => ({ id: 'piano', status: 'ok', entries: [] })),
      }).success,
    ).toBe(false);
    expect(
      PlayerToParent.safeParse({
        v: 1,
        type: 'catalog',
        groups: [{ id: 'piano', status: 'ok', entries: [{ name: 'piano', variants: 1001 }] }],
      }).success,
    ).toBe(false);
  });

  it('accepts stopped with and without an id', () => {
    expect(PlayerToParent.safeParse({ v: 1, type: 'stopped' }).success).toBe(true);
    expect(PlayerToParent.safeParse({ v: 1, type: 'stopped', id: 'p1' }).success).toBe(true);
  });

  it('rejects a catalog from a foreign window', () => {
    const player = {} as Window;
    const event = {
      data: { v: 1, type: 'catalog', groups: [] },
      source: {},
      origin: 'null',
    } as MessageEvent;
    expect(readFromPlayer(event, player)).toBeNull();
  });

  it('accepts slider messages and playing with a visual flag', () => {
    const spec = { sliderId: 'slider_42', from: 42, to: 45, value: 0.8, min: 0, max: 1 };
    expect(
      PlayerToParent.safeParse({ v: 1, type: 'sliders', id: 'e1', sliders: [spec] }).success,
    ).toBe(true);
    expect(
      PlayerToParent.safeParse({
        v: 1,
        type: 'sliders',
        id: 'e1',
        sliders: [{ ...spec, step: 0.5 }],
      }).success,
    ).toBe(true);
    expect(
      PlayerToParent.safeParse({ v: 1, type: 'playing', id: 'e1', visual: true }).success,
    ).toBe(true);
    expect(
      ParentToPlayer.safeParse({ v: 1, type: 'slider', sliderId: 'slider_42', value: 0.5 }).success,
    ).toBe(true);
  });

  it('rejects slider ids, ranges and numbers that are out of bounds', () => {
    const spec = { sliderId: 'slider_42', from: 42, to: 45, value: 0.8, min: 0, max: 1 };
    const bad = [
      { ...spec, sliderId: 'slider_x' },
      { ...spec, sliderId: 'slider_12345678' },
      { ...spec, sliderId: '<img src=x>' },
      { ...spec, from: 45, to: 42 },
      { ...spec, to: 2_000_000 },
      { ...spec, min: 1, max: 0 },
      { ...spec, value: Number.NaN },
      { ...spec, max: Number.POSITIVE_INFINITY },
      { ...spec, step: 0 },
    ];
    for (const s of bad)
      expect(
        PlayerToParent.safeParse({ v: 1, type: 'sliders', id: 'e1', sliders: [s] }).success,
      ).toBe(false);
    const many = Array.from({ length: 65 }, (_, i) => ({ ...spec, sliderId: `slider_${i}` }));
    expect(
      PlayerToParent.safeParse({ v: 1, type: 'sliders', id: 'e1', sliders: many }).success,
    ).toBe(false);
    expect(
      ParentToPlayer.safeParse({ v: 1, type: 'slider', sliderId: 'slider_1', value: Infinity })
        .success,
    ).toBe(false);
    expect(
      ParentToPlayer.safeParse({ v: 1, type: 'slider', sliderId: 'slider_1', value: 1, code: 'x' })
        .data,
    ).toEqual({ v: 1, type: 'slider', sliderId: 'slider_1', value: 1 });
  });

  it('accepts highlight ranges only as bounded integer pairs, at most MAX_HIGHLIGHTS', () => {
    const msg = (ranges: unknown) => ({ v: 1, type: 'highlight', id: 'e1', ranges });
    expect(
      PlayerToParent.safeParse(
        msg([
          [0, 2],
          [5, 9],
        ]),
      ).success,
    ).toBe(true);
    expect(PlayerToParent.safeParse(msg([])).success).toBe(true);
    for (const bad of [
      [[2, 2]],
      [[3, 1]],
      [[-1, 2]],
      [[0, 2_000_000]],
      [[0.5, 2]],
      [[0, 2, 3]],
      [['0', '2']],
      [{ from: 0, to: 2 }],
      'nope',
    ])
      expect(PlayerToParent.safeParse(msg(bad)).success).toBe(false);
    const many = Array.from({ length: MAX_HIGHLIGHTS + 1 }, (_, i) => [i, i + 1]);
    expect(PlayerToParent.safeParse(msg(many)).success).toBe(false);
    // No code text can ride along.
    expect(PlayerToParent.parse({ ...msg([[0, 1]]), code: 'x' })).toEqual(msg([[0, 1]]));
  });

  it('truncates long error text', () => {
    expect(truncate('a'.repeat(600))).toHaveLength(500);
  });
});

describe('Keys messages (#100)', () => {
  const ok = (m: unknown) => ParentToPlayer.safeParse(m).success;
  const take = (over: Record<string, unknown> = {}) => ({
    v: 1,
    type: 'take',
    id: 'k3',
    group: 'piano',
    name: 'piano',
    bpm: 120,
    grid: '1/4',
    bars: 1,
    root: 'D',
    scale: 'minor',
    steps: [[{ midi: 62, len: 2 }], [], [{ midi: 65, len: 1 }], []],
    ...over,
  });

  it('accepts key-on, key-off, keys-load and metronome within bounds', () => {
    expect(ok({ v: 1, type: 'key-on', voice: 0, group: 'gm', name: 'gm_epiano1', midi: 60 })).toBe(
      true,
    );
    expect(ok({ v: 1, type: 'key-off', voice: 63 })).toBe(true);
    expect(ok({ v: 1, type: 'keys-load', id: 'k1', group: 'synths', name: 'sawtooth' })).toBe(true);
    expect(ok({ v: 1, type: 'metronome', id: 'k2', startAt: 1.7e12, bpm: 120, beats: 36 })).toBe(
      true,
    );
    expect(PlayerToParent.safeParse({ v: 1, type: 'loaded', id: 'k1' }).success).toBe(true);
    expect(
      ok({ v: 1, type: 'key-on', voice: 1, group: 'dirt-samples', name: 'jvbass', midi: 36 }),
    ).toBe(true);
    expect(ok({ v: 1, type: 'keys-load', id: 'k4', group: 'dirt-samples', name: 'jvbass' })).toBe(
      true,
    );
  });

  it('rejects drum groups, out-of-range numbers and non-Keys ids', () => {
    expect(
      ok({ v: 1, type: 'key-on', voice: 0, group: 'drum-machines', name: 'bd', midi: 60 }),
    ).toBe(false);
    expect(ok({ v: 1, type: 'key-on', voice: 64, group: 'piano', name: 'piano', midi: 60 })).toBe(
      false,
    );
    expect(ok({ v: 1, type: 'key-on', voice: 0, group: 'piano', name: 'piano', midi: 128 })).toBe(
      false,
    );
    expect(ok({ v: 1, type: 'key-on', voice: 0.5, group: 'piano', name: 'piano', midi: 60 })).toBe(
      false,
    );
    expect(ok({ v: 1, type: 'key-on', voice: 0, group: 'piano', name: 'pi"ano', midi: 60 })).toBe(
      false,
    );
    expect(ok({ v: 1, type: 'keys-load', id: 'p1', group: 'piano', name: 'piano' })).toBe(false);
    expect(ok({ v: 1, type: 'metronome', id: 'k2', startAt: 1, bpm: 300, beats: 4 })).toBe(false);
    expect(ok({ v: 1, type: 'metronome', id: 'k2', startAt: 1, bpm: 120, beats: 37 })).toBe(false);
    expect(
      ok({ v: 1, type: 'key-on', voice: 0, group: 'dirt-samples', name: 'casio', midi: 60 }),
    ).toBe(false);
    expect(ok({ v: 1, type: 'keys-load', id: 'k3', group: 'dirt-samples', name: 'casio' })).toBe(
      false,
    );
  });

  it('accepts a take only with a consistent shape', () => {
    expect(ok(take())).toBe(true);
    expect(ok(take({ steps: [[], [], []] }))).toBe(false); // 3 steps for one 1/4 bar
    expect(ok(take({ bars: 3 }))).toBe(false);
    expect(ok(take({ steps: [[], [], [], [{ midi: 60, len: 2 }]] }))).toBe(false); // past the end
    expect(ok(take({ scale: 'hungarian' }))).toBe(false);
    expect(ok(take({ group: 'mridangam' }))).toBe(false);
    expect(ok(take({ group: 'dirt-samples', name: 'jvbass' }))).toBe(true);
    expect(ok(take({ group: 'dirt-samples', name: 'casio' }))).toBe(false);
    expect(ok(take({ code: 'evil()' }))).toBe(true); // unknown keys are stripped
    expect(ParentToPlayer.parse(take({ code: 'evil()' }))).not.toHaveProperty('code');
  });
});

describe('Keys clip messages (#119)', () => {
  const ok = (m: unknown) => ParentToPlayer.safeParse(m).success;
  const fromPlayer = (m: unknown) => PlayerToParent.safeParse(m).success;
  /** A take of `bars` quarter-note bars with one note. */
  const take = (bars: number, over: Record<string, unknown> = {}) => ({
    v: 1,
    type: 'take',
    id: 'k3',
    group: 'piano',
    name: 'piano',
    bpm: 120,
    grid: '1/4',
    bars,
    root: 'C',
    scale: 'major',
    steps: Array.from({ length: bars * 4 }, (_, i) => (i === 0 ? [{ midi: 60, len: 1 }] : [])),
    ...over,
  });

  it('accepts clips of 1 to MAX_CLIP_BARS whole bars, up to MAX_TAKE_STEPS steps', () => {
    expect(MAX_CLIP_BARS).toBe(32);
    expect(MAX_TAKE_STEPS).toBe(768);
    for (const bars of [1, 3, 5, 17, 32]) expect(ok(take(bars))).toBe(true);
    expect(ok(take(0))).toBe(false);
    expect(ok(take(33))).toBe(false);
    expect(ok({ ...take(2), bars: 1.5 })).toBe(false);
    const finest = {
      ...take(32),
      grid: '1/16t',
      steps: Array.from({ length: 768 }, () => []),
    };
    expect(ok(finest)).toBe(true);
  });

  it('accepts from and loop, with from inside the take', () => {
    expect(ok(take(2, { from: 0, loop: true }))).toBe(true);
    expect(ok(take(2, { from: 7, loop: false }))).toBe(true);
    expect(ok(take(2, { from: 8 }))).toBe(false); // 8 steps: 0–7
    expect(ok(take(2, { from: -1 }))).toBe(false);
    expect(ok(take(2, { from: 1.5 }))).toBe(false);
    expect(ok(take(2, { loop: 'yes' }))).toBe(false);
  });

  it('accepts a continuous metronome and metronome-off', () => {
    expect(ok({ v: 1, type: 'metronome', id: 'k2', startAt: 1.7e12, bpm: 120 })).toBe(true);
    expect(ok({ v: 1, type: 'metronome', id: 'k2', startAt: 1.7e12, bpm: 120, beats: 0 })).toBe(
      false,
    );
    expect(ok({ v: 1, type: 'metronome', id: 'k2', startAt: Number.NaN, bpm: 120 })).toBe(false);
    expect(ok({ v: 1, type: 'metronome-off' })).toBe(true);
    expect(ParentToPlayer.parse({ v: 1, type: 'metronome-off', extra: 1 })).toEqual({
      v: 1,
      type: 'metronome-off',
    });
  });

  it('accepts playing with an epoch start, and a bounded numbers-only clock', () => {
    expect(fromPlayer({ v: 1, type: 'playing', id: 'k3', at: 1.7e12 })).toBe(true);
    expect(fromPlayer({ v: 1, type: 'playing', id: 'k3', at: -1 })).toBe(false);
    const clock = { v: 1, type: 'clock', id: 'e1', at: 1.7e12, cycle: 12.5, cps: 0.5 };
    expect(fromPlayer(clock)).toBe(true);
    expect(fromPlayer({ ...clock, cycle: -1 })).toBe(false);
    expect(fromPlayer({ ...clock, cycle: MAX_CLOCK_CYCLE + 1 })).toBe(false);
    expect(fromPlayer({ ...clock, cps: 0 })).toBe(false);
    expect(fromPlayer({ ...clock, cps: MAX_CLOCK_CPS + 1 })).toBe(false);
    expect(fromPlayer({ ...clock, at: Number.NaN })).toBe(false);
    expect(fromPlayer({ ...clock, cps: Number.POSITIVE_INFINITY })).toBe(false);
    expect(fromPlayer({ ...clock, cycle: '3' })).toBe(false);
    expect(PlayerToParent.parse({ ...clock, code: 'evil()' })).not.toHaveProperty('code');
  });
});

describe('transport messages (#173)', () => {
  const ok = (m: object) => ParentToPlayer.safeParse({ v: 1, ...m }).success;
  it('bounds cycles', () => {
    expect(ok({ type: 'pause' })).toBe(true);
    expect(ok({ type: 'seek', cycle: 60, loop: null })).toBe(true);
    expect(ok({ type: 'evaluate', id: 'e1', code: '', from: 1.5 })).toBe(true);
    for (const cycle of [-1, NaN, Infinity, MAX_CLOCK_CYCLE + 1, '4']) {
      expect(ok({ type: 'seek', cycle, loop: null })).toBe(false);
      expect(ok({ type: 'evaluate', id: 'e1', code: '', from: cycle })).toBe(false);
      expect(PlayerToParent.safeParse({ v: 1, type: 'paused', id: 'e1', cycle }).success).toBe(
        false,
      );
    }
    expect(PlayerToParent.safeParse({ v: 1, type: 'paused', id: 'e1', cycle: 2.5 }).success).toBe(
      true,
    );
  });
  it('bounds until (#219), on evaluate and on loop, where null clears it', () => {
    expect(ok({ type: 'evaluate', id: 'e1', code: '', from: 0.5, until: 1 })).toBe(true);
    expect(ok({ type: 'loop', loop: { start: 0, end: 1 }, until: 3 })).toBe(true);
    expect(ok({ type: 'loop', loop: { start: 0, end: 1 }, until: null })).toBe(true);
    expect(ok({ type: 'loop', loop: null })).toBe(true);
    expect(ok({ type: 'evaluate', id: 'e1', code: '', until: null })).toBe(false);
    for (const until of [-1, NaN, Infinity, MAX_CLOCK_CYCLE + 1, '1']) {
      expect(ok({ type: 'evaluate', id: 'e1', code: '', until })).toBe(false);
      expect(ok({ type: 'loop', loop: null, until })).toBe(false);
    }
  });
  it('bounds loops', () => {
    for (const type of ['loop', 'seek'] as const) {
      const send = (loop: unknown) => ok({ type, loop, cycle: 0 });
      expect(send(null)).toBe(true);
      expect(send({ start: 60, end: 80 })).toBe(true);
      for (const bad of [
        undefined,
        { start: 4, end: 4 },
        { start: 8, end: 4 },
        { start: -1, end: 4 },
        { start: 0.5, end: 4 },
        { start: 0, end: MAX_CLOCK_CYCLE + 1 },
      ])
        expect(send(bad)).toBe(false);
    }
  });
});
