import {
  GRID_LABELS,
  GRID_STEPS,
  GRIDS,
  MAX_BPM,
  MIN_BPM,
  SCALES,
  stepMs,
  type ClipSpan,
  type ClipView,
  type Grid,
} from '@streusel/pattern-gen';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { Button } from '../../components/ui/button';
import { cn } from '../../lib/utils';
import { KeysSound as KeysSoundSchema } from '../../protocol/player';
import type { usePlayer } from '../player/usePlayer';
import { tempoNote } from './RecordPanel';
import { stepLabel } from './clipLabels';
import { ClipTimeline } from './ClipTimeline';
import type { ClipState } from './useCapture';

const fieldClass =
  'h-8 rounded-md border border-border bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50';

type Mode = 'stopped' | 'playing' | 'paused';

/** Restarts a playing clip at most this often while its boundaries, tempo or grid change. */
const RESTART_MS = 150;

/** A take being played, as it was sent: edits reach it only when it restarts. */
interface PlayingTake {
  id: string;
  from: number;
  /** The clip's start (epoch ms), its step in ms and its length in steps. */
  startAt: number;
  step: number;
  length: number;
  /** Steps in a pass: the length padded to whole bars. */
  total: number;
  loop: boolean;
}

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
  const take = useRef<PlayingTake | null>(null);
  const step = stepMs(clip.bpm, clip.grid);
  const total = clip.take.steps.length;

  /**
   * Where playback is now, in clip steps (0 to length − 1). It is worked out in the take being heard and
   * kept at its time, so moving a boundary doesn't carry it along, only into the new boundaries.
   */
  const { startAt } = clip.bounds;
  const current = useCallback((): number => {
    const t = take.current;
    if (mode !== 'playing' || !t) return position;
    const at = player.takeStart?.id === t.id ? player.takeStart.at : null;
    let p = t.from;
    if (at !== null) {
      p += (performance.timeOrigin + performance.now() - at) / t.step;
      if (t.loop) p = ((p % t.total) + t.total) % t.total;
    }
    p = Math.min(Math.max(0, p), t.length - 1);
    if (t.startAt !== startAt || t.step !== step) {
      // Epoch times are only exact to a fraction of a µs: don't let a whole step round down.
      p = (t.startAt - startAt + p * t.step) / step + 1e-4;
    }
    return Math.min(Math.max(0, p), clip.length - 1);
  }, [mode, position, player.takeStart, startAt, step, clip.length]);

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
      take.current = id
        ? {
            id,
            from: start,
            startAt: clip.bounds.startAt,
            step,
            length: clip.length,
            total,
            loop,
          }
        : null;
      setPosition(start);
      setMode(id ? 'playing' : 'stopped');
    },
    [clip, loop, player, step, stopCreate, total],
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
    const timer = setTimeout(() => {
      // Paused, stopped or ended meanwhile: nothing to restart.
      if (latest.current.mode === 'playing') latest.current.play(latest.current.current());
    }, RESTART_MS);
    return () => clearTimeout(timer);
  }, [shape]);

  // Moving the start boundary keeps a held position at its time, or takes it along once passed.
  const lastStart = useRef({ startAt: clip.bounds.startAt, step });
  useLayoutEffect(() => {
    const was = lastStart.current;
    lastStart.current = { startAt: clip.bounds.startAt, step };
    const moved = Math.round((clip.bounds.startAt - was.startAt) / step);
    if (moved === 0 || was.step !== step || latest.current.mode !== 'paused') return;
    setPosition((p) => Math.min(Math.max(0, p - moved), latest.current.length - 1));
  }, [clip.bounds.startAt, step]);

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

/** One boundary handle on the code: focusable, arrow keys move it a step, and it starts a drag. */
function Handle({
  which,
  valueNow,
  valueMax,
  label,
  onMove,
  onDragStart,
}: {
  which: 'start' | 'end';
  valueNow: number;
  valueMax: number;
  label: string;
  onMove(delta: number): void;
  onDragStart(pointerId: number): void;
}) {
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
        if (e.button === 0) onDragStart(e.pointerId);
      }}
    />
  );
}

/**
 * The clip's code with its two handles (#119): tokens outside the handles are dimmed and struck
 * through (they won't be inserted), the token playing now is marked, and clicking a token inside the
 * handles moves the position there. Dragging a handle snaps to tokens.
 */
