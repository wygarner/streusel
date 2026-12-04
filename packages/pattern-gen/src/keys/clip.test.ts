import { noteToMidi } from '@strudel/core';
import { describe, expect, it } from 'vitest';
import { evaluateHeadless } from '../headless.js';
import {
  barLineAtOrBefore,
  clipLength,
  clipView,
  clockBpm,
  initialClip,
  MAX_CLIP_BARS,
  MAX_CLIP_STEPS,
  moveEnd,
  moveStart,
  quantizeClip,
  resnap,
  snapEnd,
  stepMs,
  takePlaybackCode,
  type CapturedEvent,
  type TrackClock,
} from './clip.js';
import { barMs, GRID_STEPS, GRIDS, type Grid, type KeyEvent, type Take } from './quantize.js';
import { takeCode, takeCodeSpans } from './take-code.js';

const T0 = 1_000_000;
const CODE = { sound: 'piano', bpm: 120, root: 'C', scale: 'major' } as const;

/** Events in step units from `T0` on a grid at `bpm`. */
function grid(g: Grid, bpm = 120) {
  const step = stepMs(bpm, g);
  return {
    step,
    t: (steps: number) => T0 + steps * step,
    ev: (midi: number, on: number, off: number | null): KeyEvent => ({
      midi,
      on: T0 + on * step,
      off: off === null ? null : T0 + off * step,
    }),
  };
}

const summary = (take: Take) =>
  take.steps.flatMap((slot, step) => slot.map((n) => [step, n.midi, n.len]));

describe('quantizeClip (#119)', () => {
  for (const g of GRIDS) {
    const per = GRID_STEPS[g];
    it(`measures from the start boundary, cuts at the end and pads to whole bars on ${g}`, () => {
      const { t, ev } = grid(g);
      const take = quantizeClip(
        [
          ev(59, -0.4, 1), // half a step early: on the downbeat
          ev(58, -0.6, 1), // earlier: left out
          ev(60, 2, per + 5), // held past the end: cut there
          ev(62, per + 2.6, per + 2.8), // snaps to the end boundary: left out
          ev(64, per + 4, per + 5), // after the end: left out
        ],
        { bpm: 120, grid: g, startAt: t(0), endAt: t(per + 3) },
      );
      expect(take.bars).toBe(2);
      expect(take.steps).toHaveLength(2 * per);
      expect(summary(take)).toEqual([
        [0, 59, 1],
        [2, 60, per + 1],
      ]);
    });
  }

  it('rounds the end boundary to the nearest step, at least one step', () => {
    const { step } = grid('1/16');
    expect(clipLength({ bpm: 120, grid: '1/16', startAt: T0, endAt: T0 + 2.4 * step })).toBe(2);
    expect(clipLength({ bpm: 120, grid: '1/16', startAt: T0, endAt: T0 + 0.1 * step })).toBe(1);
    expect(snapEnd(T0, T0 + 2.6 * step, 120, '1/16')).toBe(T0 + 3 * step);
  });

  it('holds 30 seconds at 240 BPM in at most MAX_CLIP_BARS bars', () => {
    expect(MAX_CLIP_BARS).toBe(32);
    expect(MAX_CLIP_STEPS).toBe(32 * 24);
    const { ev } = grid('1/16t', 240);
    const per = GRID_STEPS['1/16t'];
    const events = Array.from({ length: 30 }, (_, i) => ev(60 + (i % 12), i * per, i * per + 1));
    const take = quantizeClip(events, {
      bpm: 240,
      grid: '1/16t',
      startAt: T0,
      endAt: T0 + 30_000,
    });
    expect(take.bars).toBe(30);
    expect(summary(take)).toHaveLength(30);
    // Longer than the limit is capped, never more steps than the protocol allows.
    const huge = quantizeClip(events, { bpm: 240, grid: '1/16t', startAt: T0, endAt: T0 + 60_000 });
    expect(huge.steps.length).toBeLessThanOrEqual(MAX_CLIP_STEPS);
  });
});

