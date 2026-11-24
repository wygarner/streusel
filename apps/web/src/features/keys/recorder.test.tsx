import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { barMs } from '@streusel/pattern-gen';
import { useCallback, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogGroup, KeysSound as KeysSoundTarget } from '../../protocol/player';
import type { KeysSound as PlayerKeysSound, usePlayer } from '../player/usePlayer';
import { KeysDrawer } from './KeysDrawer';
import { defaultBpm, tempoNote } from './RecordPanel';
import { DEFAULT_KEYS_SETTINGS, type KeysSettings } from './useKeysPrefs';
import { COUNT_IN_LEAD_MS, position, useRecorder } from './useRecorder';

describe('tempo', () => {
  it('defaults to the file’s stated tempo, clamped, else 120', () => {
    expect(defaultBpm('setcpm(96/4)\nnote("c3")')).toBe(96);
    expect(defaultBpm('setcpm(300/4)')).toBe(240);
    expect(defaultBpm('note("c3")')).toBe(120);
  });
  it('notes a take whose tempo differs from the file’s', () => {
    expect(tempoNote('setcpm(120/4)', 120)).toBeNull();
    expect(tempoNote('setcpm(96/4)', 120)).toBe(
      'Your file is at 96 BPM; this take was recorded at 120 BPM and will play at the file’s tempo.',
    );
    expect(tempoNote('note("c3")', 120)).toMatch(/doesn’t set a tempo/);
  });
});

describe('useRecorder (AC10–AC12)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function setup(held: number[] = []) {
    let clock = 1_000_000;
    const deps = {
      now: () => clock,
      startMetronome: vi.fn(),
      stopSound: vi.fn(),
      heldNotes: () => held,
    };
    const hook = renderHook(() => useRecorder(deps));
    const advance = (ms: number) =>
      act(() => {
        clock += ms;
        vi.advanceTimersByTime(ms);
      });
    return { hook, deps, advance, at: () => clock };
  }
  const settings = { bpm: 120, bars: 1, grid: '1/4' as const, metronome: true };
  const bar = barMs(120);

  it('counts in for one bar, records the bars, then stops by itself with a snapped take', () => {
    const { hook, deps, advance, at } = setup();
    act(() => hook.result.current.record(settings));
    const countInAt = at() + COUNT_IN_LEAD_MS;
    expect(deps.startMetronome).toHaveBeenCalledWith(countInAt, 120, 8);
    expect(hook.result.current.state.kind).toBe('counting');
    advance(COUNT_IN_LEAD_MS + bar);
    expect(hook.result.current.state.kind).toBe('recording');
    const start = countInAt + bar;
    act(() => hook.result.current.onNote({ midi: 60, on: true, at: start + 10 }));
    act(() => hook.result.current.onNote({ midi: 60, on: false, at: start + bar / 2 }));
    act(() => hook.result.current.onNote({ midi: 64, on: true, at: start + (3 * bar) / 4 }));
    advance(bar);
    expect(hook.result.current.state.kind).toBe('idle');
    // The natural end leaves held notes sounding: no stop.
    expect(deps.stopSound).not.toHaveBeenCalled();
    const take = hook.result.current.take!;
    expect(take.notes).toBe(2);
    expect(take.take.steps.map((s) => s.map((n) => [n.midi, n.len]))).toEqual([
      [[60, 2]],
      [],
      [],
      [[64, 1]],
    ]);
  });

  it('Stop ends early (keeping notes, silencing the rest); Cancel throws it away', () => {
    const { hook, deps, advance, at } = setup();
    act(() => hook.result.current.record({ ...settings, bars: 2 }));
    advance(COUNT_IN_LEAD_MS + bar);
    act(() => hook.result.current.onNote({ midi: 62, on: true, at: at() }));
    act(() => hook.result.current.stop());
    expect(deps.stopSound).toHaveBeenCalledTimes(1);
    expect(hook.result.current.take!.take.steps).toHaveLength(8);
    expect(hook.result.current.take!.notes).toBe(1);

    act(() => hook.result.current.discard());
    act(() => hook.result.current.record(settings));
    act(() => hook.result.current.cancel());
    expect(hook.result.current.state.kind).toBe('idle');
    expect(hook.result.current.take).toBeNull();
  });

  it('with the metronome off, sends no clicks (the count-in is visual only)', () => {
    const { hook, deps } = setup();
    act(() => hook.result.current.record({ ...settings, metronome: false }));
    expect(deps.startMetronome).not.toHaveBeenCalled();
    expect(hook.result.current.state.kind).toBe('counting');
  });

  it('ignores notes when not recording, and a key held from before counts from the count-in', () => {
    const { hook, advance } = setup([67]);
    act(() => hook.result.current.onNote({ midi: 60, on: true, at: 1 }));
    act(() => hook.result.current.record(settings));
    advance(COUNT_IN_LEAD_MS + 2 * bar);
    // Held from a whole bar before the downbeat: dropped, like any early note.
    expect(hook.result.current.take!.notes).toBe(0);
  });

  it('reports bar and beat for the count-in and recording', () => {
    const state = {
      kind: 'recording' as const,
      startAt: 0,
      settings,
    };
    expect(position(state, 0)).toEqual({ bar: 1, beat: 1 });
    expect(position(state, bar + bar / 4)).toEqual({ bar: 2, beat: 2 });
    expect(position({ kind: 'idle' }, 0)).toBeNull();
  });
});

