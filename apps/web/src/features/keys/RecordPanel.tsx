import {
  GRID_LABELS,
  GRIDS,
  MAX_BPM,
  MIN_BPM,
  SCALES,
  statedBpm,
  TAKE_BARS,
  takeCode,
  type Grid,
  type Root,
  type ScaleId,
} from '@streusel/pattern-gen';
import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/button';
import type { PitchedGroupId } from '../../protocol/player';
import { position, type RecordedTake, type RecorderState } from './useRecorder';

export const DEFAULT_BPM = 120;

/** The tempo Record starts with: the file's stated `setcpm(<bpm>/4)`, clamped, or 120. */
export function defaultBpm(code: string): number {
  const stated = statedBpm(code);
  if (stated === null) return DEFAULT_BPM;
  return Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(stated)));
}

/** What a take was recorded with (snapshotted when Record is pressed). */
export interface TakeMeta {
  group: PitchedGroupId;
  name: string;
  root: Root;
  scale: ScaleId;
}

export function codeFor(take: RecordedTake, meta: TakeMeta): string | null {
  return takeCode(take.take, {
    sound: meta.name,
    bpm: take.bpm,
    root: meta.root,
    scale: meta.scale,
  });
}

/** The tempo note shown before Insert, or null when the file is at the take's tempo. */
export function tempoNote(code: string, bpm: number): string | null {
  const stated = statedBpm(code);
  if (stated === bpm) return null;
  if (stated === null)
    return `Your file doesn’t set a tempo; this take was recorded at ${bpm} BPM and will play at the file’s tempo.`;
  return `Your file is at ${stated} BPM; this take was recorded at ${bpm} BPM and will play at the file’s tempo.`;
}

const selectClass =
  'h-8 rounded-md border border-border bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50';

