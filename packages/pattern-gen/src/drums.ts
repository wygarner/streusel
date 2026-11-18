import type { DrumHit } from '@streusel/shared';

/**
 * Conversion drum hits → Strudel default-bank sample names.
 * Typed as a full record so a new `DrumHit` in @streusel/shared fails the typecheck until it is mapped.
 */
export const DRUM_SAMPLES: Record<DrumHit, string> = {
  kick: 'bd',
  snare: 'sd',
  hihat: 'hh',
  openhat: 'oh',
  clap: 'cp',
  tom: 'lt',
  crash: 'cr',
  ride: 'rd',
};
