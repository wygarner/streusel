/**
 * Scales for the Keys drawer (#100): pure data and spelling, browser-safe. Each scale's `strudel` name
 * is what Strudel's `scale()` accepts after the root (`"D:harmonic:minor"`); a test checks every scale
 * against Strudel itself.
 */

export const SCALE_IDS = [
  'major',
  'minor',
  'harmonic-minor',
  'melodic-minor',
  'dorian',
  'phrygian',
  'lydian',
  'mixolydian',
  'locrian',
  'major-pentatonic',
  'minor-pentatonic',
  'blues',
  'chromatic',
] as const;
export type ScaleId = (typeof SCALE_IDS)[number];

export interface Scale {
  id: ScaleId;
  label: string;
  /** The name Strudel's `scale()` accepts after `Root:`. */
  strudel: string;
  /** Semitones above the root, ascending, starting with 0. */
  intervals: readonly number[];
  /**
   * Semitones from the root of the major key whose signature spells this scale (e.g. 9 for natural
   * minor: A minor reads like C major). Used to choose sharps or flats.
   */
  signature: number;
}

export const SCALES: Readonly<Record<ScaleId, Scale>> = {
  major: {
    id: 'major',
    label: 'Major',
    strudel: 'major',
    intervals: [0, 2, 4, 5, 7, 9, 11],
    signature: 0,
  },
  minor: {
    id: 'minor',
    label: 'Natural minor',
    strudel: 'minor',
    intervals: [0, 2, 3, 5, 7, 8, 10],
    signature: 9,
  },
  'harmonic-minor': {
    id: 'harmonic-minor',
    label: 'Harmonic minor',
    strudel: 'harmonic:minor',
    intervals: [0, 2, 3, 5, 7, 8, 11],
    signature: 9,
  },
  'melodic-minor': {
    id: 'melodic-minor',
    label: 'Melodic minor',
    strudel: 'melodic:minor',
    intervals: [0, 2, 3, 5, 7, 9, 11],
    signature: 9,
  },
  dorian: {
    id: 'dorian',
    label: 'Dorian',
    strudel: 'dorian',
    intervals: [0, 2, 3, 5, 7, 9, 10],
    signature: 2,
  },
  phrygian: {
    id: 'phrygian',
    label: 'Phrygian',
    strudel: 'phrygian',
    intervals: [0, 1, 3, 5, 7, 8, 10],
    signature: 4,
  },
  lydian: {
    id: 'lydian',
    label: 'Lydian',
    strudel: 'lydian',
    intervals: [0, 2, 4, 6, 7, 9, 11],
    signature: 5,
  },
  mixolydian: {
    id: 'mixolydian',
    label: 'Mixolydian',
    strudel: 'mixolydian',
    intervals: [0, 2, 4, 5, 7, 9, 10],
    signature: 7,
  },
  locrian: {
    id: 'locrian',
    label: 'Locrian',
    strudel: 'locrian',
    intervals: [0, 1, 3, 5, 6, 8, 10],
    signature: 11,
  },
  'major-pentatonic': {
    id: 'major-pentatonic',
    label: 'Major pentatonic',
    strudel: 'major:pentatonic',
    intervals: [0, 2, 4, 7, 9],
    signature: 0,
  },
  'minor-pentatonic': {
    id: 'minor-pentatonic',
    label: 'Minor pentatonic',
    strudel: 'minor:pentatonic',
    intervals: [0, 3, 5, 7, 10],
    signature: 9,
  },
  blues: {
    id: 'blues',
    label: 'Blues',
    strudel: 'blues',
    intervals: [0, 3, 5, 6, 7, 10],
    signature: 9,
  },
  chromatic: {
    id: 'chromatic',
    label: 'Chromatic',
    strudel: 'chromatic',
    intervals: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    signature: 0,
  },
};