/** Re-renders on each beat while counting in or recording (at most once a frame). */
function useBeat(state: RecorderState): { bar: number; beat: number } | null {
  const [now, setNow] = useState(() => performance.timeOrigin + performance.now());
  useEffect(() => {
    if (state.kind === 'idle') return;
    let frame = 0;
    let last = '';
    const tick = () => {
      const t = performance.timeOrigin + performance.now();
      const p = position(state, t);
      const key = p ? `${p.bar}.${p.beat}` : '';
      if (key !== last) {
        last = key;
        setNow(t);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [state]);
  return position(state, now);
}

/**
 * Recording controls and the take review for the Keys drawer (#100): tempo, bars, grid, metronome and
 * Record; the count-in and progress; then the take as text with Play take, Insert, Re-record, Discard.
 */
export function RecordPanel({
  state,
  take,
  meta,
  code,
  bpm,
  onBpm,
  bars,
  grid,
  metronome,
  onSettings,
  canRecord,
  playing,
  onRecord,
  onStop,
  onCancel,
  onPlayTake,
  onInsert,
  onReRecord,
  onDiscard,
}: {
  state: RecorderState;
  take: RecordedTake | null;
  meta: TakeMeta | null;
  code: string;
  bpm: number;
  onBpm(bpm: number): void;
  bars: (typeof TAKE_BARS)[number];
  grid: Grid;
  metronome: boolean;
  onSettings(patch: { bars?: (typeof TAKE_BARS)[number]; grid?: Grid; metronome?: boolean }): void;
  canRecord: boolean;
  playing: boolean;
  onRecord(): void;
  onStop(): void;
  onCancel(): void;
  onPlayTake(): void;
  onInsert(): void;
  onReRecord(): void;
  onDiscard(): void;
}) {
  const busy = state.kind !== 'idle';
  const pos = useBeat(state);
  const [bpmText, setBpmText] = useState(String(bpm));
  useEffect(() => setBpmText(String(bpm)), [bpm]);

  const commitBpm = () => {
    const n = Math.round(Number(bpmText));
    if (Number.isFinite(n)) onBpm(Math.min(MAX_BPM, Math.max(MIN_BPM, n)));
    else setBpmText(String(bpm));
  };

  const takeText = take && meta ? codeFor(take, meta) : null;
  const note = take && takeText ? tempoNote(code, take.bpm) : null;
  const gridLabel = (g: Grid) => GRID_LABELS[g];

  return (
    <div className="flex flex-col gap-2 border-t border-border pt-2">
      <div
        className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm"
        role="group"
        aria-label="Recording"
      >
        <label className="flex items-center gap-1">
          <span>Tempo</span>
          <input
            type="number"
            inputMode="numeric"
            min={MIN_BPM}
            max={MAX_BPM}
            className={`${selectClass} w-20`}
            value={bpmText}
            disabled={busy}
            onChange={(e) => setBpmText(e.target.value)}
            onBlur={commitBpm}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitBpm();
            }}
          />
          <span className="text-muted-foreground">BPM</span>
        </label>
        <label className="flex items-center gap-1">
          <span>Bars</span>
          <select
            className={selectClass}
            value={bars}
            disabled={busy}
            onChange={(e) =>
              onSettings({ bars: Number(e.target.value) as (typeof TAKE_BARS)[number] })
            }
          >
            {TAKE_BARS.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1">
          <span>Grid</span>
          <select
            className={selectClass}
            value={grid}
            disabled={busy}
            onChange={(e) => onSettings({ grid: e.target.value as Grid })}
          >
            {GRIDS.map((g) => (
              <option key={g} value={g}>
                {gridLabel(g)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1">
          <input
            type="checkbox"
            checked={metronome}
            disabled={busy}
            onChange={(e) => onSettings({ metronome: e.target.checked })}
          />
          Metronome
        </label>
        {busy ? (
          <>
            <Button size="sm" onClick={onStop}>
              Stop
            </Button>
            <Button size="sm" variant="outline" onClick={onCancel}>
              Cancel
            </Button>
          </>
        ) : (
          <Button size="sm" onClick={onRecord} disabled={!canRecord}>
            <span aria-hidden className="size-2 rounded-full bg-current" />
            Record
          </Button>
        )}
        <span className="min-w-28 tabular-nums" aria-live="polite">
          {state.kind === 'counting' && pos && (
            <>
              Count-in <strong className="text-base">{5 - pos.beat}</strong>
            </>
          )}
          {state.kind === 'recording' && pos && (
            <>
              Recording · bar {Math.min(pos.bar, state.settings.bars)} of {state.settings.bars}
              <span aria-hidden> · beat {pos.beat}</span>
            </>
          )}
        </span>
      </div>

      {take && !busy && (
        <section
          aria-label="Take"
          className="flex flex-col gap-1 rounded-md border border-border p-2"
        >
          {take.notes === 0 || !takeText ? (
            <>
              <p className="text-sm" role="status">
                Nothing was recorded.
              </p>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={onReRecord}>
                  Re-record
                </Button>
                <Button size="sm" variant="ghost" onClick={onDiscard}>
                  Discard
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm" role="status">
                {take.take.bars} {take.take.bars === 1 ? 'bar' : 'bars'} · {take.bpm} BPM ·{' '}
                {gridLabel(take.take.grid)} grid · {take.notes}{' '}
                {take.notes === 1 ? 'note' : 'notes'}
                {meta && ` · ${meta.name}, ${meta.root} ${SCALES[meta.scale].label.toLowerCase()}`}
              </p>
              {note && <p className="text-xs text-muted-foreground">{note}</p>}
              <pre
                aria-label="Take code"
                className="max-h-24 overflow-auto rounded bg-muted p-2 font-mono text-xs whitespace-pre-wrap"
              >
                {takeText}
              </pre>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={onPlayTake} disabled={playing}>
                  {playing ? 'Playing take…' : 'Play take'}
                </Button>
                <Button size="sm" onClick={onInsert}>
                  Insert
                </Button>
                <Button size="sm" variant="outline" onClick={onReRecord}>
                  Re-record
                </Button>
                <Button size="sm" variant="ghost" onClick={onDiscard}>
                  Discard
                </Button>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
