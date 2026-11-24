import {
  GRID_LABELS,
  GRID_STEPS,
  GRIDS,
  MAX_BPM,
  MIN_BPM,
  SCALES,
  stepMs,
  type ClipView,
  type Grid,
} from '@streusel/pattern-gen';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '../../components/ui/button';
import { cn } from '../../lib/utils';
import { KeysSound as KeysSoundSchema } from '../../protocol/player';
import type { usePlayer } from '../player/usePlayer';
import { tempoNote } from './RecordPanel';
import type { ClipState } from './useCapture';

const fieldClass =
  'h-8 rounded-md border border-border bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50';

/** "bar 2, beat 1, step 3" for a step counted from bar 1 of `stepsPerBar`-step bars. */
export function stepLabel(step: number, stepsPerBar: number): string {
  const perBeat = stepsPerBar / 4;
  const bar = Math.floor(step / stepsPerBar) + 1;
  const inBar = step - (bar - 1) * stepsPerBar;
  const beat = Math.floor(inBar / perBeat) + 1;
  const sub = Math.floor(inBar - (beat - 1) * perBeat) + 1;
  return perBeat > 1 ? `bar ${bar}, beat ${beat}, step ${sub}` : `bar ${bar}, beat ${beat}`;
}

type Mode = 'stopped' | 'playing' | 'paused';

/** Restarts a playing clip at most this often while its boundaries, tempo or grid change. */
const RESTART_MS = 150;

/**
 * Plays the clip through the preview-only player (#119): from a position, looping or once; Pause
 * holds the position, Stop returns to the start. The position while playing comes from the player's
 * `playing.at` and the clip's tempo.
 */
