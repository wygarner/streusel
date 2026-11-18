import { evaluateHeadless } from '@streusel/pattern-gen/headless';
import { transpiler } from '@strudel/transpiler';

export const EVAL_CYCLES = 8;

export interface Constraints {
  bpm?: number;
  /** Default ±3 BPM. */
  bpmTolerance?: number;
  /** Sound names that must appear as an event's `s` value. */
  instruments?: string[];
  /** Default 1. */
  minEvents?: number;
}

export interface CheckResult {
  parses: boolean;
  evaluates: boolean;
  hasEvents: boolean;
  /** null when the fixture sets no tempo constraint. */
  tempo: boolean | null;
  instruments: boolean | null;
  events: number;
  bpm: number | null;
  missingInstruments: string[];
  error?: string;
}

export const passed = (r: CheckResult) =>
  r.parses && r.evaluates && r.hasEvents && r.tempo !== false && r.instruments !== false;

/** The eval's checks: parses, evaluates headlessly, events over 8 cycles, tempo and instruments. */
export async function checkOutput(code: string, c: Constraints = {}): Promise<CheckResult> {
  const result: CheckResult = {
    parses: false,
    evaluates: false,
    hasEvents: false,
    tempo: c.bpm === undefined ? null : false,
    instruments: c.instruments?.length ? false : null,
    events: 0,
    bpm: null,
    missingInstruments: [...(c.instruments ?? [])],
  };
  try {
    transpiler(code);
    result.parses = true;
  } catch (e) {
    result.error = e instanceof Error ? e.message : String(e);
    return result;
  }
  let evaluated;
  try {
    evaluated = await evaluateHeadless(code, { cycles: EVAL_CYCLES });
    result.evaluates = true;
  } catch (e) {
    result.error = e instanceof Error ? e.message : String(e);
    return result;
  }
  result.events = evaluated.events.length;
  result.hasEvents = result.events >= (c.minEvents ?? 1);
  if (evaluated.cps !== null) result.bpm = Math.round(evaluated.cps * 240 * 100) / 100;
  if (c.bpm !== undefined) {
    result.tempo = result.bpm !== null && Math.abs(result.bpm - c.bpm) <= (c.bpmTolerance ?? 3);
  }
  if (c.instruments?.length) {
    const sounds = new Set(evaluated.events.map((e) => String(e.value.s ?? '')));
    result.missingInstruments = c.instruments.filter((i) => !sounds.has(i));
    result.instruments = result.missingInstruments.length === 0;
  }
  return result;
}
