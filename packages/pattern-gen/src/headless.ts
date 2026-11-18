/**
 * Headless Strudel evaluation: runs code and lists the events it schedules, with no audio.
 *
 * TRUST BOUNDARY: this executes arbitrary code in the current JavaScript realm. Use it only in Node
 * (tests, CI, the prompt eval harness). Never import it into the web app's parent bundle: patterns run
 * in the browser only inside the opaque-origin player (architecture.md § Running untrusted code).
 *
 * Strudel evaluates against globals, so the first call registers Strudel's functions on `globalThis`.
 */
import * as core from '@strudel/core';
import * as mini from '@strudel/mini';
import * as tonal from '@strudel/tonal';
import { transpiler } from '@strudel/transpiler';

export interface HeadlessEvent {
  /** Onset, in cycles. One cycle is one bar for pattern-gen output. */
  cycleStart: number;
  cycleEnd: number;
  value: Record<string, unknown>;
}

export interface HeadlessResult {
  /** The value passed to `setcps` (or `setcpm` / 60), or null when the code sets no tempo. */
  cps: number | null;
  events: HeadlessEvent[];
}

export class HeadlessEvalError extends Error {
  override name = 'HeadlessEvalError';
}

let capturedCps: number | null = null;
let scope: Promise<unknown> | null = null;
let queue: Promise<unknown> = Promise.resolve();

function ensureScope(): Promise<unknown> {
  // Same function scope as the browser player (core, mini, tonal), minus audio output.
  scope ??= core.evalScope(core, mini, tonal, {
    // Record the tempo instead of driving a scheduler.
    setcps: (cps: number) => {
      capturedCps = Number(cps);
    },
    setCps: (cps: number) => {
      capturedCps = Number(cps);
    },
    setcpm: (cpm: number) => {
      capturedCps = Number(cpm) / 60;
    },
    setCpm: (cpm: number) => {
      capturedCps = Number(cpm) / 60;
    },
  });
  return scope;
}

function isPattern(p: unknown): p is core.Pattern {
  return typeof (p as { queryArc?: unknown } | null)?.queryArc === 'function';
}

async function run(code: string, cycles: number): Promise<HeadlessResult> {
  await ensureScope();
  capturedCps = null;
  let pattern: unknown;
  try {
    ({ pattern } = await core.evaluate(code, transpiler));
  } catch (err) {
    throw new HeadlessEvalError(err instanceof Error ? err.message : String(err));
  }
  if (!isPattern(pattern)) throw new HeadlessEvalError('Code did not produce a pattern');
  let haps: core.Hap[];
  try {
    haps = pattern.queryArc(0, cycles);
  } catch (err) {
    throw new HeadlessEvalError(err instanceof Error ? err.message : String(err));
  }
  const events = haps
    .filter((h) => h.whole && h.hasOnset())
    .map((h) => ({
      cycleStart: h.whole!.begin.valueOf(),
      cycleEnd: h.whole!.end.valueOf(),
      value:
        typeof h.value === 'object' && h.value !== null
          ? { ...(h.value as Record<string, unknown>) }
          : { value: h.value },
    }))
    .sort((a, b) => a.cycleStart - b.cycleStart);
  return { cps: capturedCps, events };
}

/** Evaluates Strudel code and returns its onsets over `[0, cycles)`. Calls are serialized. */
export function evaluateHeadless(code: string, opts: { cycles: number }): Promise<HeadlessResult> {
  if (!Number.isFinite(opts.cycles) || opts.cycles <= 0) {
    return Promise.reject(new HeadlessEvalError('cycles must be a positive number'));
  }
  const next = queue.then(() => run(code, opts.cycles));
  queue = next.catch(() => undefined);
  return next;
}
