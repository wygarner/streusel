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
  /**
   * Chat edits: sounds already in the current file that the request didn't ask to change. Each must
   * still appear as an event's `s` value (check 8: the edit kept the rest of the pattern).
   */
  keepInstruments?: string[];
}

export interface CheckResult {
  parses: boolean;
  evaluates: boolean;
  hasEvents: boolean;
  /** null when the fixture sets no tempo constraint. */
  tempo: boolean | null;
  instruments: boolean | null;
  /** null when the fixture sets no keepInstruments. */
  kept: boolean | null;
  events: number;
  bpm: number | null;
  missingInstruments: string[];
  missingKept: string[];
  error?: string;
}

export const passed = (r: CheckResult) =>
  r.parses &&
  r.evaluates &&
  r.hasEvents &&
  r.tempo !== false &&
  r.instruments !== false &&
  r.kept !== false;

/** The eval's checks: parses, evaluates headlessly, events over 8 cycles, tempo and instruments. */
export async function checkOutput(code: string, c: Constraints = {}): Promise<CheckResult> {
  const result: CheckResult = {
    parses: false,
    evaluates: false,
    hasEvents: false,
    tempo: c.bpm === undefined ? null : false,
    instruments: c.instruments?.length ? false : null,
    kept: c.keepInstruments?.length ? false : null,
    events: 0,
    bpm: null,
    missingInstruments: [...(c.instruments ?? [])],
    missingKept: [...(c.keepInstruments ?? [])],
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
  const sounds = new Set(evaluated.events.map((e) => String(e.value.s ?? '')));
  if (c.instruments?.length) {
    result.missingInstruments = c.instruments.filter((i) => !sounds.has(i));
    result.instruments = result.missingInstruments.length === 0;
  }
  if (c.keepInstruments?.length) {
    result.missingKept = c.keepInstruments.filter((i) => !sounds.has(i));
    result.kept = result.missingKept.length === 0;
  }
  return result;
}
