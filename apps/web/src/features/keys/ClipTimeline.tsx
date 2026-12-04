import { barMs, GRID_STEPS, noteName, stepMs } from '@streusel/pattern-gen';
import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { stepLabel } from './clipLabels';
import type { ClipState } from './useCapture';

const HEIGHT = 96;

/** Bar and beat of epoch time `t`, counted from the clip's downbeat `origin` (bar 1, beat 1). */
function barBeat(t: number, origin: number, bpm: number): string {
  const beats = Math.floor((t - origin) / (barMs(bpm) / 4) + 1e-6);
  const bar = Math.floor(beats / 4) + 1;
  return `bar ${bar}, beat ${(((beats % 4) + 4) % 4) + 1}`;
}

/**
 * The clip's snapshot as note blocks (#119): pitch up, time right, with bar and beat lines on the clip's
 * grid, the region outside the boundaries hatched and dimmed, the playhead, and two handles that are the
 * same boundaries as the code's. It views, trims and seeks only: notes can't be edited here. Blocks are
 * drawn from the raw press and release times, so the user sees what they played.
 */
export function ClipTimeline({
  clip,
  playStep,
  onMoveBoundary,
  onDragBoundary,
  onSeek,
}: {
  clip: ClipState;
  /** The step playing (or the paused position), or null when stopped. */
  playStep: number | null;
  onMoveBoundary(which: 'start' | 'end', delta: number): void;
  /** Drags a boundary to an epoch time. */
  onDragBoundary(which: 'start' | 'end', t: number): void;
  onSeek(step: number): void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const view = clip.view;
  const step = stepMs(clip.bpm, clip.grid);
  const per = GRID_STEPS[clip.grid];
  const viewSteps = view ? view.spans.reduce((n, s) => n + s.len, 0) : clip.length;
  // Everywhere the handles can go (they may pass the limits by half a step). It doesn't depend on the
  // boundaries, unlike the code's whole bars, so the drawing stays still while a handle is dragged.
  const t0 = clip.limits.min - step / 2;
  const span = Math.max(1, clip.limits.max + step / 2 - t0);
  const x = (t: number) => ((t - t0) / span) * 100;
  const events = clip.snapshot.events;
  const midis = events.map((e) => e.midi);
  const low = Math.min(...midis) - 1;
  const high = Math.max(...midis) + 1;
  const rowHeight = HEIGHT / (high - low + 1);
  const y = (midi: number) => (high - midi) * rowHeight;

  const timeAt = (clientX: number) => {
    const rect = box.current!.getBoundingClientRect();
    return t0 + ((clientX - rect.left) / Math.max(1, rect.width)) * span;
  };
  // The handle being dragged, and how far (ms) from its boundary it was grabbed.
  const dragging = useRef<{ which: 'start' | 'end'; grab: number } | null>(null);
  // The pointer is captured here, so letting go of a handle also fires a click here: not a seek.
  const dragged = useRef(false);
  const onDrag = (e: ReactPointerEvent) => {
    const drag = dragging.current;
    if (drag && box.current) onDragBoundary(drag.which, timeAt(e.clientX) - drag.grab);
  };
  const endDrag = () => {
    dragging.current = null;
  };

  const lines = [];
  // Beat lines, counted from the start boundary (the downbeat) both ways.
  const beat = per / 4;
  const { startAt } = clip.bounds;
  const firstLine = Math.ceil((t0 - startAt) / (beat * step)) * beat;
  for (let s = firstLine; startAt + s * step <= t0 + span; s += beat) {
    const bar = s % per === 0;
    const left = x(startAt + s * step);
    lines.push(
      <line
        key={s}
        x1={left}
        x2={left}
        y1={0}
        y2={HEIGHT}
        className={bar ? 'stroke-foreground/40' : 'stroke-foreground/15'}
        strokeWidth={bar ? 0.4 : 0.2}
        vectorEffect="non-scaling-stroke"
      />,
    );
  }
  const startX = x(clip.bounds.startAt);
  const endX = x(clip.bounds.endAt);
  const headX = playStep === null ? null : x(clip.bounds.startAt + playStep * step);
  const label = (which: 'start' | 'end') => {
    const at = which === 'start' ? 0 : clip.length;
    return `${which === 'start' ? 'Start' : 'End'}: ${stepLabel((view?.stepsBefore ?? 0) + at, per)} of the capture`;
  };

  return (
    <div className="flex flex-col gap-1">
      <div
        ref={box}
        role="group"
        aria-label="Clip timeline"
        className="relative w-full touch-none overflow-hidden rounded border border-border bg-background"
        style={{ height: HEIGHT }}
        onPointerMove={onDrag}
        onPointerDown={() => (dragged.current = false)}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onClick={(e) => {
          if (dragged.current || (e.target as HTMLElement).dataset.handle) return;
          const t = timeAt(e.clientX);
          if (t < clip.bounds.startAt || t >= clip.bounds.endAt) return;
          onSeek(Math.floor((t - clip.bounds.startAt) / step));
        }}
      >
        <svg
          className="absolute inset-0 size-full"
          viewBox={`0 0 100 ${HEIGHT}`}
          preserveAspectRatio="none"
          role="group"
          aria-label="Notes"
        >
          <defs>
            <pattern id="clip-outside" width="2" height="4" patternUnits="userSpaceOnUse">
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="4"
                className="stroke-foreground/30"
                strokeWidth="0.3"
              />
            </pattern>
          </defs>
          {lines}
          {events.map((e, i) => {
            const inside =
              e.on >= clip.bounds.startAt - step / 2 && e.on < clip.bounds.endAt - step / 2;
            const name = noteName(e.midi, clip.meta.root, clip.meta.scale);
            return (
              <rect
                key={i}
                role="img"
                aria-label={`${name}, ${barBeat(e.on, clip.bounds.startAt, clip.bpm)}${
                  inside ? '' : ', outside the clip'
                }`}
                x={x(e.on)}
                y={y(e.midi)}
                width={Math.max(0.4, x(e.off ?? e.on) - x(e.on))}
                height={Math.max(1, rowHeight - 0.5)}
                rx={0.3}
                className={inside ? 'fill-primary' : 'fill-muted-foreground'}
              >
                <title>{name}</title>
              </rect>
            );
          })}
          {/* Outside the boundaries: hatched and dimmed, so it doesn't rely on colour. */}
          <rect
            x={0}
            y={0}
            width={Math.max(0, startX)}
            height={HEIGHT}
            className="fill-background/60"
          />
          <rect x={0} y={0} width={Math.max(0, startX)} height={HEIGHT} fill="url(#clip-outside)" />
          <rect
            x={endX}
            y={0}
            width={Math.max(0, 100 - endX)}
            height={HEIGHT}
            className="fill-background/60"
          />
          <rect
            x={endX}
            y={0}
            width={Math.max(0, 100 - endX)}
            height={HEIGHT}
            fill="url(#clip-outside)"
          />
          {headX !== null && (
            <line
              x1={headX}
              x2={headX}
              y1={0}
              y2={HEIGHT}
              className="stroke-primary"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
              data-testid="timeline-playhead"
            />
          )}
        </svg>
        {(['start', 'end'] as const).map((which) => (
          <div
            key={which}
            role="slider"
            tabIndex={0}
            aria-label={which === 'start' ? 'Clip start (timeline)' : 'Clip end (timeline)'}
            aria-orientation="horizontal"
            aria-valuemin={0}
            aria-valuemax={viewSteps}
            aria-valuenow={(view?.stepsBefore ?? 0) + (which === 'start' ? 0 : clip.length)}
            aria-valuetext={label(which)}
            data-handle={which}
            className="absolute top-0 h-full w-2 -translate-x-1/2 cursor-ew-resize rounded-sm bg-primary/70 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            style={{ left: `${which === 'start' ? startX : endX}%` }}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              const at = which === 'start' ? clip.bounds.startAt : clip.bounds.endAt;
              dragging.current = { which, grab: timeAt(e.clientX) - at };
              dragged.current = true;
              box.current?.setPointerCapture?.(e.pointerId);
              e.stopPropagation();
            }}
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
              onMoveBoundary(which, delta);
            }}
          />
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Hatched notes are outside the clip. Click inside the handles to move the position there.
      </p>
    </div>
  );
}
