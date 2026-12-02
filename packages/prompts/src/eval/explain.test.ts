import { describe, expect, it } from 'vitest';
import { checkExplanation, codeLike, explanationPassed, quotes } from './explain.js';
import { loadFixtures } from './fixtures.js';

const CODE = 'stack(\n  s("bd*4"),\n  s("hh*8").gain(0.6),\n)\n';

describe('quotes', () => {
  it('reads inline code and the lines of fenced blocks, squashing whitespace', () => {
    expect(
      quotes('Use `s("bd*4")` and\n```js\nstack(\n  a,\n)\n```\nthen `  .fast( 2 ) `.'),
    ).toEqual(['stack(', 'a,', ')', 's("bd*4")', '.fast( 2 )']);
  });

  it('treats single symbols and plain words as not code-like', () => {
    expect(['*', '<>', 'sine', 'labels: 1'].map(codeLike)).toEqual([false, false, false, false]);
    expect(['.gain(0.6)', '"hh*8"', '[~ hh]'].map(codeLike)).toEqual([true, true, true]);
  });
});

describe('checkExplanation (checks 21–24, #180)', () => {
  const at = CODE.indexOf('.gain(0.6)');
  const change = { from: at, to: at, insert: '.gain(0.6)', edit: 1 };

  it('passes when each change is quoted from the file', () => {
    const r = checkExplanation({
      message: 'Quieter hats: `.gain(0.6)` scales the volume.',
      code: CODE,
      changes: [change],
    });
    expect(explanationPassed(r)).toBe(true);
    expect(r.walkthrough).toBeNull();
  });

  it('check 21 fails on a quote that is not in the file', () => {
    const r = checkExplanation({
      message: 'Quieter: `.gain(0.6)` and `.lpf(300)`.',
      code: CODE,
      changes: [change],
    });
    expect([r.quotesReal, r.failures]).toEqual([false, ['1 quote(s) not in the file']]);
  });

  it('check 22 fails when a change has no quote; a deletion needs none', () => {
    const r = checkExplanation({ message: 'Quieter hats.', code: CODE, changes: [change] });
    expect(r.eachExplained).toBe(false);
    const deletion = { from: 0, to: 4, insert: '', edit: 1 };
    expect(
      checkExplanation({ message: 'Removed it.', code: CODE, changes: [deletion] }).eachExplained,
    ).toBe(true);
  });

  it('check 23 limits length unless the user asked for detail', () => {
    const long = `\`.gain(0.6)\` ${'word '.repeat(170)}`;
    expect(checkExplanation({ message: long, code: CODE, changes: [change] }).short).toBe(false);
    expect(
      checkExplanation({ message: long, code: CODE, changes: [change], detail: true }).short,
    ).toBeNull();
  });

  it('check 24 needs two quotes from a whole new file', () => {
    const one = checkExplanation({ message: 'Drums: `s("bd*4")`.', code: CODE, changes: null });
    expect(one.walkthrough).toBe(false);
    const two = checkExplanation({
      message: 'Drums: `s("bd*4")`, hats `s("hh*8")`.',
      code: CODE,
      changes: null,
    });
    expect(two.walkthrough).toBe(true);
  });

  it('flags a term explained again across several sentences', () => {
    const again = checkExplanation({
      message: '`.gain(0.6)` again. gain scales volume. A higher gain is louder.',
      code: CODE,
      changes: [change],
      explained: ['gain'],
    });
    expect(again.noRepeat).toBe(false);
  });

  it('never puts quoted text in its notes', () => {
    const r = checkExplanation({ message: '`SECRET("x")`', code: CODE, changes: [change] });
    expect(r.failures.join(' ')).not.toContain('SECRET');
  });
});

describe('explain fixtures', () => {
  it('every fixture with `explain` has a v7 reference', () => {
    const explain = loadFixtures().filter((f) => 'explain' in f && f.explain);
    expect(explain.length).toBeGreaterThanOrEqual(8);
    for (const f of explain)
      expect('explainReference' in f && f.explainReference, f.id).toBeTruthy();
  });
});
