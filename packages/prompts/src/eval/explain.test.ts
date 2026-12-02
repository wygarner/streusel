import { describe, expect, it } from 'vitest';
import { applyEdits } from '../edits.js';
import {
  checkExplanation,
  codeLike,
  explanationPassed,
  partNames,
  proseWords,
  quotes,
  sentences,
  spacingFree,
} from './explain.js';
import { loadFixtures } from './fixtures.js';
import { cellQuote } from './report.js';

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

describe('v8 rules (#192)', () => {
  const ORIGINAL = 'stack(\n  s("bd*4"),\n  s("hh*8").lpf(800),\n  s("rd*2"),\n)\n';
  const v8 = (
    message: string,
    code: string,
    changes: Parameters<typeof checkExplanation>[0]['changes'],
  ) => checkExplanation({ message, code, changes, original: ORIGINAL, version: 'v8' });

  it('a quote of replaced code passes only when its sentence says so, and only on v8', () => {
    const code = ORIGINAL.replace('.lpf(800)', '.lpf(1200)');
    const at = ORIGINAL.indexOf('800');
    const changes = [{ from: at, to: at + 3, insert: '1200', edit: 1 }];
    const labelled = 'Brighter: replaced `.lpf(800)` with `.lpf(1200)`.';
    expect(v8(labelled, code, changes).quotesReal).toBe(true);
    expect(v8('Brighter: `.lpf(800)` is now `.lpf(1200)`.', code, changes).quotesReal).toBe(false);
    // Removed code must have been in the file before.
    expect(v8('Replaced `.lpf(999)` with `.lpf(1200)`.', code, changes).quotesReal).toBe(false);
    // v7 is scored as it shipped: the old code is never allowed.
    expect(checkExplanation({ message: labelled, code, changes }).quotesReal).toBe(false);
  });

  it('a deletion must be mentioned on v8; v7 never asked', () => {
    const code = ORIGINAL.replace('  s("rd*2"),\n', '');
    const at = ORIGINAL.indexOf('  s("rd*2")');
    const changes = [{ from: at, to: at + '  s("rd*2"),\n'.length, insert: '', edit: 1 }];
    expect(v8('Took out the ride.', code, changes).eachExplained).toBe(false);
    expect(v8('Removed the ride.', code, changes).eachExplained).toBe(true);
    expect(checkExplanation({ message: 'Took out the ride.', code, changes }).eachExplained).toBe(
      true,
    );
  });

  it('one idea on several parts is covered by one example plus the other parts named', () => {
    const before = 'stack(\n  a.s("flute"),\n  b.s("piano"),\n)\n';
    const edits = [
      { old: '  a.s("flute"),', new: '  a.s("flute").color("silver").label("flute"),' },
      {
        old: '  b.s("piano"),',
        new: '  b.s("piano").color("violet").label("piano"),',
        label: 'keys colour',
      },
    ];
    const applied = applyEdits(before, edits);
    if (!applied.ok) throw new Error('edits failed');
    const run = (message: string) =>
      checkExplanation({
        message,
        code: applied.code,
        changes: applied.changes,
        original: before,
        version: 'v8',
      });
    const example = 'Each part gets a colour and name: `.color("silver").label("flute")`';
    expect(run(`${example}, and the same on the piano.`).eachExplained).toBe(true);
    expect(run(`${example}, and the same on the keys colour.`).eachExplained).toBe(true); // edit label
    expect(run(`${example}.`).eachExplained).toBe(false);
    // On v7 a name isn't enough: every change needs a quote.
    const v7 = checkExplanation({
      message: `${example}, and the same on the piano.`,
      code: applied.code,
      changes: applied.changes,
    });
    expect(v7.eachExplained).toBe(false);
  });

  it('counts prose words only: fenced code left out, each inline quote one word', () => {
    expect(
      proseWords('Two words `s("bd*4").gain(0.5)` here.\n```\nlots of code words here\n```'),
    ).toBe(4);
    expect(
      partNames('  const bass = note("a1").s("sawtooth").label("sub bass"),', 'low end'),
    ).toEqual(['low end', 'sub bass', 'bass', 'sawtooth']);
  });

  it('limits edits to 120 prose words and whole files to 160', () => {
    const at = ORIGINAL.indexOf('800');
    const code = ORIGINAL.replace('800', '1200');
    const changes = [{ from: at, to: at + 3, insert: '1200', edit: 1 }];
    const msg = (n: number) => `\`.lpf(1200)\` ${'word '.repeat(n - 1)}`;
    expect(v8(msg(120), code, changes).short).toBe(true);
    expect(v8(msg(121), code, changes).short).toBe(false);
    expect(v8(`\`s("bd*4")\` \`s("rd*2")\` ${'word '.repeat(158)}`, ORIGINAL, null).short).toBe(
      true,
    );
  });

  it('splits sentences without breaking on dots inside code', () => {
    expect(sentences('Use `.slow(4). fast` now. Then stop.').map((s) => s.quotes)).toEqual([
      ['.slow(4). fast'],
      [],
    ]);
  });
});

