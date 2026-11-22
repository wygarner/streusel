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

  it('evaluates Strudel visuals and their inline forms as no-ops', async () => {
    const plain = await evaluateHeadless('note("c3 e3").color("orange")', { cycles: 1 });
    for (const visual of ['pianoroll', 'punchcard', 'scope', 'spectrum', 'spiral', 'pitchwheel']) {
      for (const call of [`.${visual}()`, `._${visual}()`, `.${visual}({ fold: 1 })`]) {
        const { events } = await evaluateHeadless(`note("c3 e3").color("orange")${call}`, {
          cycles: 1,
        });
        expect(events).toEqual(plain.events);
      }
    }
  });

  it('evaluates a slider as its starting value', async () => {
    const { events } = await evaluateHeadless('s("bd sd").gain(slider(0.8, 0, 1))', {
      cycles: 1,
    });
    expect(events.map((e) => e.value.gain)).toEqual([0.8, 0.8]);
    const stepped = await evaluateHeadless('note("c3").lpf(slider(800, 100, 4000, 10))', {
      cycles: 1,
    });
    expect(stepped.events[0]!.value.cutoff ?? stepped.events[0]!.value.lpf).toBe(800);
  });

  it('evaluates a standard-form track with groups, a mix, colours, sliders and a piano roll', async () => {
    const code = [
      '// @details Written with Streusel Create.',
      'setcpm(120/4)',
      'const drums = {',
      '  kick: s("bd ~ bd ~"),',
      '  snare: s("~ sd ~ sd"),',
      '}',
      'const bass = note("<a1 f1>").s("sawtooth")',
      'stack(',
      '  stack(...Object.values(drums)).color("orange").gain(slider(0.8, 0, 1)),',
      '  bass.color("dodgerblue").gain(slider(0.8, 0, 1)),',
      ').pianoroll()',
    ].join('\n');
    const { cps, events } = await evaluateHeadless(code, { cycles: 2 });
    expect(cps).toBe(0.5);
    expect(events.filter((e) => e.value.s === 'bd')).toHaveLength(4);
    expect(events.filter((e) => e.value.s === 'sd')).toHaveLength(4);
    expect(events.filter((e) => e.value.s === 'sawtooth')).toHaveLength(2);
    expect(new Set(events.map((e) => e.value.color))).toEqual(new Set(['orange', 'dodgerblue']));
  });

  it('serializes concurrent calls so tempo capture does not leak between them', async () => {
    const [a, b] = await Promise.all([
      evaluateHeadless('setcps(0.25)\ns("bd")', { cycles: 1 }),
      evaluateHeadless('setcps(0.75)\ns("sd")', { cycles: 1 }),
    ]);
    expect([a.cps, b.cps]).toEqual([0.25, 0.75]);
  });
});
