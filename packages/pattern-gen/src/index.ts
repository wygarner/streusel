// Browser-safe entry: generation only. The headless evaluator lives at `@streusel/pattern-gen/headless`.
export { DRUM_SAMPLES } from './drums.js';
export { generatePattern, PatternGenError, type GeneratedPattern } from './generate.js';
export { midiToName, STEPS_PER_BAR } from './render.js';
export {
  checkStandard,
  stripComments,
  type StandardFailure,
  type StandardFailureCode,
  type StandardOptions,
  type StandardResult,
} from './standard.js';
export { FALLBACK_BPM } from './tempo.js';
export * from './keys/index.js';