describe('Amendment 1 (#192: Q6′, Q8, Q9)', () => {
  const ORIGINAL = 'stack(\n  s("bd*4"),\n  s("hh*8").jux(rev),\n)\n';
  const opts = (message: string, version = 'v8') => ({
    message,
    code: ORIGINAL,
    changes: null,
    original: ORIGINAL,
    explained: ['jux'],
    version,
    detail: true,
  });

  it('Q6′: a summary sentence and a short later mention of an explained term pass on v8', () => {
    const msg = 'Added `.jux(rev)` to the hats. As before, jux splits left and right.';
    expect(checkExplanation(opts(msg)).noRepeat).toBe(true);
    // v7 is scored as it shipped: two sentences naming the term fail.
    expect(checkExplanation(opts(msg, 'v7')).noRepeat).toBe(false);
  });

  it('Q6′: a later sentence over 15 prose words that names the term fails on v8', () => {
    const long =
      'Added `.jux(rev)` to the hats. The jux function takes the pattern, plays it once in the left ' +
      'speaker and once reversed in the right speaker for width.';
    const r = checkExplanation(opts(long));
    expect(r.noRepeat).toBe(false);
    expect(r.failures).toContain('re-explained 1 term(s)');
    // The first sentence alone may be long: it is the summary.
    const first =
      'Added `.jux(rev)` so the jux on the hats plays the pattern forwards on one side and reversed ' +
      'on the other, which widens them a lot.';
    expect(checkExplanation(opts(first)).noRepeat).toBe(true);
  });

  it('Q6′: inline quotes count as one word in the 15', () => {
    // 15 prose words with the long quote counted as one: passes.
    const ok = `Done. Here \`s("hh*8").jux(rev).gain(0.5).lpf(900)\` uses jux ${'w '.repeat(10)}end.`;
    expect(proseWords(sentences(ok)[1]!.text)).toBe(15);
    expect(checkExplanation(opts(ok)).noRepeat).toBe(true);
    const over = ok.replace('end.', 'more end.');
    expect(checkExplanation(opts(over)).noRepeat).toBe(false);
  });

  it('Q9: spacing next to brackets and commas is ignored on v8, other spacing still counts', () => {
    expect(spacingFree('s( "bd*4" ) , x [ a b ]')).toBe('s("bd*4"),x[a b]');
    const v8 = (message: string, version = 'v8') =>
      checkExplanation({ message, code: CODE, changes: null, version, original: CODE }).quotesReal;
    expect(v8('Uses `s( "hh*8" ).gain( 0.6 )` now.')).toBe(true);
    expect(v8('Uses `stack( s("bd*4") ,` now.')).toBe(true);
    // Spaces between steps in mini-notation are content: a different spacing there fails.
    expect(v8('Uses `s("bd* 4")` now.')).toBe(false);
    expect(v8('Uses `s("hh*8"). gain(0.6)` now.')).toBe(false);
    // v7 is scored as it shipped.
    expect(v8('Uses `s( "hh*8" ).gain( 0.6 )` now.', 'v7')).toBe(false);
  });

  it('Q9 also applies to labelled removed code', () => {
    const code = CODE.replace('.gain(0.6)', '');
    const at0 = CODE.indexOf('.gain(0.6)');
    const r = checkExplanation({
      message: 'Removed `.gain( 0.6 )` from the hats.',
      code,
      changes: [{ from: at0, to: at0 + 10, insert: '', edit: 1 }],
      version: 'v8',
      original: CODE,
    });
    expect(r.quotesReal).toBe(true);
  });

  it('Q8: lists up to 3 failing quotes for the report, and keeps them out of the notes', () => {
    const msg = 'Try `a("1")`, `b("2")`, `c("3")`, `d("4")` and `s("bd*4")`.';
    const r = checkExplanation({ message: msg, code: CODE, changes: null, version: 'v8' });
    expect(r.quotesReal).toBe(false);
    expect(r.failingQuotes).toEqual(['a("1")', 'b("2")', 'c("3")']);
    expect(r.failures.join(' ')).not.toMatch(/a\("1"\)/);
    const ok = checkExplanation({ message: 'Uses `s("bd*4")`.', code: CODE, changes: null });
    expect(ok.failingQuotes).toEqual([]);
  });

  it('Q8: a report quote is truncated to 60 characters and escaped for the table', () => {
    expect(cellQuote('a|b`c`')).toBe('«a\\|b\\`c\\`»');
    expect(cellQuote('x\ny')).toBe('«x\\ny»');
    const long = 'z'.repeat(80);
    expect(cellQuote(long)).toBe(`«${'z'.repeat(60)}…»`);
    expect(cellQuote(long)).not.toContain('|');
  });
});
