import {
  act,
  createEvent,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { stepMs, takeCode, type TrackClock } from '@streusel/pattern-gen';
import { useCallback, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogGroup, KeysSound as KeysSoundTarget } from '../../protocol/player';
import type { KeysSound as PlayerKeysSound, usePlayer } from '../player/usePlayer';
import { CaptureBuffer, MAX_CAPTURE_EVENTS } from './captureBuffer';
import { stepLabel } from './clipLabels';
import { KeysDrawer } from './KeysDrawer';
import { defaultBpm, tempoNote } from './RecordPanel';
import { useCapture, type ClipMeta } from './useCapture';
import { useKeys } from './useKeys';
import { DEFAULT_KEYS_SETTINGS, readKeysSettings, type KeysSettings } from './useKeysPrefs';

const T0 = 1_700_000_000_000;
const META: ClipMeta = { group: 'piano', name: 'piano', root: 'C', scale: 'major' };

describe('tempo', () => {
  it('defaults to the file’s stated tempo, clamped, else 120', () => {
    expect(defaultBpm('setcpm(96/4)\nnote("c3")')).toBe(96);
    expect(defaultBpm('setcpm(300/4)')).toBe(240);
    expect(defaultBpm('note("c3")')).toBe(120);
  });
  it('notes a clip whose tempo differs from the file’s', () => {
    expect(tempoNote('setcpm(120/4)', 120)).toBeNull();
    expect(tempoNote('setcpm(96/4)', 120)).toBe(
      'Your file is at 96 BPM; this clip is at 120 BPM and will play at the file’s tempo.',
    );
    expect(tempoNote('note("c3")', 120)).toMatch(/doesn’t set a tempo/);
  });
});

describe('CaptureBuffer (#119)', () => {
  it('keeps exactly the notes pressed in the last 30 seconds', () => {
    const b = new CaptureBuffer();
    for (let s = 0; s < 40; s++) {
      b.noteOn(60, T0 + s * 1000, null);
      b.noteOff(60, T0 + s * 1000 + 200);
    }
    const snap = b.snapshot(T0 + 40_000);
    // Presses at 10 s … 39 s are within [10 s, 40 s].
    expect(snap.events.map((e) => (e.on - T0) / 1000)).toEqual(
      Array.from({ length: 30 }, (_, i) => i + 10),
    );
    expect(snap.from).toBe(T0 + 10_000);
    expect(snap.to).toBe(T0 + 40_000);
  });

  it('drops a note pressed before the window even if it is still held', () => {
    const b = new CaptureBuffer();
    b.noteOn(48, T0, null);
    b.noteOn(60, T0 + 20_000, null);
    expect(b.snapshot(T0 + 31_000).events.map((e) => e.midi)).toEqual([60]);
  });

  it('holds at most MAX_CAPTURE_EVENTS, dropping the oldest', () => {
    const b = new CaptureBuffer();
    for (let i = 0; i < MAX_CAPTURE_EVENTS + 10; i++) b.noteOn(60 + (i % 2), T0 + i, null);
    const events = b.snapshot(T0 + MAX_CAPTURE_EVENTS + 10).events;
    expect(events).toHaveLength(MAX_CAPTURE_EVENTS);
    expect(events[0]!.on).toBe(T0 + 10);
  });

  it('while paused keeps no new presses but still ends notes it kept; they still age out', () => {
    const b = new CaptureBuffer();
    b.noteOn(60, T0, null);
    b.setPaused(true);
    b.noteOn(64, T0 + 100, null);
    b.noteOff(60, T0 + 500);
    b.noteOff(64, T0 + 600);
    const snap = b.snapshot(T0 + 1000);
    expect(snap.events.map((e) => [e.midi, e.off! - T0])).toEqual([[60, 500]]);
    expect(b.size(T0 + 31_000)).toBe(0);
  });

  it('clears, and a snapshot never changes with later playing; held notes end at the snapshot', () => {
    const b = new CaptureBuffer();
    const clock: TrackClock = { at: T0, cycle: 0, cps: 0.5 };
    b.noteOn(60, T0, clock);
    const snap = b.snapshot(T0 + 300);
    expect(snap.events).toEqual([{ midi: 60, on: T0, off: T0 + 300, clock }]);
    b.noteOff(60, T0 + 400);
    b.noteOn(62, T0 + 500, null);
    expect(snap.events).toHaveLength(1);
    expect(snap.events[0]!.off).toBe(T0 + 300);
    b.clear();
    expect(b.size(T0 + 600)).toBe(0);
    expect(b.filled(T0 + 600)).toBe(0);
  });

  it('leaves out presses stamped after the snapshot', () => {
    const b = new CaptureBuffer();
    b.noteOn(60, T0, null);
    b.noteOn(62, T0 + 5_000, null);
    expect(b.snapshot(T0 + 1_000).events.map((e) => e.midi)).toEqual([60]);
  });

  it('a note pressed again ends its earlier one', () => {
    const b = new CaptureBuffer();
    b.noteOn(60, T0, null);
    b.noteOn(60, T0 + 250, null);
    b.noteOff(60, T0 + 500);
    expect(b.snapshot(T0 + 600).events.map((e) => [e.on - T0, e.off! - T0])).toEqual([
      [0, 250],
      [250, 500],
    ]);
  });
});

describe('one key at a time in capture (#125)', () => {
  const player = {
    catalog: [{ id: 'piano', status: 'ok', entries: [{ name: 'piano' }] }],
    status: { kind: 'ready' },
    keysSound: { id: 'k1', group: 'piano', name: 'piano', state: 'ready' },
    loadKeysSound: () => undefined,
    keyOn: () => undefined,
    keyOff: () => undefined,
  } as unknown as ReturnType<typeof usePlayer>;

  function playInto(buffer: CaptureBuffer, settings: Partial<KeysSettings>) {
    const view = renderHook(() => useKeys(player, { ...DEFAULT_KEYS_SETTINGS, ...settings }, true));
    view.result.current.listen((e) =>
      e.on ? buffer.noteOn(e.midi, e.at, null) : buffer.noteOff(e.midi, e.at),
    );
    return view;
  }
  const spans = (b: CaptureBuffer, now: number) =>
    b.snapshot(T0 + now).events.map((e) => [e.midi, e.on - T0, e.off! - T0]);

  it('records a cut-off note as released at the next press, so nothing overlaps', () => {
    const b = new CaptureBuffer();
    const keys = playInto(b, { oneKey: true });
    act(() => void keys.result.current.press('p1', 48, T0));
    act(() => void keys.result.current.press('kKeyE', 52, T0 + 250));
    act(() => keys.result.current.release('kKeyE', T0 + 500));
    // The cut-off key lifting later changes nothing.
    act(() => keys.result.current.release('p1', T0 + 900));
    expect(spans(b, 1000)).toEqual([
      [48, 0, 250],
      [52, 250, 500],
    ]);
  });

  it('with it off, held keys overlap as played', () => {
    const b = new CaptureBuffer();
    const keys = playInto(b, {});
    act(() => void keys.result.current.press('p1', 48, T0));
    act(() => void keys.result.current.press('p2', 52, T0 + 250));
    act(() => keys.result.current.release('p2', T0 + 500));
    act(() => keys.result.current.release('p1', T0 + 900));
    expect(spans(b, 1000)).toEqual([
      [48, 0, 900],
      [52, 250, 500],
    ]);
  });

  it('chord-mode chords sharing notes end and restart them at the next press', () => {
    const b = new CaptureBuffer();
    const keys = playInto(b, { oneKey: true, chordMode: true });
    act(() => void keys.result.current.press('p1', 48, T0)); // C E G
    act(() => void keys.result.current.press('p2', 57, T0 + 500)); // A C E
    act(() => keys.result.current.release('p2', T0 + 1000));
    expect(spans(b, 1000)).toEqual([
      [48, 0, 500],
      [52, 0, 500],
      [55, 0, 500],
      [57, 500, 1000],
      [60, 500, 1000],
      [64, 500, 1000],
    ]);
  });

  it('while paused, a cut-off still ends a note that was kept', () => {
    const b = new CaptureBuffer();
    const keys = playInto(b, { oneKey: true });
    act(() => void keys.result.current.press('p1', 48, T0));
    b.setPaused(true);
    act(() => void keys.result.current.press('p2', 52, T0 + 300));
    expect(spans(b, 1000)).toEqual([[48, 0, 300]]);
  });
});

describe('useCapture (#119)', () => {
  function hook(initialEnabled = true) {
    let now = T0;
    const view = renderHook(
      ({ enabled }: { enabled: boolean }) => useCapture({ enabled, now: () => now }),
      { initialProps: { enabled: initialEnabled } },
    );
    const play = (midi: number, on: number, off: number) => {
      act(() => view.result.current.onNote({ midi, on: true, at: T0 + on }));
      act(() => view.result.current.onNote({ midi, on: false, at: T0 + off }));
    };
    return { view, play, setNow: (t: number) => (now = T0 + t) };
  }
  const step = stepMs(120, '1/16'); // 125 ms

  it('Record with nothing played gives no clip', () => {
    const { view } = hook();
    let ok = true;
    act(() => {
      ok = view.result.current.record(META, { fallbackBpm: 120, grid: '1/16' });
    });
    expect(ok).toBe(false);
    expect(view.result.current.clip).toBeNull();
  });

  it('Record opens a clip from the first note to the last release, at the fallback tempo', () => {
    const { view, play, setNow } = hook();
    play(60, 1000, 1000 + step);
    play(64, 1000 + 2 * step, 1000 + 4 * step);
    setNow(5000);
    act(() => void view.result.current.record(META, { fallbackBpm: 120, grid: '1/16' }));
    const clip = view.result.current.clip!;
    expect(clip.bounds.startAt).toBe(T0 + 1000);
    expect(clip.length).toBe(4);
    expect(clip.notes).toBe(2);
    expect(clip.aligned).toBe(false);
    expect(clip.code).toBe(
      takeCode(clip.take, { sound: 'piano', bpm: 120, root: 'C', scale: 'major' }),
    );
    // Later playing doesn't change it.
    play(67, 6000, 6100);
    expect(view.result.current.clip!.notes).toBe(2);
  });

  it('moves the boundaries a step at a time, and re-snaps on tempo or grid keeping their times', () => {
    const { view, play, setNow } = hook();
    play(60, 1000, 1000 + step);
    play(62, 1000 + step, 1000 + 2 * step);
    play(64, 1000 + 2 * step, 1000 + 3 * step);
    setNow(5000);
    act(() => void view.result.current.record(META, { fallbackBpm: 120, grid: '1/16' }));
    act(() => view.result.current.moveBoundary('start', 1));
    expect(view.result.current.clip!.notes).toBe(2);
    expect(view.result.current.clip!.length).toBe(2);
    act(() => view.result.current.moveBoundary('end', -1));
    expect(view.result.current.clip!.notes).toBe(1);
    // Can't close the gap.
    act(() => view.result.current.moveBoundary('end', -1));
    expect(view.result.current.clip!.length).toBe(1);
    act(() => view.result.current.markInserted());
    expect(view.result.current.clip!.inserted).toBe(true);
    const startAt = view.result.current.clip!.bounds.startAt;
    act(() => view.result.current.setClipGrid('1/8'));
    expect(view.result.current.clip!.bounds.startAt).toBe(startAt);
    expect(view.result.current.clip!.inserted).toBe(false);
    act(() => view.result.current.setClipTempo(90));
    expect(view.result.current.clip!.bpm).toBe(90);
    expect(view.result.current.clip!.bounds.startAt).toBe(startAt);
  });

  it('Clear leaves an open clip alone; disabling drops the buffer, the clip and Pause', () => {
    const { view, play, setNow } = hook();
    play(60, 1000, 1100);
    setNow(2000);
    act(() => void view.result.current.record(META, { fallbackBpm: 120, grid: '1/16' }));
    act(() => view.result.current.clear());
    expect(view.result.current.clip).not.toBeNull();
    act(() => view.result.current.setPaused(true));
    view.rerender({ enabled: false });
    expect(view.result.current.clip).toBeNull();
    expect(view.result.current.paused).toBe(false);
    view.rerender({ enabled: true });
    let ok = true;
    act(() => {
      ok = view.result.current.record(META, { fallbackBpm: 120, grid: '1/16' });
    });
    expect(ok).toBe(false);
  });

  it('ignores notes while disabled', () => {
    const { view, play, setNow } = hook(false);
    play(60, 1000, 1100);
    view.rerender({ enabled: true });
    setNow(2000);
    let ok = true;
    act(() => {
      ok = view.result.current.record(META, { fallbackBpm: 120, grid: '1/16' });
    });
    expect(ok).toBe(false);
  });
});

describe('stepLabel', () => {
  it('names bar, beat and step on the grid', () => {
    expect(stepLabel(0, 16)).toBe('bar 1, beat 1, step 1');
    expect(stepLabel(21, 16)).toBe('bar 2, beat 2, step 2');
    expect(stepLabel(5, 4)).toBe('bar 2, beat 2');
    expect(stepLabel(7, 12)).toBe('bar 1, beat 3, step 2');
  });
});

describe('preferences (#119)', () => {
  it('no longer stores bars, and the metronome defaults to off (a stored true is kept)', () => {
    expect(DEFAULT_KEYS_SETTINGS).not.toHaveProperty('bars');
    expect(DEFAULT_KEYS_SETTINGS.metronome).toBe(false);
    const read = readKeysSettings(JSON.stringify({ bars: 4, metronome: true, grid: '1/8' }));
    expect(read).not.toHaveProperty('bars');
    expect(read.metronome).toBe(true);
    expect(read.grid).toBe('1/8');
  });
});

const CATALOG: CatalogGroup[] = [{ id: 'piano', status: 'ok', entries: [{ name: 'piano' }] }];

/** The drawer with a stand-in player and a controllable clock (performance.now). */
function drawer(
  opts: {
    code?: string;
    settings?: Partial<KeysSettings>;
    trackClock?(): TrackClock | null;
    /** The player reports when a take was first heard: as soon as it is asked for. */
    timed?: boolean;
  } = {},
) {
  const calls: unknown[][] = [];
  const insert = vi.fn();
  const savePattern = vi.fn();
  const pending = vi.fn();
  let setStatus: (kind: string) => void = () => undefined;
  function Harness() {
    const [settings, setSettings] = useState<KeysSettings>({
      ...DEFAULT_KEYS_SETTINGS,
      ...opts.settings,
    });
    const [keysSound, setKeysSound] = useState<PlayerKeysSound | null>(null);
    const [takeStart, setTakeStart] = useState<{ id: string; at: number } | null>(null);
    const [status, setStatusState] = useState<{ kind: string }>({ kind: 'ready' });
    setStatus = (kind) => setStatusState({ kind });
    const update = useCallback(
      (patch: Partial<KeysSettings>) => setSettings((s) => ({ ...s, ...patch })),
      [],
    );
    const startMetronome = useCallback((...a: unknown[]) => calls.push(['metronome', ...a]), []);
    const stopMetronome = useCallback(() => calls.push(['metronome-off']), []);
    const player = {
      catalog: CATALOG,
      status,
      keysSound,
      takeStart,
      loadKeysSound: (sound: KeysSoundTarget) =>
        setKeysSound({ id: 'k1', ...sound, state: 'ready' }),
      keyOn: (voice: number, sound: KeysSoundTarget, midi: number) =>
        calls.push(['on', voice, sound.group, sound.name, midi]),
      keyOff: (...a: unknown[]) => calls.push(['off', ...a]),
      startMetronome,
      stopMetronome,
      playTake: (take: unknown) => {
        calls.push(['take', take]);
        setStatusState({ kind: 'playing' });
        const id = `k${calls.length}`;
        if (opts.timed) setTakeStart({ id, at: performance.timeOrigin + clock });
        return id;
      },
      stop: () => calls.push(['stop']),
    } as unknown as ReturnType<typeof usePlayer>;
    return (
      <KeysDrawer
        player={player}
        settings={settings}
        update={update}
        active
        code={opts.code ?? 'setcpm(120/4)'}
        insert={insert}
        savePattern={savePattern}
        trackClock={opts.trackClock}
        onPendingClip={pending}
      />
    );
  }
  render(<Harness />);
  return { calls, insert, savePattern, pending, setStatus: (k: string) => act(() => setStatus(k)) };
}

let clock = 0;
beforeEach(() => {
  clock = 10_000;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});
afterEach(() => vi.restoreAllMocks());

const keyboard = () => screen.getByRole('group', { name: /^Keyboard/ });
const key = (label: RegExp) => within(keyboard()).getByRole('button', { name: label });
/** Presses a key at `at` ms and releases it `len` ms later (performance.now time). */
function tap(label: RegExp, at: number, len: number) {
  const fire = (el: Element, type: 'pointerDown' | 'pointerUp', t: number) => {
    clock = t;
    const event = createEvent[type](el, { pointerId: 1 });
    Object.defineProperty(event, 'timeStamp', { value: t });
    fireEvent(el, event);
  };
  fire(key(label), 'pointerDown', at);
  fire(keyboard(), 'pointerUp', at + len);
}
const clipRegion = () => screen.getByRole('region', { name: 'Clip' });

describe('KeysDrawer capture and clips (#119)', () => {
  it('shows capture on, with Pause and Clear, and Record says when nothing was played', async () => {
    drawer();
    const user = userEvent.setup({ advanceTimers: () => undefined });
    expect(screen.getByText('Last 30 s')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Pause capture' }));
    expect(screen.getByText('Capture paused')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Resume capture' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(screen.getByRole('button', { name: 'Resume capture' }));
    await user.click(screen.getByRole('button', { name: 'Record' }));
    expect(screen.getByText('Nothing played in the last 30 seconds.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Clip' })).not.toBeInTheDocument();
    // No Bars setting and no count-in any more.
    expect(screen.queryByLabelText('Bars')).not.toBeInTheDocument();
  });

  it('Record turns what was played into a clip without stopping the file; handles trim it', async () => {
    const { calls, pending } = drawer();
    const user = userEvent.setup();
    const step = stepMs(120, '1/16');
    tap(/^C4/, 10_000, step);
    tap(/^E4/, 10_000 + 4 * step, step);
    tap(/^G4/, 10_000 + 8 * step, step);
    clock = 12_000;
    await user.click(screen.getByRole('button', { name: 'Record' }));
    const clip = clipRegion();
    expect(within(clip).getByRole('status')).toHaveTextContent(
      /1 bar · 120 BPM · 1\/16 grid · piano · 3 notes/,
    );
    expect(pending).toHaveBeenLastCalledWith(true);
    expect(calls.some((c) => c[0] === 'stop')).toBe(false);
    const code = within(clip).getByLabelText('Clip code');
    expect(code).toHaveTextContent('c4');
    expect(code).toHaveTextContent('g4');

    const end = within(clip).getByRole('slider', { name: 'Clip end' });
    end.focus();
    for (let i = 0; i < 4; i++) fireEvent.keyDown(end, { key: 'ArrowLeft' });
    expect(within(clip).getByRole('status')).toHaveTextContent(/2 notes/);
    const start = within(clip).getByRole('slider', { name: 'Clip start' });
    fireEvent.keyDown(start, { key: 'ArrowRight' });
    expect(within(clip).getByRole('status')).toHaveTextContent(/1 note\b/);
    expect(start).toHaveAttribute(
      'aria-valuetext',
      expect.stringMatching(/^Start: bar \d+, beat \d+, step \d+ of the capture$/),
    );
    // Struck-through code isn't inserted.
    expect(within(code).getByText('c4').className).toMatch(/line-through/);
  });

  it('plays the clip looping from the position, pauses, and stops (restarting the metronome)', async () => {
    const { calls, setStatus } = drawer({ settings: { metronome: true } });
    const user = userEvent.setup();
    expect(calls.find((c) => c[0] === 'metronome')?.[2]).toBe(120);
    tap(/^C4/, 10_000, 100);
    tap(/^D4/, 10_500, 100);
    clock = 12_000;
    await user.click(screen.getByRole('button', { name: 'Record' }));
    await user.click(screen.getByRole('button', { name: 'Play clip' }));
    const take = calls.find((c) => c[0] === 'take')![1] as Record<string, unknown>;
    expect(take).toMatchObject({ group: 'piano', name: 'piano', loop: true, from: 0, bpm: 120 });
    const beforePause = calls.length;
    await user.click(screen.getByRole('button', { name: 'Pause' }));
    // Pause stops the player, and the metronome (silenced by that stop) starts again.
    expect(calls.slice(beforePause).map((c) => c[0])).toEqual([
      'stop',
      'metronome-off',
      'metronome',
    ]);
    setStatus('ready');
    // Loop off, from a clicked token.
    await user.click(screen.getByRole('checkbox', { name: 'Loop' }));
    await user.click(within(screen.getByLabelText('Clip code')).getByText('d4'));
    await user.click(screen.getByRole('button', { name: 'Play clip' }));
    const second = calls.filter((c) => c[0] === 'take').at(-1)![1] as Record<string, unknown>;
    expect(second.loop).toBe(false);
    expect(second.from).toBeGreaterThan(0);
    // The metronome was restarted after the Pause's stop.
    expect(calls.filter((c) => c[0] === 'metronome').length).toBeGreaterThan(1);
  });

  it('editing a playing clip restarts it with the new boundaries', async () => {
    const { calls } = drawer();
    const user = userEvent.setup();
    tap(/^C4/, 10_000, 100);
    tap(/^D4/, 10_500, 100);
    tap(/^E4/, 11_000, 100);
    clock = 12_000;
    await user.click(screen.getByRole('button', { name: 'Record' }));
    await user.click(screen.getByRole('button', { name: 'Play clip' }));
    const takes = () => calls.filter((c) => c[0] === 'take');
    expect(takes()).toHaveLength(1);
    const before = (takes()[0]![1] as { steps: unknown[][] }).steps.flat().length;
    fireEvent.keyDown(within(clipRegion()).getByRole('slider', { name: 'Clip end' }), {
      key: 'ArrowLeft',
    });
    // The restart is throttled, then fires.
    await act(() => new Promise((resolve) => setTimeout(resolve, 400)));
    expect(takes()).toHaveLength(2);
    const after = takes()[1]![1] as { loop: boolean; steps: unknown[][] };
    expect(after.loop).toBe(true);
    expect(after.steps.flat().length).toBeLessThan(before);
  });

  describe('moving the start of a playing clip', () => {
    const step = stepMs(120, '1/16');
    /** A 16-step clip, playing since `clock` 20 000. */
    async function playing() {
      const { calls } = drawer({ timed: true });
      const user = userEvent.setup();
      for (let i = 0; i < 4; i++) tap(/^C4/, 10_000 + 4 * i * step, 4 * step);
      clock = 12_000;
      await user.click(screen.getByRole('button', { name: 'Record' }));
      clock = 20_000;
      await user.click(screen.getByRole('button', { name: 'Play clip' }));
      const start = within(clipRegion()).getByRole('slider', { name: 'Clip start' });
      const head = () =>
        Number(within(clipRegion()).getByTestId('timeline-playhead').getAttribute('x1'));
      const takes = () => calls.filter((c) => c[0] === 'take').map((c) => c[1] as { from: number });
      const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 300)));
      const frame = () => act(() => new Promise((resolve) => setTimeout(resolve, 60)));
      return { user, start, head, takes, settle, frame };
    }

    it('leaves the playhead where it is, and restarts from where playback has got to', async () => {
      const { start, head, takes, settle, frame } = await playing();
      clock = 20_000 + 8.5 * step;
      await frame();
      const at = head();
      for (let i = 0; i < 3; i++) {
        fireEvent.keyDown(start, { key: 'ArrowRight' });
        expect(head()).toBeCloseTo(at, 3);
      }
      fireEvent.keyDown(start, { key: 'ArrowLeft' });
      expect(head()).toBeCloseTo(at, 3);
      // Playback goes on until the restart: step 10 of the take is step 8 of the clip now.
      clock = 20_000 + 10.5 * step;
      await settle();
      expect(takes()).toHaveLength(2);
      expect(takes()[1]!.from).toBe(8);
    });

    it('wraps at the end of the pass being heard, not the new one', async () => {
      const { start, head, frame } = await playing();
      clock = 20_000 + 17.5 * step; // second pass, step 1
      await frame();
      const at = head();
      fireEvent.keyDown(start, { key: 'ArrowRight' });
      expect(head()).toBeCloseTo(at, 3);
    });

    it('takes the playhead along once the start passes it', async () => {
      const { start, takes, settle, frame } = await playing();
      clock = 20_000 + 2.5 * step;
      await frame();
      for (let i = 0; i < 5; i++) fireEvent.keyDown(start, { key: 'ArrowRight' });
      await settle();
      expect(takes()[1]!.from).toBe(0);
    });

    it('doesn’t start playing again when paused before the restart', async () => {
      const { user, start, takes, settle } = await playing();
      fireEvent.keyDown(start, { key: 'ArrowRight' });
      await user.click(screen.getByRole('button', { name: 'Pause' }));
      await settle();
      expect(takes()).toHaveLength(1);
    });

    it('keeps a paused playhead where it is', async () => {
      const { user, start, head, frame } = await playing();
      clock = 20_000 + 8.5 * step;
      await frame();
      await user.click(screen.getByRole('button', { name: 'Pause' }));
      const at = head();
      fireEvent.keyDown(start, { key: 'ArrowRight' });
      expect(head()).toBeCloseTo(at, 3);
    });
  });

  it('Insert puts in exactly the clip’s code; Save as pattern passes it and keeps the clip open', async () => {
    const { insert, savePattern, pending } = drawer({ code: 'setcpm(96/4)' });
    const user = userEvent.setup();
    tap(/^C4/, 10_000, 200);
    clock = 11_000;
    await user.click(screen.getByRole('button', { name: 'Record' }));
    const clip = clipRegion();
    // The clip takes the file's tempo, so there's no tempo note.
    expect(within(clip).queryByText(/Your file/)).toBeNull();
    await user.click(within(clip).getByRole('button', { name: 'Save as pattern' }));
    const [saved, options] = savePattern.mock.calls[0]!;
    expect(saved).toMatch(/^\/\/ Keys: 1 bar, 96 BPM, 1\/16 grid, piano, C major\nnote\(/);
    expect(options.description).toMatch(/Keys clip/);
    act(() => options.onSaved());
    expect(pending).toHaveBeenLastCalledWith(false);
    expect(clipRegion()).toBeInTheDocument();
    await user.click(within(clip).getByRole('button', { name: 'Insert' }));
    expect(insert).toHaveBeenCalledWith(saved);
  });

  it('asks before replacing or discarding a clip that wasn’t inserted or saved; Escape discards', async () => {
    drawer();
    const user = userEvent.setup();
    tap(/^C4/, 10_000, 200);
    clock = 11_000;
    await user.click(screen.getByRole('button', { name: 'Record' }));
    tap(/^E4/, 11_500, 200);
    clock = 12_000;
    await user.click(screen.getByRole('button', { name: 'Record' }));
    const ask = screen.getByRole('alertdialog');
    expect(ask).toHaveTextContent('Replace this clip?');
    await user.click(within(ask).getByRole('button', { name: 'Cancel' }));
    expect(within(clipRegion()).getByLabelText('Clip code')).not.toHaveTextContent('e4');
    // Escape in the editor asks to discard; the buffer stays.
    fireEvent.keyDown(within(clipRegion()).getByRole('slider', { name: 'Clip start' }), {
      key: 'Escape',
    });
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Discard' }),
    );
    expect(screen.queryByRole('region', { name: 'Clip' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Record' }));
    expect(within(clipRegion()).getByLabelText('Clip code')).toHaveTextContent('e4');
  });

  it('never stores, sends or logs what was played', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    );
    drawer();
    const user = userEvent.setup();
    tap(/^C4/, 10_000, 200);
    tap(/^E4/, 10_400, 200);
    clock = 11_000;
    await user.click(screen.getByRole('button', { name: 'Record' }));
    fireEvent.keyDown(within(clipRegion()).getByRole('slider', { name: 'Clip end' }), {
      key: 'ArrowLeft',
    });
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(setItem).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    for (const log of logs) expect(log).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('clip timeline and track alignment (#119, PR C)', () => {
  it('draws each played note as a named block, and its handles are the code’s boundaries', async () => {
    drawer();
    const user = userEvent.setup();
    const step = stepMs(120, '1/16');
    tap(/^C4/, 10_000, step);
    tap(/^E4/, 10_000 + 4 * step, step);
    tap(/^G4/, 10_000 + 8 * step, step);
    clock = 12_000;
    await user.click(screen.getByRole('button', { name: 'Record' }));
    const timeline = within(clipRegion()).getByRole('group', { name: 'Clip timeline' });
    const blocks = within(timeline).getAllByRole('img');
    expect(blocks.map((b) => b.getAttribute('aria-label'))).toEqual([
      'c4, bar 1, beat 1',
      'e4, bar 1, beat 2',
      'g4, bar 1, beat 3',
    ]);
    const codeEnd = within(clipRegion()).getByRole('slider', { name: 'Clip end' });
    const lineEnd = within(timeline).getByRole('slider', { name: 'Clip end (timeline)' });
    expect(lineEnd).toHaveAttribute('aria-valuenow', codeEnd.getAttribute('aria-valuenow'));
    for (let i = 0; i < 4; i++) fireEvent.keyDown(lineEnd, { key: 'ArrowLeft' });
    // The code's handle moved with it; G is now outside, in both views.
    expect(within(clipRegion()).getByRole('slider', { name: 'Clip end' })).toHaveAttribute(
      'aria-valuenow',
      lineEnd.getAttribute('aria-valuenow'),
    );
    expect(within(clipRegion()).getByRole('status')).toHaveTextContent(/2 notes/);
    expect(within(timeline).getAllByRole('img')[2]).toHaveAttribute(
      'aria-label',
      'g4, bar 1, beat 3, outside the clip',
    );
    // And the other way: the code's start handle moves the timeline's.
    fireEvent.keyDown(within(clipRegion()).getByRole('slider', { name: 'Clip start' }), {
      key: 'ArrowRight',
    });
    expect(within(timeline).getByRole('slider', { name: 'Clip start (timeline)' })).toHaveAttribute(
      'aria-valuenow',
      within(clipRegion())
        .getByRole('slider', { name: 'Clip start' })
        .getAttribute('aria-valuenow'),
    );
    expect(within(timeline).getAllByRole('img')[0]).toHaveAttribute(
      'aria-label',
      expect.stringMatching(/outside the clip$/),
    );
  });

  it('clicking inside the handles moves the position there; the playhead shows while paused', async () => {
    const { calls } = drawer();
    const user = userEvent.setup();
    const step = stepMs(120, '1/16');
    tap(/^C4/, 10_000, step);
    tap(/^E4/, 10_000 + 8 * step, step);
    clock = 12_000;
    await user.click(screen.getByRole('button', { name: 'Record' }));
    const timeline = within(clipRegion()).getByRole('group', { name: 'Clip timeline' });
    // One pixel per step across the whole view; the clip starts `before` steps in.
    const startHandle = within(timeline).getByRole('slider', { name: 'Clip start (timeline)' });
    const before = Number(startHandle.getAttribute('aria-valuenow'));
    const steps = Number(startHandle.getAttribute('aria-valuemax'));
    vi.spyOn(timeline, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      width: steps,
      top: 0,
      height: 96,
      right: steps,
      bottom: 96,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    await user.click(screen.getByRole('button', { name: 'Play clip' }));
    fireEvent.click(timeline, { clientX: before + 8.5 }); // step 8.5 of the clip → 8
    const take = calls.filter((c) => c[0] === 'take').at(-1)![1] as { from: number };
    expect(take.from).toBe(8);
    await user.click(screen.getByRole('button', { name: 'Pause' }));
    expect(within(timeline).getByTestId('timeline-playhead')).toBeInTheDocument();
  });

  it('a clip played over the running track starts on the track’s bar line, at its tempo', async () => {
    // The track (120 BPM: a bar is 2 s) had cycle 3 heard at performance time 9 000 ms.
    const trackClock = () => ({ at: performance.timeOrigin + 9_000, cycle: 3, cps: 0.5 });
    drawer({ code: 'setcpm(96/4)', trackClock });
    const user = userEvent.setup();
    const step = stepMs(120, '1/16');
    // A pickup on beat 4 of the bar from 9 000 ms, then the downbeat at 11 000 ms.
    tap(/^C4/, 10_500, step);
    tap(/^E4/, 11_000, step);
    clock = 12_000;
    await user.click(screen.getByRole('button', { name: 'Record' }));
    const status = within(clipRegion()).getByRole('status');
    expect(status).toHaveTextContent(/120 BPM/);
    expect(status).toHaveTextContent(/starts on the track’s bar line/);
    // The pickup keeps its place: bar 1, beat 4.
    const blocks = within(
      within(clipRegion()).getByRole('group', { name: 'Clip timeline' }),
    ).getAllByRole('img');
    expect(blocks[0]).toHaveAttribute('aria-label', 'c4, bar 1, beat 4');
    expect(within(clipRegion()).getByLabelText('Clip code')).toHaveTextContent(/~@12 c4/);
    // Changing the clip's tempo drops the alignment.
    const tempo = within(clipRegion()).getByRole('spinbutton', { name: /Clip tempo/ });
    await user.clear(tempo);
    await user.type(tempo, '100{Enter}');
    expect(within(clipRegion()).getByRole('status')).not.toHaveTextContent(/bar line/);
  });

  it('without the track playing, or at a tempo Keys can’t use, the clip starts on its first note', async () => {
    const fast = () => ({ at: performance.timeOrigin + 9_000, cycle: 3, cps: 5 });
    drawer({ code: 'setcpm(96/4)', trackClock: fast });
    const user = userEvent.setup();
    tap(/^C4/, 10_500, 100);
    clock = 12_000;
    await user.click(screen.getByRole('button', { name: 'Record' }));
    const status = within(clipRegion()).getByRole('status');
    expect(status).toHaveTextContent(/96 BPM/);
    expect(status).not.toHaveTextContent(/bar line/);
    expect(
      within(within(clipRegion()).getByRole('group', { name: 'Clip timeline' })).getAllByRole(
        'img',
      )[0],
    ).toHaveAttribute('aria-label', 'c4, bar 1, beat 1');
  });
});