describe('clip handles (#119)', () => {
  const opts = { bpm: 120, grid: '1/16' as const };
  const { step, t } = grid('1/16');
  const limits = { min: t(-8), max: t(40) };

  it('moves each boundary one step at a time and never crosses or leaves the limits', () => {
    let b = { startAt: t(0), endAt: t(4) };
    b = moveStart(b, 1, opts, limits);
    expect(b).toEqual({ startAt: t(1), endAt: t(4) });
    b = moveEnd(b, -2, opts, limits);
    expect(b).toEqual({ startAt: t(1), endAt: t(2) });
    // At least one step: neither handle can close the gap.
    expect(moveEnd(b, -1, opts, limits)).toBe(b);
    expect(moveStart(b, 1, opts, limits)).toBe(b);
    // Not past the snapshot.
    expect(moveStart({ startAt: t(-8), endAt: t(4) }, -1, opts, limits).startAt).toBe(t(-8));
    expect(moveEnd({ startAt: t(0), endAt: t(40) }, 1, opts, limits).endAt).toBe(t(40));
    expect(step).toBeGreaterThan(0);
  });

  it('keeps both handles’ times when the tempo or grid changes, re-snapping the end', () => {
    const b = { startAt: t(0), endAt: t(5) }; // 5 sixteenths at 120 BPM = 625 ms
    const eighths = resnap(b, 120, '1/8'); // 2.5 eighths → 3
    expect(eighths.startAt).toBe(b.startAt);
    expect(eighths.endAt).toBe(T0 + 3 * stepMs(120, '1/8'));
    const slower = resnap(b, 60, '1/16'); // 625 ms of 250 ms steps → 3 (2.5 rounds up)
    expect(slower.endAt).toBe(T0 + 3 * stepMs(60, '1/16'));
  });
});

describe('clipView (#119)', () => {
  const noteTokens = (code: string, spans: { start: number; end: number; rest: boolean }[]) =>
    spans.filter((s) => !s.rest).map((s) => code.slice(s.start, s.end));

  for (const g of GRIDS) {
    it(`shows the snapshot with exactly the clip’s notes inside the boundaries on ${g}`, () => {
      const per = GRID_STEPS[g];
      const { t, ev } = grid(g);
      const events = [
        ev(55, -per - 2, -per), // before the start, in the bar before
        ev(57, -1, 3), // held over the start: cut there in the view, outside the clip
        ev(60, 0, 2),
        ev(62, 0, 2),
        ev(64, 3, per + 6), // held past the end
        ev(65, per + 7, per + 8), // after the end
      ];
      const opts = { bpm: 120, grid: g, startAt: t(0), endAt: t(per + 4) };
      const view = clipView(events, { ...opts, from: t(-per - 3), to: t(per + 9) }, CODE)!;
      expect(view.stepsBefore).toBe(2 * per);
      expect(view.length).toBe(per + 4);

      const inside = view.spans.filter((s) => s.inside);
      const clip = quantizeClip(events, opts);
      const insert = takeCodeSpans(clip, CODE)!;
      const clipNotes = insert.spans.filter((s) => !s.rest && s.step < view.length);
      // The same note and chord tokens, on the same steps.
      expect(noteTokens(view.code, inside)).toEqual(noteTokens(insert.code, clipNotes));
      expect(inside.filter((s) => !s.rest).map((s) => [s.step, s.len])).toEqual(
        clipNotes.map((s) => [s.step, s.len]),
      );
      // Inside tokens cover the clip's steps exactly, and no token straddles a boundary.
      expect(inside.reduce((n, s) => n + s.len, 0)).toBe(view.length);
      for (const s of view.spans) {
        const straddlesStart = s.step < 0 && s.step + s.len > 0;
        const straddlesEnd = s.step < view.length && s.step + s.len > view.length;
        expect(straddlesStart || straddlesEnd).toBe(false);
      }
      // Outside notes are shown, dimmed.
      expect(view.spans.some((s) => !s.inside && !s.rest)).toBe(true);
      // Spans point at the code.
      for (const s of view.spans)
        expect(view.code.slice(s.start, s.end).length).toBe(s.end - s.start);
      expect(view.code.startsWith('note(')).toBe(true);
    });
  }

  it('returns null for a snapshot with no notes', () => {
    expect(
      clipView(
        [],
        { bpm: 120, grid: '1/16', startAt: T0, endAt: T0 + 500, from: T0, to: T0 + 500 },
        CODE,
      ),
    ).toBeNull();
  });
});