export function ClipCode({
  view,
  stepsPerBar,
  step: stepLength,
  playStep,
  onSeek,
  onMoveStart,
  onMoveEnd,
  onDragBoundary,
}: {
  view: ClipView;
  stepsPerBar: number;
  /** One grid step in ms. */
  step: number;
  /** The step playing (or the paused position), or null. */
  playStep: number | null;
  onSeek(step: number): void;
  onMoveStart(delta: number): void;
  onMoveEnd(delta: number): void;
  /** Drags a boundary to an epoch time. */
  onDragBoundary(which: 'start' | 'end', t: number): void;
}) {
  const box = useRef<HTMLElement>(null);
  // While a handle is dragged the text stays as it was when the drag began, and only the handles and the
  // dimming move: rewriting it would move the segments out from under the pointer. The boundaries
  // themselves (the summary, the timeline) change live, and the code is rewritten on release.
  // The pointer is captured by the box: moving a handle's node would drop its own capture.
  const [drag, setDrag] = useState<{ which: 'start' | 'end'; view: ClipView } | null>(null);
  const segments = useRef<
    { left: number; right: number; top: number; bottom: number; step: number; len: number }[]
  >([]);
  const startOf = (v: ClipView) => v.viewStart + v.stepsBefore * stepLength;
  const shown = drag?.view ?? view;
  const endDrag = () => setDrag(null);

  const total = view.spans.reduce((n, s) => n + s.len, 0);
  // The boundaries in the shown text's steps (counted from its own start boundary).
  const startStep = Math.round((startOf(view) - startOf(shown)) / stepLength);
  const endStep = startStep + view.length;
  const isInside = (s: ClipSpan) => s.step >= startStep && s.step + s.len <= endStep;
  const first = shown.spans.find((s) => s.step + s.len > startStep);
  const last = shown.spans.findLast((s) => s.step < endStep);
  const dimmedAt = (offset: number) =>
    first && last && (offset < first.start || offset >= last.end) ? DIMMED : undefined;

  const beginDrag = (which: 'start' | 'end', pointerId: number) => {
    const el = box.current;
    if (!el) return;
    el.setPointerCapture?.(pointerId);
    // Where the segments are now, in the box's scrolled content: the handle's own width moves the
    // segments it passes, so finding them afresh would make the drag jitter.
    const origin = el.getBoundingClientRect();
    segments.current = [...el.querySelectorAll<HTMLElement>('[data-step]')].flatMap((seg) =>
      [...seg.getClientRects()].map((rect) => ({
        left: rect.left - origin.left + el.scrollLeft,
        right: rect.right - origin.left + el.scrollLeft,
        top: rect.top - origin.top + el.scrollTop,
        bottom: rect.bottom - origin.top + el.scrollTop,
        step: Number(seg.dataset.step),
        len: Number(seg.dataset.len),
      })),
    );
    setDrag({ which, view });
  };
  const onDrag = (e: ReactPointerEvent) => {
    const el = box.current;
    if (!drag || !el) return;
    const origin = el.getBoundingClientRect();
    const x = e.clientX - origin.left + el.scrollLeft;
    const y = e.clientY - origin.top + el.scrollTop;
    const over = segments.current.find(
      (seg) => x >= seg.left && x < seg.right && y >= seg.top && y < seg.bottom,
    );
    if (!over) return;
    const to = over.step + (drag.which === 'end' ? over.len : 0);
    onDragBoundary(drag.which, startOf(drag.view) + to * stepLength);
  };

  const parts: ReactNode[] = [];
  let cursor = 0;
  const text = (from: number, to: number) => {
    if (to > from)
      parts.push(
        <span key={`t${from}`} className={dimmedAt(from)}>
          {shown.code.slice(from, to)}
        </span>,
      );
  };
  for (const span of shown.spans) {
    text(cursor, span.start);
    if (span === first)
      parts.push(
        <Handle
          key="start"
          which="start"
          valueNow={view.stepsBefore}
          valueMax={total}
          label={`Start: ${stepLabel(view.stepsBefore, stepsPerBar)} of the capture`}
          onMove={onMoveStart}
          onDragStart={(id) => beginDrag('start', id)}
        />,
      );
    const inside = isInside(span);
    const at = playStep === null ? null : startStep + playStep;
    const playing = at !== null && inside && span.step <= at && at < span.step + span.len;
    parts.push(
      <span
        key={`s${span.start}`}
        data-step={span.step}
        data-len={span.len}
        data-inside={inside ? '' : undefined}
        aria-current={playing ? 'true' : undefined}
        className={cn(
          inside ? 'cursor-pointer rounded-sm hover:bg-muted' : DIMMED,
          playing && 'bg-primary/20 underline decoration-2 underline-offset-2',
        )}
        onClick={inside ? () => onSeek(span.step - startStep) : undefined}
      >
        {shown.code.slice(span.start, span.end)}
      </span>,
    );
    if (span === last)
      parts.push(
        <Handle
          key="end"
          which="end"
          valueNow={view.stepsBefore + view.length}
          valueMax={total}
          label={`End: ${stepLabel(view.stepsBefore + view.length, stepsPerBar)} of the capture`}
          onMove={onMoveEnd}
          onDragStart={(id) => beginDrag('end', id)}
        />,
      );
    cursor = span.end;
  }
  text(cursor, shown.code.length);

  return (
    <div className="flex flex-col gap-1">
      <code
        ref={box}
        aria-label="Clip code"
        className={cn(
          'max-h-32 overflow-auto rounded bg-muted p-2 font-mono text-xs break-all whitespace-pre-wrap',
          drag && 'cursor-ew-resize select-none',
        )}
        onPointerMove={onDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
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
  onDragBoundary,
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
  onDragBoundary(which: 'start' | 'end', t: number): void;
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
      <ClipTimeline
        clip={clip}
        playStep={mode === 'stopped' ? null : position}
        onMoveBoundary={onMoveBoundary}
        onDragBoundary={onDragBoundary}
        onSeek={playback.seek}
      />
      {view && (
        <ClipCode
          view={view}
          stepsPerBar={per}
          step={stepMs(clip.bpm, clip.grid)}
          playStep={mode === 'stopped' ? null : position}
          onSeek={playback.seek}
          onMoveStart={(d) => onMoveBoundary('start', d)}
          onMoveEnd={(d) => onMoveBoundary('end', d)}
          onDragBoundary={onDragBoundary}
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