/** The twelve roots, one spelling each, as shown in the root picker. */
export const ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
export type Root = (typeof ROOTS)[number];

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
const LETTER_PC: Readonly<Record<(typeof LETTERS)[number], number>> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};
const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
/** Major keys written with flats: F, Bb, Eb, Ab, Db, Gb. */
const FLAT_MAJOR_KEYS = new Set([5, 10, 3, 8, 1, 6]);

const mod12 = (n: number) => ((n % 12) + 12) % 12;

export function rootPc(root: Root): number {
  return ROOTS.indexOf(root);
}

/** True when notes in this key read better with flats. */
export function prefersFlats(root: Root, scale: ScaleId): boolean {
  if (scale === 'chromatic') return root.endsWith('b');
  return FLAT_MAJOR_KEYS.has(mod12(rootPc(root) - SCALES[scale].signature));
}

/** The pitch classes (0–11) of the scale, in scale order from the root. */
export function scalePitchClasses(root: Root, scale: ScaleId): number[] {
  const pc = rootPc(root);
  return SCALES[scale].intervals.map((i) => mod12(pc + i));
}

export function inScale(midi: number, root: Root, scale: ScaleId): boolean {
  return scalePitchClasses(root, scale).includes(mod12(midi));
}

function accidental(semitones: number): string | null {
  switch (semitones) {
    case 0:
      return '';
    case 1:
      return '#';
    case -1:
      return 'b';
    default:
      return null; // a double accidental: spelled from the key's preference instead
  }
}

/**
 * The scale's notes spelled for display, e.g. D minor → D E F G A Bb C. Seven-note scales use one letter
 * per degree (D harmonic minor ends Bb C#); other scales, and any degree that would need a double
 * accidental, use the key's sharp or flat preference.
 */
export function spellScale(root: Root, scale: ScaleId): string[] {
  const pcs = scalePitchClasses(root, scale);
  const fallback = prefersFlats(root, scale) ? FLATS : SHARPS;
  if (pcs.length !== 7) return pcs.map((pc) => fallback[pc]!);
  const first = LETTERS.indexOf(root[0] as (typeof LETTERS)[number]);
  return pcs.map((pc, degree) => {
    const letter = LETTERS[(first + degree) % 7]!;
    let diff = mod12(pc - LETTER_PC[letter]);
    if (diff > 6) diff -= 12;
    const acc = accidental(diff);
    return acc === null ? fallback[pc]! : `${letter}${acc}`;
  });
}

/** Display spelling of any MIDI note's pitch class in this key (scale spelling when in the scale). */
export function pitchName(midi: number, root: Root, scale: ScaleId): string {
  const pcs = scalePitchClasses(root, scale);
  const index = pcs.indexOf(mod12(midi));
  if (index >= 0) return spellScale(root, scale)[index]!;
  return (prefersFlats(root, scale) ? FLATS : SHARPS)[mod12(midi)]!;
}

/**
 * A note name with octave, spelled for this key, e.g. `bb3`. The octave belongs to the letter, as
 * Strudel reads it: B#3 is MIDI 60 and Cb4 is MIDI 59.
 */
export function noteName(midi: number, root: Root, scale: ScaleId): string {
  const name = pitchName(midi, root, scale);
  const letterPc = LETTER_PC[name[0] as (typeof LETTERS)[number]];
  const acc = name.slice(1) === '#' ? 1 : name.slice(1) === 'b' ? -1 : 0;
  const octave = Math.round((midi - acc - letterPc) / 12) - 1;
  return `${name.toLowerCase()}${octave}`;
}

/** e.g. "D minor: D E F G A Bb C". */
export function describeScale(root: Root, scale: ScaleId): string {
  return `${root} ${SCALES[scale].label.toLowerCase()}: ${spellScale(root, scale).join(' ')}`;
}

/** The argument for Strudel's `scale()`, e.g. `D:harmonic:minor`. */
export function strudelScaleName(root: Root, scale: ScaleId): string {
  return `${root}:${SCALES[scale].strudel}`;
}
