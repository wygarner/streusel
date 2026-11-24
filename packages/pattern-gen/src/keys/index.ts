// Keys (#100): music logic for the virtual keyboard. Pure and browser-safe; no Strudel imports.
export { diatonicChord, supportsChords, type ChordSize, type DiatonicChord } from './chords.js';
export {
  barMs,
  GRID_LABELS,
  GRID_STEPS,
  GRIDS,
  MAX_BPM,
  MIN_BPM,
  noteCount,
  quantizeTake,
  TAKE_BARS,
  type Grid,
  type KeyEvent,
  type QuantizeOptions,
  type Take,
  type TakeNote,
} from './quantize.js';
export {
  describeScale,
  inScale,
  noteName,
  pitchName,
  prefersFlats,
  ROOTS,
  rootPc,
  SCALE_IDS,
  SCALES,
  scalePitchClasses,
  spellScale,
  strudelScaleName,
  type Root,
  type Scale,
  type ScaleId,
} from './scales.js';
export { takeCode, type TakeCodeOptions } from './take-code.js';
export { statedBpm } from './tempo.js';
