// The on-screen keyboard's layout and the computer-key map (#100). Pure.

/** The lowest and highest octave the keyboard can start on (C1 = MIDI 24 … C6 = MIDI 84). */
export const MIN_OCTAVE = 1;
export const MAX_OCTAVE = 6;
export const DEFAULT_OCTAVE = 3;

/** MIDI note of the C that starts `octave` (C4 = 60, as Strudel reads note names). */
export function octaveStart(octave: number): number {
  return 12 * (octave + 1);
}

const BLACK = new Set([1, 3, 6, 8, 10]);
export function isBlack(midi: number): boolean {
  return BLACK.has(((midi % 12) + 12) % 12);
}

export interface KeyModel {
  midi: number;
  black: boolean;
  /** For black keys: index of the white key to their left (for positioning). */
  whiteIndex: number;
}

/** The keys of `octaves` octaves from C of `octave`. */
export function keyRange(octave: number, octaves: number): KeyModel[] {
  const start = octaveStart(octave);
  const keys: KeyModel[] = [];
  let white = -1;
  for (let midi = start; midi < start + 12 * octaves; midi++) {
    const black = isBlack(midi);
    if (!black) white++;
    keys.push({ midi, black, whiteIndex: white });
  }
  return keys;
}

/** How many octaves fit in `width` px: at least one, at most four. */
export function octavesFor(width: number): number {
  const WHITE_KEY_MIN = 30;
  return Math.max(1, Math.min(4, Math.floor(width / (7 * WHITE_KEY_MIN))));
}

/**
 * The computer-key map, as in most DAWs: the home row plays white keys and the row above plays black
 * keys, from C of the current octave. Matched on `KeyboardEvent.code`, so it follows the physical keys
 * whatever the layout.
 */
export const KEY_CODES: Readonly<Record<string, number>> = {
  KeyA: 0,
  KeyW: 1,
  KeyS: 2,
  KeyE: 3,
  KeyD: 4,
  KeyF: 5,
  KeyT: 6,
  KeyG: 7,
  KeyY: 8,
  KeyH: 9,
  KeyU: 10,
  KeyJ: 11,
  KeyK: 12,
  KeyO: 13,
  KeyL: 14,
  KeyP: 15,
  Semicolon: 16,
};
export const OCTAVE_DOWN_CODE = 'KeyZ';
export const OCTAVE_UP_CODE = 'KeyX';

/** A short label for the hint: "A" … ";". */
export const KEY_MAP_HINT =
  'Keys A S D F G H J K L ; play white keys, W E T Y U O P play black keys, Z and X change octave.';
