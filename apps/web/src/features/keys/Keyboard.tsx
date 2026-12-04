import { diatonicChord, inScale, pitchName, rootPc, supportsChords } from '@streusel/pattern-gen';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { cn } from '../../lib/utils';
import {
  KEY_CODES,
  KEY_MAP_HINT,
  keyRange,
  MAX_OCTAVE,
  MIN_OCTAVE,
  OCTAVE_DOWN_CODE,
  OCTAVE_UP_CODE,
  octaveStart,
  octavesFor,
  type KeyModel,
} from './keyboard-model';
import { eventEpoch } from './useKeys';
import type { KeysSettings } from './useKeysPrefs';

export interface KeyboardProps {
  settings: KeysSettings;
  /** Keys can't play yet (no sound loaded). */
  disabled: boolean;
  pressed: ReadonlySet<number>;
  press(id: string, midi: number, at?: number): boolean;
  release(id: string, at?: number): void;
  releaseAll(): void;
  setOctave(octave: number): void;
  /** How many octaves fit, and its setter (the drawer shows the range). */
  octaves: number;
  onOctaves(octaves: number): void;
}

interface KeyInfo {
  name: string;
  root: boolean;
  member: boolean;
  chord: { symbol: string; numeral: string } | null;
  playable: boolean;
}

function describe(midi: number, s: KeysSettings): KeyInfo {
  const member = inScale(midi, s.root, s.scale);
  const root = (((midi - rootPc(s.root)) % 12) + 12) % 12 === 0;
  const chordMode = s.chordMode && supportsChords(s.scale);
  const chord = chordMode ? diatonicChord(midi, s.root, s.scale, s.chordSize) : null;
  const octave = Math.floor(midi / 12) - 1;
  return {
    name: `${pitchName(midi, s.root, s.scale)}${octave}`,
    root,
    member,
    chord: chord && { symbol: chord.symbol, numeral: chord.numeral },
    playable: !chordMode || chord !== null,
  };
}

function label(info: KeyInfo, s: KeysSettings): string {
  const parts = [info.name];
  if (info.root) parts.push('root');
  else if (info.member && s.scale !== 'chromatic') parts.push('in scale');
  if (info.chord) parts.push(`chord ${info.chord.symbol}, ${info.chord.numeral}`);
  if (!info.playable) parts.push('not in the scale: chord mode plays scale notes only');
  return parts.join(', ');
}

/**
 * The on-screen keyboard (#100). Pointer and touch hold a key until release, several fingers hold
 * several keys, and dragging across keys plays each in turn. Computer keys play only while this
 * keyboard has focus; typing anywhere else never plays a note.
 */
