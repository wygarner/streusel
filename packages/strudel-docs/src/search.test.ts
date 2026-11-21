import { describe, expect, it } from 'vitest';
import { SearchIndex, tokenize } from './search.js';

describe('tokenize', () => {
  it('splits camelCase, keeps the whole word, and lowercases', () => {
    expect(tokenize('pickRestart')).toEqual(['pickrestart', 'pick', 'restart']);
  });

  it('joins hyphenated words and ignores markdown emphasis', () => {
    expect(tokenize('the **l**ow-**p**ass filter')).toEqual(
      expect.arrayContaining(['lowpass', 'low', 'pass', 'filter']),
    );
  });
});

describe('SearchIndex', () => {
  const index = new SearchIndex([
    { id: 'fn:filter', names: ['filter'], fields: [{ text: 'filter keeps events', weight: 1 }] },
    {
      id: 'fn:lpf',
      names: ['lpf', 'cutoff'],
      fields: [{ text: 'Applies the cutoff of the low-pass filter', weight: 1 }],
    },
    { id: 'song:markov', fields: [{ text: 'functions markovchain js', weight: 1 }] },
  ]);

  it('ranks the function first when the whole query is its name (or a synonym, or `.name`)', () => {
    expect(index.search('lpf', 3)[0]!.id).toBe('fn:lpf');
    expect(index.search('.cutoff', 3)[0]!.id).toBe('fn:lpf');
  });

  it("doesn't let one word that is a function name hijack a longer query", () => {
    // The exact-name boost (+50) applies only when the whole query is the name.
    expect(index.search('filter', 3)[0]!.score).toBeGreaterThan(50);
    expect(Math.max(...index.search('lowpass filter', 3).map((h) => h.score))).toBeLessThan(50);
    expect(index.search('lowpass filter', 3).map((h) => h.id)).toContain('fn:lpf');
  });

  it('expands a word that matches nothing to the words it prefixes', () => {
    expect(index.search('markov', 3).map((h) => h.id)).toEqual(['song:markov']);
  });

  it('returns nothing for no match or an empty query, and respects the limit', () => {
    expect(index.search('zzzz', 3)).toEqual([]);
    expect(index.search('  ', 3)).toEqual([]);
    expect(index.search('filter', 1)).toHaveLength(1);
  });
});