function useClipPlayback(
  player: ReturnType<typeof usePlayer>,
  clip: ClipState,
  loop: boolean,
  stopCreate: () => void,
  stopPlayer: () => void,
) {
  const [mode, setMode] = useState<Mode>('stopped');
  const [position, setPosition] = useState(0);
  const [failed, setFailed] = useState(false);
  const take = useRef<{ id: string; from: number } | null>(null);
  const step = stepMs(clip.bpm, clip.grid);
  const total = clip.take.steps.length;

  /** Where playback is now, in clip steps (0 to length − 1). */
  const current = useCallback((): number => {
    const t = take.current;
    if (mode !== 'playing' || !t) return position;
    const at = player.takeStart?.id === t.id ? player.takeStart.at : null;
    if (at === null) return t.from;
    let p = t.from + (performance.timeOrigin + performance.now() - at) / step;
    p = loop ? ((p % total) + total) % total : Math.min(p, total - 1);
    return Math.min(Math.max(0, p), clip.length - 1);
  }, [mode, position, player.takeStart, step, loop, total, clip.length]);

  const play = useCallback(
    (from: number) => {
      const start = Math.min(Math.max(0, Math.floor(from)), clip.length - 1);
      stopCreate();
      setFailed(false);
      const id = player.playTake({
        ...KeysSoundSchema.parse({ group: clip.meta.group, name: clip.meta.name }),
        bpm: clip.bpm,
        grid: clip.grid,
        bars: clip.take.bars,
        root: clip.meta.root,
        scale: clip.meta.scale,
        steps: clip.take.steps,
        from: start,
        loop,
      });
      take.current = id ? { id, from: start } : null;
      setPosition(start);
      setMode(id ? 'playing' : 'stopped');
    },
    [clip, loop, player, stopCreate],
  );

  const pause = useCallback(() => {
    const at = current();
    stopPlayer();
    take.current = null;
    setPosition(Math.floor(at));
    setMode('paused');
  }, [current, stopPlayer]);

  const stop = useCallback(() => {
    if (mode === 'playing') stopPlayer();
    take.current = null;
    setPosition(0);
    setMode('stopped');
  }, [mode, stopPlayer]);

  const seek = useCallback(
    (to: number) => {
      const s = Math.min(Math.max(0, Math.floor(to)), clip.length - 1);
      if (mode === 'playing') play(s);
      else setPosition(s);
    },
    [clip.length, mode, play],
  );

  // A pass that ended by itself (Loop off), or a failure, returns to the start.
  useEffect(() => {
    if (mode !== 'playing') return;
    const kind = player.status.kind;
    if (kind === 'playing' || kind === 'starting') return;
    if (kind === 'error') setFailed(true);
    take.current = null;
    setPosition(0);
    setMode('stopped');
  }, [mode, player.status.kind]);

  // Editing a playing clip restarts it from where it is, at most every RESTART_MS. Only a change of
  // the clip's shape runs this (the latest callbacks come from refs), so another change meanwhile (such
  // as the player reporting when the take started) can't cancel a pending restart.
  const latest = useRef({ mode, current, play, length: clip.length });
  latest.current = { mode, current, play, length: clip.length };
  const shape = `${clip.bounds.startAt}:${clip.bounds.endAt}:${clip.bpm}:${clip.grid}:${loop}`;
  const lastShape = useRef(shape);
  useEffect(() => {
    if (lastShape.current === shape) return;
    lastShape.current = shape;
    const now = latest.current;
    if (now.mode !== 'playing') {
      setPosition((p) => Math.min(p, now.length - 1));
      return;
    }
    const from = now.current();
    const timer = setTimeout(() => latest.current.play(from), RESTART_MS);
    return () => clearTimeout(timer);
  }, [shape]);

  // Re-render each frame while playing, for the playhead.
  const [, setFrame] = useState(0);
  useEffect(() => {
    if (mode !== 'playing') return;
    let raf = 0;
    const tick = () => {
      setFrame((f) => f + 1);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mode]);

  return { mode, position: current(), failed, play, pause, stop, seek };
}

/** One boundary handle on the code: focusable, arrow keys move it a step, dragging snaps to tokens. */
function Handle({
  which,
  valueNow,
  valueMax,
  label,
  onMove,
  onDragTo,
}: {
  which: 'start' | 'end';
  valueNow: number;
  valueMax: number;
  label: string;
  onMove(delta: number): void;
  onDragTo(target: { step: number; len: number }): void;
}) {
  const dragging = useRef(false);
  return (
    <span
      role="slider"
      tabIndex={0}
      aria-label={which === 'start' ? 'Clip start' : 'Clip end'}
      aria-orientation="horizontal"
      aria-valuemin={0}
      aria-valuemax={valueMax}
      aria-valuenow={valueNow}
      aria-valuetext={label}
      data-handle={which}
      className="mx-px inline-block h-4 w-1.5 cursor-ew-resize touch-none rounded-sm bg-primary align-middle focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      onKeyDown={(e) => {
        const delta =
          e.key === 'ArrowLeft' || e.key === 'ArrowDown'
            ? -1
            : e.key === 'ArrowRight' || e.key === 'ArrowUp'
              ? 1
              : 0;
        if (delta === 0) return;
        e.preventDefault();
        e.stopPropagation();
        onMove(delta);
      }}
      onPointerDown={(e) => {
        dragging.current = true;
        e.currentTarget.setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!dragging.current) return;
        const el = document
          .elementsFromPoint?.(e.clientX, e.clientY)
          .find((n) => n instanceof HTMLElement && n.dataset.step !== undefined) as
          HTMLElement | undefined;
        if (el) onDragTo({ step: Number(el.dataset.step), len: Number(el.dataset.len) });
      }}
      onPointerUp={() => {
        dragging.current = false;
      }}
    />
  );
}

/**
 * The clip's code with its two handles (#119): tokens outside the handles are dimmed and struck
 * through (they won't be inserted), the token playing now is marked, and clicking a token inside the
 * handles moves the position there.
 */