describe('takeCodeSpans', () => {
  it('matches takeCode exactly and locates every token', () => {
    const { ev } = grid('1/8');
    const clip = quantizeClip(
      [ev(62, 0, 1), ev(65, 2, 3), ev(69, 3, 5), ev(60, 8, 12), ev(64, 8, 12)],
      {
        bpm: 120,
        grid: '1/8',
        startAt: T0,
        endAt: T0 + 16 * stepMs(120, '1/8'),
      },
    );
    const written = takeCodeSpans(clip, CODE)!;
    expect(written.code).toBe(takeCode(clip, CODE));
    expect(written.spans.map((s) => written.code.slice(s.start, s.end))).toEqual([
      'd4',
      '~',
      'f4',
      'a4@2',
      '~@3',
      '[c4, e4]@4',
      '~@4',
    ]);
  });
});

describe('track alignment (#119)', () => {
  // A track at 120 BPM (0.5 cps): cycle 10 was heard at T0.
  const clock: TrackClock = { at: T0, cycle: 10, cps: 0.5 };

  it('finds the bar line at or before a time', () => {
    expect(barLineAtOrBefore(T0, clock)).toBe(T0);
    expect(barLineAtOrBefore(T0 + 1999, clock)).toBe(T0);
    expect(barLineAtOrBefore(T0 + 2000, clock)).toBe(T0 + 2000);
    expect(barLineAtOrBefore(T0 + 2500, { ...clock, cycle: 10.25 })).toBe(T0 + 1500);
  });

  it('reads the tempo, and refuses one Keys can’t use', () => {
    expect(clockBpm(clock)).toBe(120);
    expect(clockBpm({ ...clock, cps: 0.1 })).toBeNull();
    expect(clockBpm({ ...clock, cps: 2 })).toBeNull();
    expect(clockBpm({ ...clock, cps: 99.9999999 / 240 })).toBe(100);
  });

  const captured = (on: number, off: number, c: TrackClock | null): CapturedEvent => ({
    midi: 60,
    on,
    off,
    clock: c,
  });

  it('starts on the track’s bar line, keeping a pickup where it was played', () => {
    // A pickup on beat 4 of the bar that started at T0.
    const clip = initialClip(
      [captured(T0 + 1500, T0 + 1700, clock), captured(T0 + 2000, T0 + 2400, clock)],
      { fallbackBpm: 90, grid: '1/16', snapshotAt: T0 + 5000 },
    )!;
    expect(clip).toMatchObject({ startAt: T0, bpm: 120, aligned: true });
    expect(clip.endAt).toBe(snapEnd(T0, T0 + 2400, 120, '1/16'));
  });

  it('counts a first note up to half a step early as on the next bar line', () => {
    const half = stepMs(120, '1/16') / 2;
    const clip = initialClip([captured(T0 + 2000 - half + 1, T0 + 2300, clock)], {
      fallbackBpm: 90,
      grid: '1/16',
      snapshotAt: T0 + 5000,
    })!;
    expect(clip.startAt).toBe(T0 + 2000);
  });

  it('falls back to the first note and the file tempo without a usable clock', () => {
    const lone = initialClip([captured(T0 + 700, T0 + 900, null)], {
      fallbackBpm: 90,
      grid: '1/8',
      snapshotAt: T0 + 5000,
    })!;
    expect(lone).toMatchObject({ startAt: T0 + 700, bpm: 90, aligned: false });
    const tooFast = initialClip([captured(T0 + 700, T0 + 900, { ...clock, cps: 5 })], {
      fallbackBpm: 90,
      grid: '1/8',
      snapshotAt: T0 + 5000,
    })!;
    expect(tooFast.aligned).toBe(false);
    // A still-held note ends at the snapshot.
    const held = initialClip([{ midi: 60, on: T0, off: null, clock: null }], {
      fallbackBpm: 120,
      grid: '1/4',
      snapshotAt: T0 + barMs(120),
    })!;
    expect(held.endAt).toBe(T0 + barMs(120));
    expect(initialClip([], { fallbackBpm: 120, grid: '1/4', snapshotAt: T0 })).toBeNull();
  });
});

