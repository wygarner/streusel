import {
  clipView,
  initialClip,
  moveEnd,
  moveStart,
  noteCount,
  quantizeClip,
  resnap,
  stepMs,
  takeCode,
  type ClipBounds,
  type ClipLimits,
  type ClipView,
  type Grid,
  type Root,
  type ScaleId,
  type Take,
  type TrackClock,
} from '@streusel/pattern-gen';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeysSound } from '../../protocol/player';
import { CaptureBuffer, type CaptureSnapshot } from './captureBuffer';
import type { NoteEvent } from './useKeys';

/** What a clip was captured with (snapshotted when Record is pressed). */
export type ClipMeta = KeysSound & { root: Root; scale: ScaleId };

/** The one open clip (#119): a snapshot of the buffer, its boundaries, tempo and grid. Memory only. */
export interface Clip {
  snapshot: CaptureSnapshot;
  bounds: ClipBounds;
  limits: ClipLimits;
  bpm: number;
  grid: Grid;
  /** The start is on the playing track's bar line (dropped when the tempo changes). */
  aligned: boolean;
  meta: ClipMeta;
  /** Inserted or saved as a pattern: replacing or closing it then doesn't ask. */
  inserted: boolean;
  saved: boolean;
}

/** A clip and everything derived from it. */
export interface ClipState extends Clip {
  take: Take;
  /** Steps between the boundaries. */
  length: number;
  view: ClipView | null;
  /** The code Insert and Save as pattern use, or null when no note is inside the boundaries. */
  code: string | null;
  notes: number;
}

const codeOptions = (clip: Clip) => ({
  sound: clip.meta.name,
  bpm: clip.bpm,
  root: clip.meta.root,
  scale: clip.meta.scale,
});

/** The derived parts of a clip: pure, so the editor and tests agree. */
export function deriveClip(clip: Clip): ClipState {
  const opts = { ...clip.bounds, bpm: clip.bpm, grid: clip.grid };
  const take = quantizeClip(clip.snapshot.events, opts);
  const view = clipView(
    clip.snapshot.events,
    { ...opts, from: clip.snapshot.from, to: clip.snapshot.to },
    codeOptions(clip),
  );
  return {
    ...clip,
    take,
    length: view?.length ?? 1,
    view,
    code: takeCode(take, codeOptions(clip)),
    notes: noteCount(take),
  };
}

const UPDATE_FILL_MS = 1000;

/**
 * Always-on capture for the Keys drawer (#119): a memory-only buffer of the last 30 seconds while
 * `enabled`, Pause and Clear, and Record, which turns the buffer into the one open clip the user then
 * trims. Disabling (closing the drawer, leaving Create) drops the buffer, the clip and Pause.
 */
