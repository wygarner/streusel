/**
 * Diatonic chords for Keys' chord mode (#100): the chord built on a scale degree by stacking the
 * scale's own thirds (every other degree), voiced upward from the pressed key.
 */
import { pitchName, rootPc, SCALES, type Root, type ScaleId } from './scales.js';

export type ChordSize = 'triad' | 'seventh';

export interface DiatonicChord {
  /** MIDI notes, lowest first; the first is the pressed key. */
  notes: number[];
  /** Chord symbol, e.g. `Dm`, `G7`, `Bm7b5`. */
  symbol: string;
  /** Roman numeral for the degree, e.g. `ii`, `V7`, `vii°`. */
  numeral: string;
  /** 0-based scale degree. */
  degree: number;
}

const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'] as const;

interface Quality {
  symbol: string;
  minor: boolean;
  /** Numeral suffix. */
  mark: string;
}

const TRIADS: Readonly<Record<string, Quality>> = {
  '4,7': { symbol: '', minor: false, mark: '' },
  '3,7': { symbol: 'm', minor: true, mark: '' },
  '3,6': { symbol: 'dim', minor: true, mark: '°' },
  '4,8': { symbol: 'aug', minor: false, mark: '+' },
};

const SEVENTHS: Readonly<Record<string, Quality>> = {
  '4,7,11': { symbol: 'maj7', minor: false, mark: 'maj7' },
  '4,7,10': { symbol: '7', minor: false, mark: '7' },
  '3,7,10': { symbol: 'm7', minor: true, mark: '7' },
  '3,6,10': { symbol: 'm7b5', minor: true, mark: 'ø7' },
  '3,6,9': { symbol: 'dim7', minor: true, mark: '°7' },
  '3,7,11': { symbol: 'mMaj7', minor: true, mark: 'maj7' },
  '4,8,11': { symbol: 'maj7#5', minor: false, mark: '+maj7' },
};

/**
 * Chord mode works only on seven-note scales, where stacking every other degree gives the familiar
 * diatonic triads and sevenths. Other scales (pentatonic, blues, chromatic) return false.
 */
export function supportsChords(scale: ScaleId): boolean {
  return SCALES[scale].intervals.length === 7;
}

/**
 * The diatonic chord on the pressed key, or null when the key is outside the scale or the scale
 * doesn't support chords.
 */
export function diatonicChord(
  midi: number,
  root: Root,
  scale: ScaleId,
  size: ChordSize,
): DiatonicChord | null {
  if (!supportsChords(scale)) return null;
  const intervals = SCALES[scale].intervals;
  const degree = intervals.indexOf((((midi - rootPc(root)) % 12) + 12) % 12);
  if (degree < 0) return null;
  const count = size === 'triad' ? 3 : 4;
  const notes: number[] = [];
  for (let k = 0; k < count; k++) {
    const step = degree + 2 * k;
    const above = intervals[step % 7]! - intervals[degree]! + 12 * Math.floor(step / 7);
    notes.push(midi + above);
  }
  const shape = notes
    .slice(1)
    .map((n) => n - midi)
    .join(',');
  const quality = (size === 'triad' ? TRIADS : SEVENTHS)[shape];
  if (!quality) throw new Error(`Unexpected chord shape ${shape}`);
  const base = NUMERALS[degree]!;
  return {
    notes,
    symbol: `${pitchName(midi, root, scale)}${quality.symbol}`,
    numeral: `${quality.minor ? base.toLowerCase() : base}${quality.mark}`,
    degree,
  };
}
