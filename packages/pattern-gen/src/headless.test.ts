import { describe, expect, it } from 'vitest';
import { evaluateHeadless, HeadlessEvalError } from './headless.js';

describe('evaluateHeadless', () => {
  it('captures setcps and lists onsets over the requested cycles', async () => {
    const { cps, events } = await evaluateHeadless('setcps(0.5)\ns("bd sd")', { cycles: 2 });
    expect(cps).toBe(0.5);
    expect(events.map((e) => [e.cycleStart, e.value.s])).toEqual([
      [0, 'bd'],
      [0.5, 'sd'],
      [1, 'bd'],
      [1.5, 'sd'],
    ]);
  });

  it('captures setcpm as cycles per second', async () => {
    const { cps } = await evaluateHeadless('setcpm(30)\nnote("c3")', { cycles: 1 });
    expect(cps).toBe(0.5);
  });

  it('reports null cps when the code sets no tempo', async () => {
    const { cps } = await evaluateHeadless('note("c3 e3")', { cycles: 1 });
    expect(cps).toBeNull();
  });

  it('wraps parse and runtime errors', async () => {
    await expect(evaluateHeadless('note("c3 [")', { cycles: 1 })).rejects.toBeInstanceOf(
      HeadlessEvalError,
    );
    await expect(evaluateHeadless('undefinedFunction()', { cycles: 1 })).rejects.toBeInstanceOf(
      HeadlessEvalError,
    );
  });

  it('rejects code that produces no pattern, and bad cycle counts', async () => {
    await expect(evaluateHeadless('1 + 1', { cycles: 1 })).rejects.toThrow(
      /did not produce a pattern/,
    );
    await expect(evaluateHeadless('s("bd")', { cycles: 0 })).rejects.toBeInstanceOf(
      HeadlessEvalError,
    );
  });

  it('never touches audio', async () => {
    let touched = false;
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'AudioContext');
    Object.defineProperty(globalThis, 'AudioContext', {
      configurable: true,
      get() {
        touched = true;
        return undefined;
      },
    });
    try {
      await evaluateHeadless('setcps(1)\nstack(s("bd hh"), note("c3").s("sawtooth"))', {
        cycles: 4,
      });
    } finally {
      if (descriptor) Object.defineProperty(globalThis, 'AudioContext', descriptor);
      else delete (globalThis as { AudioContext?: unknown }).AudioContext;
    }
    expect(touched).toBe(false);
  });

  it('serializes concurrent calls so tempo capture does not leak between them', async () => {
    const [a, b] = await Promise.all([
      evaluateHeadless('setcps(0.25)\ns("bd")', { cycles: 1 }),
      evaluateHeadless('setcps(0.75)\ns("sd")', { cycles: 1 }),
    ]);
    expect([a.cps, b.cps]).toEqual([0.25, 0.75]);
  });
});