export function ClipCode({
  view,
  stepsPerBar,
  playStep,
  onSeek,
  onMoveStart,
  onMoveEnd,
}: {
  view: ClipView;
  stepsPerBar: number;
  /** The step playing (or the paused position), or null. */
  playStep: number | null;
  onSeek(step: number): void;
  onMoveStart(delta: number): void;
  onMoveEnd(delta: number): void;
}) {
  const total = view.spans.reduce((n, s) => n + s.len, 0);
  const inside = view.spans.filter((s) => s.inside);
  const first = inside[0];
  const last = inside[inside.length - 1];
  const dimmedAt = (offset: number) =>
    first && last && (offset < first.start || offset >= last.end) ? DIMMED : undefined;

  const parts: ReactNode[] = [];
  let cursor = 0;
  const text = (from: number, to: number) => {
    if (to > from)
      parts.push(
        <span key={`t${from}`} className={dimmedAt(from)}>
          {view.code.slice(from, to)}
        </span>,
      );
  };
  for (const span of view.spans) {
    text(cursor, span.start);
    if (span === first)
      parts.push(
        <Handle
          key="start"
          which="start"
          valueNow={view.stepsBefore}
          valueMax={total}
          label={`Start: ${stepLabel(view.stepsBefore, stepsPerBar)}`}
          onMove={onMoveStart}
          onDragTo={({ step }) => step !== 0 && onMoveStart(step)}
        />,
      );
    const playing =
      playStep !== null && span.inside && span.step <= playStep && playStep < span.step + span.len;
    parts.push(
      <span
        key={`s${span.start}`}
        data-step={span.step}
        data-len={span.len}
        data-inside={span.inside ? '' : undefined}
        aria-current={playing ? 'true' : undefined}
        className={cn(
          span.inside ? 'cursor-pointer rounded-sm hover:bg-muted' : DIMMED,
          playing && 'bg-primary/20 underline decoration-2 underline-offset-2',
        )}
        onClick={span.inside ? () => onSeek(span.step) : undefined}
      >
        {view.code.slice(span.start, span.end)}
      </span>,
    );
    if (span === last)
      parts.push(
        <Handle
          key="end"
          which="end"
          valueNow={view.stepsBefore + view.length}
          valueMax={total}
          label={`End: ${stepLabel(view.stepsBefore + view.length, stepsPerBar)}`}
          onMove={onMoveEnd}
          onDragTo={({ step, len }) => {
            const delta = step + len - view.length;
            if (delta !== 0) onMoveEnd(delta);
          }}
        />,
      );
    cursor = span.end;
  }
  text(cursor, view.code.length);

  return (
    <div className="flex flex-col gap-1">
      <code
        aria-label="Clip code"
        className="max-h-32 overflow-auto rounded bg-muted p-2 font-mono text-xs break-all whitespace-pre-wrap"
      >
        {parts}
      </code>
      <p className="text-xs text-muted-foreground">
        Drag the handles, or focus one and use the arrow keys. Struck-through code isn’t inserted.
      </p>
    </div>
  );
}

const DIMMED = 'opacity-50 line-through decoration-dotted';

/**
 * The clip editor (#119): summary, the code with handles, transport (Play/Pause, Stop, Loop, position),
 * the clip's own Tempo and Grid, and Insert, Save as pattern and Discard.
 */