const CATALOG: CatalogGroup[] = [{ id: 'piano', status: 'ok', entries: [{ name: 'piano' }] }];

function drawer(opts: { code?: string } = {}) {
  const calls: unknown[][] = [];
  const insert = vi.fn();
  const recording = vi.fn();
  function Harness() {
    const [settings, setSettings] = useState<KeysSettings>({
      ...DEFAULT_KEYS_SETTINGS,
      bars: 1,
      grid: '1/4',
    });
    const [keysSound, setKeysSound] = useState<PlayerKeysSound | null>(null);
    const update = useCallback(
      (patch: Partial<KeysSettings>) => setSettings((s) => ({ ...s, ...patch })),
      [],
    );
    const player = {
      catalog: CATALOG,
      status: { kind: 'ready' },
      keysSound,
      loadKeysSound: (sound: KeysSoundTarget) =>
        setKeysSound({ id: 'k1', ...sound, state: 'ready' }),
      keyOn: (voice: number, sound: KeysSoundTarget, midi: number) =>
        calls.push(['on', voice, sound.group, sound.name, midi]),
      keyOff: (...a: unknown[]) => calls.push(['off', ...a]),
      startMetronome: (...a: unknown[]) => calls.push(['metronome', ...a]),
      playTake: (...a: unknown[]) => calls.push(['take', ...a]),
      stop: () => calls.push(['stop']),
    } as unknown as ReturnType<typeof usePlayer>;
    return (
      <KeysDrawer
        player={player}
        settings={settings}
        update={update}
        active
        code={opts.code ?? 'setcpm(96/4)'}
        insert={insert}
        onRecordingChange={recording}
      />
    );
  }
  render(<Harness />);
  return { calls, insert, recording };
}

describe('KeysDrawer recording', () => {
  it('defaults the tempo to the file’s, and locks the settings while recording', async () => {
    const { calls, recording } = drawer();
    const user = userEvent.setup();
    expect(screen.getByRole('spinbutton', { name: /Tempo/ })).toHaveValue(96);
    await user.click(screen.getByRole('button', { name: 'Record' }));
    expect(recording).toHaveBeenLastCalledWith(true);
    expect(screen.getByText(/Count-in/)).toBeInTheDocument();
    expect(calls.find((c) => c[0] === 'metronome')?.slice(2)).toEqual([96, 8]);
    for (const name of [/Tempo/, 'Bars', 'Grid', 'Key', 'Scale'])
      expect(screen.getByLabelText(name)).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'Metronome' })).toBeDisabled();
    // Escape cancels.
    fireEvent.keyDown(screen.getByRole('region', { name: 'Keys' }), { key: 'Escape' });
    expect(recording).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole('button', { name: 'Record' })).toBeEnabled();
  });

  it('Stop with nothing played says so, offers Re-record and no Insert', async () => {
    const { insert } = drawer();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Record' }));
    await user.click(screen.getByRole('button', { name: 'Stop' }));
    expect(screen.getByText('Nothing was recorded.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Re-record' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Insert' })).not.toBeInTheDocument();
    expect(insert).not.toHaveBeenCalled();
  });
});
