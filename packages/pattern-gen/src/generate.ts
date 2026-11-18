import { ConversionResult } from '@streusel/shared';
import { render } from './render.js';
import { chooseTempo } from './tempo.js';

export interface GeneratedPattern {
  /** Strudel source. Untrusted when executed: run it only in the sandboxed player. */
  code: string;
  bpm: number;
  tempoSource: 'result' | 'derived' | 'fallback';
}

/** Thrown when the input is not a valid `ConversionResult`. Carries no input data. */
export class PatternGenError extends Error {
  override name = 'PatternGenError';
}

/** @internal Test-only switch: render repeated bars expanded, to prove `!n` shorthand is equivalent. */
export interface GenerateOptions {
  compress?: boolean;
}

export function generatePattern(input: unknown, options: GenerateOptions = {}): GeneratedPattern {
  const parsed = ConversionResult.safeParse(input);
  if (!parsed.success) throw new PatternGenError('Input is not a valid conversion result');
  const result = parsed.data;
  const { bpm, source } = chooseTempo(result.tempoBpm, result.notes);
  return {
    code: render(result, { bpm, compress: options.compress ?? true }),
    bpm,
    tempoSource: source,
  };
}