export function Keyboard({
  settings,
  disabled,
  pressed,
  press,
  release,
  releaseAll,
  setOctave,
  octaves,
  onOctaves,
}: KeyboardProps) {
  const box = useRef<HTMLDivElement>(null);
  const [hint, setHint] = useState(true);
  // Which key each pointer is on (for glissando).
  const pointerKey = useRef(new Map<number, number>());

  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([entry]) => onOctaves(octavesFor(entry!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [onOctaves]);

  const keys = keyRange(settings.octave, octaves);
  const whites = keys.filter((k) => !k.black).length;
  const top = octaveStart(settings.octave) + 12 * octaves - 1;

  const keyAt = (x: number, y: number): number | null => {
    const el = document.elementFromPoint?.(x, y)?.closest<HTMLElement>('[data-midi]');
    if (!el || !box.current?.contains(el) || el.getAttribute('aria-disabled') === 'true')
      return null;
    return Number(el.dataset.midi);
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-midi]');
    if (disabled || !target || target.getAttribute('aria-disabled') === 'true') return;
    e.preventDefault();
    box.current?.focus({ preventScroll: true });
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    const midi = Number(target.dataset.midi);
    pointerKey.current.set(e.pointerId, midi);
    press(`p${e.pointerId}`, midi, eventEpoch(e.timeStamp));
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const current = pointerKey.current.get(e.pointerId);
    if (current === undefined) return;
    const midi = keyAt(e.clientX, e.clientY);
    if (midi === null || midi === current) return;
    const at = eventEpoch(e.timeStamp);
    release(`p${e.pointerId}`, at);
    pointerKey.current.set(e.pointerId, midi);
    press(`p${e.pointerId}`, midi, at);
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!pointerKey.current.has(e.pointerId)) return;
    pointerKey.current.delete(e.pointerId);
    release(`p${e.pointerId}`, eventEpoch(e.timeStamp));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === OCTAVE_DOWN_CODE || e.code === OCTAVE_UP_CODE) {
      e.preventDefault();
      if (e.repeat) return;
      const next = settings.octave + (e.code === OCTAVE_UP_CODE ? 1 : -1);
      if (next >= MIN_OCTAVE && next <= MAX_OCTAVE) setOctave(next);
      return;
    }
    const offset = KEY_CODES[e.code];
    if (offset === undefined) return;
    e.preventDefault();
    if (e.repeat || disabled) return;
    press(`k${e.code}`, octaveStart(settings.octave) + offset, eventEpoch(e.timeStamp));
  };
  const onKeyUp = (e: KeyboardEvent<HTMLDivElement>) => {
    if (KEY_CODES[e.code] !== undefined) release(`k${e.code}`, eventEpoch(e.timeStamp));
  };

  const whiteWidth = 100 / whites;
  const render = (k: KeyModel) => {
    const info = describe(k.midi, settings);
    const showName = info.member || k.midi % 12 === 0;
    const style = k.black
      ? {
          left: `${(k.whiteIndex + 1) * whiteWidth - whiteWidth * 0.3}%`,
          width: `${whiteWidth * 0.6}%`,
        }
      : undefined;
    return (
      <button
        key={k.midi}
        type="button"
        tabIndex={-1}
        data-midi={k.midi}
        aria-label={label(info, settings)}
        aria-pressed={pressed.has(k.midi)}
        aria-disabled={!info.playable || disabled}
        title={!info.playable ? 'Not in the scale: chord mode plays scale notes only' : undefined}
        style={style}
        className={cn(
          'relative flex touch-none flex-col items-center justify-end gap-0.5 rounded-b-md border pb-1 text-[10px] leading-none select-none',
          k.black
            ? 'absolute top-0 z-10 h-[60%] border-neutral-900 bg-neutral-800 text-neutral-100'
            : 'h-full min-w-0 flex-1 border-border bg-white text-neutral-800',
          !info.member && 'opacity-60',
          !info.playable && 'cursor-not-allowed opacity-30',
          pressed.has(k.midi) && (k.black ? 'bg-sky-600' : 'bg-sky-200'),
        )}
      >
        {info.chord && (
          <span aria-hidden className="font-semibold whitespace-nowrap">
            {info.chord.symbol}
            <span className="block font-normal opacity-70">{info.chord.numeral}</span>
          </span>
        )}
        {/* Scale marks never rely on colour: the root is a ring, other scale notes a dot. */}
        {info.member && settings.scale !== 'chromatic' && (
          <span
            aria-hidden
            data-mark={info.root ? 'root' : 'scale'}
            className={cn(
              'block size-2 rounded-full',
              info.root ? 'border-2 border-current' : 'bg-current',
            )}
          />
        )}
        {showName && <span aria-hidden>{info.name}</span>}
      </button>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-1">
      {hint && (
        <p id="keys-map-hint" className="flex items-start gap-2 text-xs text-muted-foreground">
          <span>{KEY_MAP_HINT}</span>
          <button
            type="button"
            className="underline underline-offset-2"
            onClick={() => setHint(false)}
          >
            Hide tip
          </button>
        </p>
      )}
      <div
        ref={box}
        role="group"
        tabIndex={0}
        aria-label={`Keyboard, ${keys[0] ? describe(keys[0].midi, settings).name : ''} to ${describe(top, settings).name}`}
        aria-describedby={hint ? 'keys-map-hint' : undefined}
        aria-disabled={disabled}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onBlur={releaseAll}
        className={cn(
          'relative flex min-h-24 flex-1 touch-none rounded-md outline-none',
          'focus:ring-2 focus:ring-ring focus:ring-offset-2',
          disabled && 'opacity-50',
        )}
      >
        {keys.filter((k) => !k.black).map(render)}
        {keys.filter((k) => k.black).map(render)}
      </div>
    </div>
  );
}
