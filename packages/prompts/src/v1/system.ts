// System prompt v1. The text lives in prompts/v1/*.md (compiled into ../generated/prompts.ts).
// Changing it means a new version directory (README § Versioning), so eval reports stay comparable;
// a unit test pins v1's exact text. No user data or credentials ever go in a prompt.
import { V1_CODE_RULES, V1_STRUDEL_REFERENCE, V1_SYSTEM } from '../generated/prompts.js';

/** The drum names the player maps to one kit (pattern-gen emits the same names). */
export const DRUM_SOUNDS = ['bd', 'sd', 'hh', 'oh', 'cp', 'lt', 'cr', 'rd'] as const;
/** Built-in synth waveforms. */
export const SYNTH_SOUNDS = ['sine', 'triangle', 'square', 'sawtooth'] as const;
/**
 * A few reliable names from the default dirt-samples map the player loads. These lists are also
 * written literally in prompts/v1/strudel-reference.md; a unit test keeps the two in step.
 */
export const EXTRA_SAMPLES = [
  'arpy',
  'casio',
  'bass',
  'pluck',
  'jazz',
  'east',
  'gtr',
  'juno',
  'moog',
  'perc',
  'tabla',
  'stab',
  'pad',
  'space',
  'noise',
] as const;

/** Rules for the code itself (prompts/v1/code-rules.md), shared with v2. */
export const CODE_RULES = V1_CODE_RULES;

/** The compact Strudel reference (prompts/v1/strudel-reference.md), shared with v2. */
export const STRUDEL_REFERENCE = V1_STRUDEL_REFERENCE;

export const SYSTEM_V1 = V1_SYSTEM;