export function useCapture({
  enabled,
  now = () => performance.timeOrigin + performance.now(),
  trackClock,
}: {
  enabled: boolean;
  now?(): number;
  /** Where Create's playing track is, or null: stamped on each press (#119, PR C). */
  trackClock?(): TrackClock | null;
}) {
  const buffer = useRef(new CaptureBuffer());
  const [paused, setPausedState] = useState(false);
  const [filled, setFilled] = useState(0);
  const [clip, setClip] = useState<Clip | null>(null);
  const nowRef = useRef(now);
  nowRef.current = now;
  const clockRef = useRef(trackClock);
  clockRef.current = trackClock;

  useEffect(() => {
    if (enabled) return;
    buffer.current.clear();
    buffer.current.setPaused(false);
    setPausedState(false);
    setFilled(0);
    setClip(null);
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const update = () => setFilled(buffer.current.filled(nowRef.current()));
    update();
    const timer = setInterval(update, UPDATE_FILL_MS);
    return () => clearInterval(timer);
  }, [enabled]);

  /** The note listener `useKeys` calls for every press and release. */
  const onNote = useCallback(
    (e: NoteEvent) => {
      if (!enabled) return;
      if (e.on) buffer.current.noteOn(e.midi, e.at, clockRef.current?.() ?? null);
      else buffer.current.noteOff(e.midi, e.at);
    },
    [enabled],
  );

  const setPaused = useCallback((next: boolean) => {
    buffer.current.setPaused(next);
    setPausedState(next);
  }, []);

  const clear = useCallback(() => {
    buffer.current.clear();
    setFilled(0);
  }, []);

  /** Turns the buffer into the open clip. False (and no clip) when nothing was played in the window. */
  const record = useCallback(
    (meta: ClipMeta, opts: { fallbackBpm: number; grid: Grid }): boolean => {
      const at = nowRef.current();
      const snapshot = buffer.current.snapshot(at);
      const first = initialClip(snapshot.events, { ...opts, snapshotAt: at });
      if (!first) return false;
      const { bpm, aligned, ...bounds } = first;
      setClip({
        snapshot,
        bounds,
        limits: {
          min: Math.min(snapshot.from, bounds.startAt),
          max: Math.max(snapshot.to, bounds.endAt),
        },
        bpm,
        grid: opts.grid,
        aligned,
        meta,
        inserted: false,
        saved: false,
      });
      return true;
    },
    [],
  );

  const edit = useCallback((change: (c: Clip) => Clip) => setClip((c) => (c ? change(c) : c)), []);

  const moveBoundary = useCallback(
    (which: 'start' | 'end', delta: number) =>
      edit((c) => {
        const move = which === 'start' ? moveStart : moveEnd;
        const bounds = move(c.bounds, delta, { bpm: c.bpm, grid: c.grid }, c.limits);
        return bounds === c.bounds ? c : { ...c, bounds, inserted: false, saved: false };
      }),
    [edit],
  );

  /**
   * Drags a boundary to epoch time `t`: the grid step nearest it, or the furthest one allowed on the way.
   * An absolute target, worked out from the clip as it is when applied, so several pointer moves before
   * a render can't add up.
   */
  const moveBoundaryTo = useCallback(
    (which: 'start' | 'end', t: number) =>
      edit((c) => {
        const move = which === 'start' ? moveStart : moveEnd;
        const at = which === 'start' ? c.bounds.startAt : c.bounds.endAt;
        let delta = Math.round((t - at) / stepMs(c.bpm, c.grid));
        for (; delta !== 0; delta -= Math.sign(delta)) {
          const bounds = move(c.bounds, delta, { bpm: c.bpm, grid: c.grid }, c.limits);
          if (bounds !== c.bounds) return { ...c, bounds, inserted: false, saved: false };
        }
        return c;
      }),
    [edit],
  );

  const setClipTempo = useCallback(
    (bpm: number) =>
      edit((c) =>
        bpm === c.bpm
          ? c
          : {
              ...c,
              bpm,
              bounds: resnap(c.bounds, bpm, c.grid),
              aligned: false,
              inserted: false,
              saved: false,
            },
      ),
    [edit],
  );

  const setClipGrid = useCallback(
    (grid: Grid) =>
      edit((c) =>
        grid === c.grid
          ? c
          : { ...c, grid, bounds: resnap(c.bounds, c.bpm, grid), inserted: false, saved: false },
      ),
    [edit],
  );

  const discard = useCallback(() => setClip(null), []);
  const markInserted = useCallback(() => edit((c) => ({ ...c, inserted: true })), [edit]);
  const markSaved = useCallback(() => edit((c) => ({ ...c, saved: true })), [edit]);

  const state = useMemo(() => (clip ? deriveClip(clip) : null), [clip]);

  return {
    onNote,
    paused,
    setPaused,
    clear,
    filled,
    clip: state,
    record,
    moveBoundary,
    moveBoundaryTo,
    setClipTempo,
    setClipGrid,
    discard,
    markInserted,
    markSaved,
  };
}
