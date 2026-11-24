import {
  CAPTURE_WINDOW_MS,
  GRID_LABELS,
  GRIDS,
  MAX_BPM,
  MIN_BPM,
  statedBpm,
  type Grid,
} from '@streusel/pattern-gen';
import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/button';

export const DEFAULT_BPM = 120;

/** The tempo new clips start with: the file's stated `setcpm(<bpm>/4)`, clamped, or 120. */
export function defaultBpm(code: string): number {
  const stated = statedBpm(code);
  if (stated === null) return DEFAULT_BPM;
  return Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(stated)));
}

/** The tempo note shown before Insert, or null when the file is at the clip's tempo. */
export function tempoNote(code: string, bpm: number): string | null {
  const stated = statedBpm(code);
  if (stated === bpm) return null;
  if (stated === null)
    return `Your file doesn’t set a tempo; this clip is at ${bpm} BPM and will play at the file’s tempo.`;
  return `Your file is at ${stated} BPM; this clip is at ${bpm} BPM and will play at the file’s tempo.`;
}

const fieldClass =
  'h-8 rounded-md border border-border bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50';

/**
 * The capture strip of the Keys drawer (#119): the always-on capture indicator with Pause and Clear,
 * the tempo and grid new clips start with, the metronome, and Record.
 */
export function RecordPanel({
  paused,
  filledMs,
  onPause,
  onClear,
  bpm,
  onBpm,
  grid,
  metronome,
  onSettings,
  canRecord,
  onRecord,
  message,
}: {
  paused: boolean;
  /** How much of the 30-second window has playing in it. */
  filledMs: number;
  onPause(paused: boolean): void;
  onClear(): void;
  bpm: number;
  onBpm(bpm: number): void;
  grid: Grid;
  metronome: boolean;
  onSettings(patch: { grid?: Grid; metronome?: boolean }): void;
  canRecord: boolean;
  onRecord(): void;
  /** A short status after Record or Clear, announced politely. */
  message: string | null;
}) {
  const [bpmText, setBpmText] = useState(String(bpm));
  useEffect(() => setBpmText(String(bpm)), [bpm]);
  const commitBpm = () => {
    const n = Math.round(Number(bpmText));
    if (Number.isFinite(n) && bpmText.trim() !== '') onBpm(Math.min(MAX_BPM, Math.max(MIN_BPM, n)));
    else setBpmText(String(bpm));
  };
  const seconds = Math.round(filledMs / 1000);
  const windowSeconds = CAPTURE_WINDOW_MS / 1000;

  return (
    <div className="flex flex-col gap-2 border-t border-border pt-2">
      <div
        className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm"
        role="group"
        aria-label="Capture"
      >
        <span className="flex items-center gap-1.5 font-medium" data-testid="capture-indicator">
          <span
            aria-hidden
            className={
              paused ? 'size-2 rounded-sm bg-muted-foreground' : 'size-2 rounded-full bg-red-500'
            }
          />
          {paused ? 'Capture paused' : `Last ${windowSeconds} s`}
          <span aria-hidden className="font-normal text-muted-foreground tabular-nums">
            ({seconds} s kept)
          </span>
        </span>
        <Button size="sm" variant="outline" aria-pressed={paused} onClick={() => onPause(!paused)}>
          {paused ? 'Resume capture' : 'Pause capture'}
        </Button>
        <Button size="sm" variant="ghost" onClick={onClear}>
          Clear
        </Button>
        <label className="flex items-center gap-1">
          <span>Tempo</span>
          <input
            type="number"
            inputMode="numeric"
            min={MIN_BPM}
            max={MAX_BPM}
            className={`${fieldClass} w-20`}
            value={bpmText}
            onChange={(e) => setBpmText(e.target.value)}
            onBlur={commitBpm}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitBpm();
            }}
          />
          <span className="text-muted-foreground">BPM</span>
        </label>
        <label className="flex items-center gap-1">
          <span>Grid</span>
          <select
            className={fieldClass}
            value={grid}
            onChange={(e) => onSettings({ grid: e.target.value as Grid })}
          >
            {GRIDS.map((g) => (
              <option key={g} value={g}>
                {GRID_LABELS[g]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1">
          <input
            type="checkbox"
            checked={metronome}
            onChange={(e) => onSettings({ metronome: e.target.checked })}
          />
          Metronome
        </label>
        <Button size="sm" onClick={onRecord} disabled={!canRecord}>
          <span aria-hidden className="size-2 rounded-full bg-current" />
          Record
        </Button>
      </div>
      <p className="sr-only" aria-live="polite">
        {paused ? 'Capture paused.' : `Capturing the last ${windowSeconds} seconds of playing.`}
      </p>
      {message && (
        <p className="text-sm" role="status">
          {message}
        </p>
      )}
    </div>
  );
}