export function ClipEditor({
  clip,
  player,
  fileCode,
  stopCreate,
  stopPlayer,
  onMoveBoundary,
  onTempo,
  onGrid,
  onInsert,
  onSave,
  onDiscard,
}: {
  clip: ClipState;
  player: ReturnType<typeof usePlayer>;
  fileCode: string;
  stopCreate(): void;
  /** Stops the drawer's player (and restarts the metronome if it's on). */
  stopPlayer(): void;
  onMoveBoundary(which: 'start' | 'end', delta: number): void;
  onTempo(bpm: number): void;
  onGrid(grid: Grid): void;
  onInsert(code: string): void;
  /** Save as pattern; the button is left out without it. */
  onSave?(code: string): void;
  onDiscard(): void;
}) {
  const [loop, setLoop] = useState(true);
  const playback = useClipPlayback(player, clip, loop, stopCreate, stopPlayer);
  const per = GRID_STEPS[clip.grid];
  const [bpmText, setBpmText] = useState(String(clip.bpm));
  useEffect(() => setBpmText(String(clip.bpm)), [clip.bpm]);
  const commitBpm = () => {
    const n = Math.round(Number(bpmText));
    if (Number.isFinite(n) && bpmText.trim() !== '')
      onTempo(Math.min(MAX_BPM, Math.max(MIN_BPM, n)));
    else setBpmText(String(clip.bpm));
  };

  // Leaving the editor (discard, replace, close) stops its sound.
  const { mode, stop } = playback;
  const stopRef = useRef(stop);
  stopRef.current = stop;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  useEffect(
    () => () => {
      if (modeRef.current === 'playing') stopRef.current();
    },
    [],
  );

  const note = clip.code ? tempoNote(fileCode, clip.bpm) : null;
  const bars = clip.take.bars;
  const position = Math.floor(playback.position);
  const view = clip.view;

  return (
    <section
      aria-label="Clip"
      className="flex flex-col gap-2 rounded-md border border-border p-2"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onDiscard();
        }
      }}
    >
      <p className="text-sm" role="status">
        {bars} {bars === 1 ? 'bar' : 'bars'} · {clip.bpm} BPM · {GRID_LABELS[clip.grid]} grid ·{' '}
        {clip.meta.name} · {clip.notes} {clip.notes === 1 ? 'note' : 'notes'}
        <span className="text-muted-foreground">
          {' '}
          · {clip.meta.root} {SCALES[clip.meta.scale].label.toLowerCase()}
          {clip.aligned && ' · starts on the track’s bar line'}
        </span>
      </p>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
      {view && (
        <ClipCode
          view={view}
          stepsPerBar={per}
          playStep={mode === 'stopped' ? null : position}
          onSeek={playback.seek}
          onMoveStart={(d) => onMoveBoundary('start', d)}
          onMoveEnd={(d) => onMoveBoundary('end', d)}
        />
      )}
      <div
        className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm"
        role="group"
        aria-label="Clip playback"
      >
        {mode === 'playing' ? (
          <Button size="sm" variant="outline" onClick={playback.pause}>
            Pause
          </Button>
        ) : (
          <Button
            size="sm"
            variant="outline"
            onClick={() => playback.play(position)}
            disabled={!clip.code}
          >
            Play clip
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={playback.stop} disabled={mode === 'stopped'}>
          Stop
        </Button>
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} />
          Loop
        </label>
        <label className="flex min-w-40 flex-1 items-center gap-2">
          <span>Position</span>
          <input
            type="range"
            className="flex-1"
            min={0}
            max={Math.max(0, clip.length - 1)}
            step={1}
            value={position}
            aria-valuetext={stepLabel(position, per)}
            onChange={(e) => playback.seek(Number(e.target.value))}
          />
        </label>
        {playback.failed && (
          <span role="alert" className="text-destructive">
            Couldn’t play this clip.
          </span>
        )}
      </div>
      <div
        className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm"
        role="group"
        aria-label="Clip timing"
      >
        <label className="flex items-center gap-1">
          <span>Clip tempo</span>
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
          <span>Clip grid</span>
          <select
            className={fieldClass}
            value={clip.grid}
            onChange={(e) => onGrid(e.target.value as Grid)}
          >
            {GRIDS.map((g) => (
              <option key={g} value={g}>
                {GRID_LABELS[g]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!clip.code && (
        <p className="text-sm text-muted-foreground" role="status">
          No notes between the handles.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => clip.code && onInsert(clip.code)} disabled={!clip.code}>
          Insert
        </Button>
        {onSave && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => clip.code && onSave(clip.code)}
            disabled={!clip.code}
          >
            Save as pattern
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={onDiscard}>
          Discard
        </Button>
      </div>
    </section>
  );
}