describe('takePlaybackCode (#119)', () => {
  const midiOf = (v: unknown) => (typeof v === 'number' ? v : (noteToMidi(String(v)) as number));
  const round = (n: number) => Math.round(n * 1e6) / 1e6;
  async function heard(code: string, cycles: number) {
    const { events } = await evaluateHeadless(code, { cycles });
    return events
      .map((e) => [round(e.cycleStart), midiOf(e.value.note)])
      .sort((a, b) => a[0]! - b[0]!);
  }

  const cases: { name: string; events: (ev: ReturnType<typeof grid>['ev']) => KeyEvent[] }[] = [
    {
      name: 'per-bar form',
      events: (ev) => [ev(60, 0, 1), ev(62, 6, 7), ev(64, 17, 18), ev(65, 26, 27)],
    },
    {
      name: 'slow form (held across a bar line)',
      events: (ev) => [ev(60, 0, 1), ev(62, 14, 19), ev(64, 26, 27)],
    },
  ];
  for (const c of cases) {
    it(`starts from a scrub position and loops round to it: ${c.name}`, async () => {
      const g = grid('1/16');
      const take = quantizeClip(c.events(g.ev), {
        bpm: 120,
        grid: '1/16',
        startAt: T0,
        endAt: T0 + 32 * g.step,
      });
      expect(take.bars).toBe(2);
      const from = 12; // bar 1, beat 4
      const code = takePlaybackCode(take, CODE, from);
      expect(code.startsWith('setcpm(120/4)\n')).toBe(true);
      const onsets = take.steps.flatMap((slot, s) => slot.map((n) => [s, n.midi] as const));
      // Each onset is heard (s − from) / 16 cycles in, then every 2 cycles (one pass of the clip).
      const expected = onsets
        .flatMap(([s, m]) => [-1, 0, 1, 2].map((pass) => [round((s - from) / 16 + 2 * pass), m]))
        .filter(([cyc]) => cyc! >= 0 && cyc! < 4)
        .sort((x, y) => x[0]! - y[0]!);
      expect(await heard(code, 4)).toEqual(expected);
    });
  }

  it('plays one pass from the scrub position and nothing after it with once', async () => {
    const g = grid('1/16');
    const take = quantizeClip(
      [g.ev(60, 0, 1), g.ev(62, 6, 7), g.ev(64, 17, 18), g.ev(65, 26, 27)],
      {
        bpm: 120,
        grid: '1/16',
        startAt: T0,
        endAt: T0 + 32 * g.step,
      },
    );
    expect(await heard(takePlaybackCode(take, CODE, 12, true), 4)).toEqual([
      [round((17 - 12) / 16), 64],
      [round((26 - 12) / 16), 65],
    ]);
    expect(await heard(takePlaybackCode(take, CODE, 0, true), 4)).toHaveLength(4);
  });

  it('plays from the start without an offset, and silence for an empty take', () => {
    const g = grid('1/4');
    const take = quantizeClip([g.ev(60, 0, 1)], {
      bpm: 100,
      grid: '1/4',
      startAt: T0,
      endAt: g.t(4),
    });
    expect(takePlaybackCode(take, { ...CODE, bpm: 100 }, 0)).not.toContain('.early');
    const empty = quantizeClip([], { bpm: 100, grid: '1/4', startAt: T0, endAt: g.t(4) });
    expect(takePlaybackCode(empty, { ...CODE, bpm: 100 }, 2)).toBe('setcpm(100/4)\nsilence');
  });
});
