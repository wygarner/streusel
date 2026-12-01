import { Repeat } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/button';
import { cn } from '../../lib/utils';
import { barOf, DEFAULT_SPAN, formatTime, sectionAt, spanFor, type SongMap } from './songMap';
import type { TrackPosition } from './usePlayer';

const REFRESH_MS = 100;
const PAGE_BARS = 8;

/**
 * Create's position in the track (#173): a slider of bars, with the song map's sections above it. A drag
 * seeks once, when it ends; the keyboard seeks at once.
 */
export function SeekBar({
  map,
  moving,
  resetKey,
  position,
  onSeek,
  looping,
  onToggleLoop,
}: {
  map: SongMap | null;
  /** Whether the track is playing, so the position moves by itself. */
  moving: boolean;
  /** Changes when the span without a song map starts again (Stop, or another track). */
  resetKey: string;
  position: () => TrackPosition;
  /** Moves to this bar, counted from 0. */
  onSeek: (bar: number) => void;
  /** Whether the section the track is in repeats. Only offered with a song map. */
  looping: boolean;
  onToggleLoop: () => void;
}) {
  const [, refresh] = useState(0);
  useEffect(() => {
    if (!moving) return;
    const timer = setInterval(() => refresh((n) => n + 1), REFRESH_MS);
    return () => clearInterval(timer);
  }, [moving]);

  const [drag, setDrag] = useState<number | null>(null);
  const dragging = useRef(false);
  const dragBar = useRef<number | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const { cycle, cps } = position();
  const span = useRef({ key: resetKey, bars: DEFAULT_SPAN });
  if (span.current.key !== resetKey) span.current = { key: resetKey, bars: DEFAULT_SPAN };
  span.current.bars = spanFor(barOf(cycle), span.current.bars);
  const total = map?.bars ?? span.current.bars;

  const shown = drag ?? (map ? barOf(cycle) % total : barOf(cycle));
  const bar = Math.min(shown, total - 1);
  const textFor = (b: number) =>
    map ? `Bar ${b + 1} of ${total} · ${sectionAt(map, b)?.name ?? ''}` : `Bar ${b + 1}`;
  const text = textFor(bar);
  // While dragging, the target bar's time. Otherwise the position's, wrapped like the bar.
  const heard = drag ?? (map ? cycle % total : cycle);

  const seek = (target: number, announce: boolean) => {
    const to = Math.min(Math.max(0, target), total - 1);
    onSeek(to);
    refresh((n) => n + 1);
    if (announce) setAnnouncement(`Moved to ${textFor(to)}`);
  };
  const seekRef = useRef(seek);
  seekRef.current = seek;

  const endDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => endDrag.current?.(), []);
  const startDrag = () => {
    endDrag.current?.();
    dragging.current = true;
    dragBar.current = null;
    const finish = (commit: boolean) => {
      const target = dragBar.current;
      endDrag.current?.();
      setDrag(null);
      if (commit && target !== null) seekRef.current(target, true);
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    // On the window: the pointer may be released outside the slider.
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    endDrag.current = () => {
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      dragging.current = false;
      dragBar.current = null;
      endDrag.current = null;
    };
  };

  const current = map ? sectionAt(map, bar) : undefined;
  return (
    <div
      role="group"
      aria-label="Track position"
      className="flex shrink-0 items-center gap-3 border-b border-border px-3 py-1.5"
    >
      {map && (
        <Button
          size="sm"
          variant={looping ? 'default' : 'outline'}
          className="size-8 shrink-0 px-0"
          aria-label="Loop section"
          aria-pressed={looping}
          title="Loop section"
          onClick={() => {
            onToggleLoop();
            refresh((n) => n + 1);
            setAnnouncement(looping ? 'Loop off' : `Looping ${current?.name ?? ''}`);
          }}
        >
          <Repeat className="size-4" aria-hidden />
        </Button>
      )}
      <div className="min-w-0 flex-1">
        {map && (
          <div className="flex h-5 w-full overflow-hidden rounded-sm border border-border">
            {map.sections.map((s) => (
              <button
                key={s.start}
                type="button"
                style={{ flex: `${s.bars} 1 0px` }}
                // A name that doesn't fit wraps onto a second line, which is cut off.
                className={cn(
                  'flex h-5 min-w-0 flex-wrap overflow-hidden text-left text-xs leading-5 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                  s.start > 0 && 'border-l border-border',
                  s === current && 'bg-muted font-semibold underline',
                )}
                aria-label={`${s.name}, bar ${s.start + 1}`}
                aria-current={s === current ? 'true' : undefined}
                title={s.name}
                onClick={() => seek(s.start, true)}
              >
                <span aria-hidden className="h-5 w-0" />
                <span className="whitespace-nowrap px-1">{s.name}</span>
              </button>
            ))}
          </div>
        )}
        <input
          type="range"
          aria-label="Position"
          aria-valuetext={text}
          className="block h-5 w-full cursor-pointer accent-primary"
          min={0}
          max={total - 1}
          step={1}
          value={bar}
          onPointerDown={startDrag}
          onChange={(event) => {
            const to = Number(event.target.value);
            if (!dragging.current) {
              seek(to, false);
              return;
            }
            dragBar.current = to;
            setDrag(to);
          }}
          onKeyDown={(event) => {
            const step =
              event.key === 'PageUp' ? PAGE_BARS : event.key === 'PageDown' ? -PAGE_BARS : 0;
            if (step === 0) return;
            event.preventDefault();
            seek(bar + step, false);
          }}
        />
      </div>
      <span className="max-w-[45%] shrink-0 truncate text-xs text-muted-foreground tabular-nums">
        {text}
        {cps !== null && ` · ${formatTime(heard / cps)}`}
      </span>
      <span className="sr-only" aria-live="polite">
        {announcement}
      </span>
    </div>
  );
}
