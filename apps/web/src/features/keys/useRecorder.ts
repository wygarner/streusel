import {
  barMs,
  noteCount,
  quantizeTake,
  type Grid,
  type KeyEvent,
  type Take,
} from '@streusel/pattern-gen';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { NoteEvent } from './useKeys';

/** How far ahead the count-in starts, so the first click is never late. */
export const COUNT_IN_LEAD_MS = 150;
const BEATS_PER_BAR = 4;

export interface RecordSettings {
  bpm: number;
  bars: number;
  grid: Grid;
  metronome: boolean;
}

export type RecorderState =
  | { kind: 'idle' }
  /** Counting in: `countInAt` is the first click, `startAt` the downbeat (epoch ms). */
  | { kind: 'counting'; countInAt: number; startAt: number; settings: RecordSettings }
  | { kind: 'recording'; startAt: number; settings: RecordSettings };

export interface RecordedTake {
  take: Take;
  bpm: number;
  notes: number;
  /** Code inserted? (Then replacing or discarding it doesn't ask.) */
  inserted: boolean;
}

export interface RecorderDeps {
  /** Epoch ms now (the clock key events and the metronome share). */
  now(): number;
  /** Starts the metronome clicks, or nothing when it's off. */
  startMetronome(startAt: number, bpm: number, beats: number): void;
  /** Stops anything the drawer's player is sounding (metronome clicks still to come). */
  stopSound(): void;
  /** Notes held right now: they start at the downbeat if still held when recording starts. */
  heldNotes(): number[];
}

/** Where the count-in or recording is: beat 0–3 of bar 1… (count-in is bar 0). */
export function position(state: RecorderState, now: number): { bar: number; beat: number } | null {
  if (state.kind === 'idle') return null;
  const beatMs = barMs(state.settings.bpm) / BEATS_PER_BAR;
  const origin = state.kind === 'counting' ? state.countInAt : state.startAt;
  const beats = Math.max(0, Math.floor((now - origin) / beatMs));
  const bar = Math.floor(beats / BEATS_PER_BAR) + (state.kind === 'counting' ? 0 : 1);
  return { bar, beat: (beats % BEATS_PER_BAR) + 1 };
}

/**
 * Live recording for the Keys drawer (#100): a one-bar count-in, then the chosen number of bars, then
 * it stops by itself. Every note's start and end come from key events (epoch ms), so audio latency
 * can't move a note. The take lives only in memory.
 */
export function useRecorder(deps: RecorderDeps) {
  const [state, setState] = useState<RecorderState>({ kind: 'idle' });
  const [take, setTake] = useState<RecordedTake | null>(null);
  const events = useRef<KeyEvent[]>([]);
  const open = useRef(new Map<number, KeyEvent>());
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const stateRef = useRef(state);
  stateRef.current = state;
  const depsRef = useRef(deps);
  depsRef.current = deps;

  const clearTimers = () => {
    for (const t of timers.current) clearTimeout(t);
    timers.current = [];
  };

  const finish = useCallback((endAt: number, early: boolean) => {
    const current = stateRef.current;
    if (current.kind === 'idle') return;
    clearTimers();
    // Ending early silences the clicks still to come; at the natural end there are none left, and
    // notes still held keep sounding.
    if (early) depsRef.current.stopSound();
    const { settings, startAt } = current;
    const result = quantizeTake(events.current, {
      bpm: settings.bpm,
      bars: settings.bars,
      grid: settings.grid,
      startAt,
      endAt: Math.max(startAt, endAt),
    });
    events.current = [];
    open.current.clear();
    setState({ kind: 'idle' });
    setTake({ take: result, bpm: settings.bpm, notes: noteCount(result), inserted: false });
  }, []);

  /** Records a note event while counting in or recording (the listener `useKeys` calls). */
  const onNote = useCallback((e: NoteEvent) => {
    if (stateRef.current.kind === 'idle') return;
    if (e.on) {
      const ev: KeyEvent = { midi: e.midi, on: e.at, off: null };
      // The same note pressed again (e.g. by another chord) ends its earlier one.
      const previous = open.current.get(e.midi);
      if (previous && previous.off === null) previous.off = e.at;
      events.current.push(ev);
      open.current.set(e.midi, ev);
    } else {
      const ev = open.current.get(e.midi);
      if (ev && ev.off === null) ev.off = e.at;
      open.current.delete(e.midi);
    }
  }, []);

  const record = useCallback(
    (settings: RecordSettings) => {
      if (stateRef.current.kind !== 'idle') return;
      const d = depsRef.current;
      const bar = barMs(settings.bpm);
      const countInAt = d.now() + COUNT_IN_LEAD_MS;
      const startAt = countInAt + bar;
      const endAt = startAt + settings.bars * bar;
      events.current = [];
      open.current.clear();
      // A key already held counts as pressed at the start of the count-in (it's dropped unless it
      // lands near the downbeat, like any early note).
      for (const midi of d.heldNotes()) onNote({ midi, on: true, at: countInAt });
      if (settings.metronome)
        d.startMetronome(countInAt, settings.bpm, BEATS_PER_BAR * (1 + settings.bars));
      setState({ kind: 'counting', countInAt, startAt, settings });
      timers.current.push(
        setTimeout(
          () => setState({ kind: 'recording', startAt, settings }),
          Math.max(0, startAt - d.now()),
        ),
        setTimeout(() => finish(endAt, false), Math.max(0, endAt - d.now())),
      );
    },
    [finish, onNote],
  );

  /** Ends early, keeping what was played (the rest of the bars are rests). */
  const stop = useCallback(() => finish(depsRef.current.now(), true), [finish]);

  /** Throws the recording away. */
  const cancel = useCallback(() => {
    if (stateRef.current.kind === 'idle') return;
    clearTimers();
    depsRef.current.stopSound();
    events.current = [];
    open.current.clear();
    setState({ kind: 'idle' });
  }, []);

  const discard = useCallback(() => setTake(null), []);
  const markInserted = useCallback(() => setTake((t) => (t ? { ...t, inserted: true } : t)), []);

  useEffect(() => clearTimers, []);

  return { state, take, record, stop, cancel, discard, markInserted, onNote };
}
