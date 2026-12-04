import { describe, expect, it } from 'vitest';
import {
  listFunctions,
  lookupFunction,
  OTHER_TOPIC,
  resolveFunction,
  searchFunctions,
  REFERENCE_SEARCH_LIMIT,
} from './reference.js';

describe('listFunctions (#88)', () => {
  const list = listFunctions();

  it('lists the visible functions A–Z, without internal helpers or empty entries', () => {
    expect(list.length).toBeGreaterThan(300);
    expect(list.some((f) => f.name.startsWith('_'))).toBe(false);
    expect(list.every((f) => f.description.trim() || f.examples.length)).toBe(true);
    const names = list.map((f) => f.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(new Set(names).size).toBe(names.length);
  });

  it('gives each function a topic from its strudel.cc page, or Other, and a URL', () => {
    const lpf = list.find((f) => f.name === 'lpf')!;
    expect(lpf).toMatchObject({ topic: 'Audio effects', url: 'https://strudel.cc/learn/effects/' });
    expect(list.find((f) => f.name === 'pianoroll')!.topic).toBe('Visual Feedback');
    expect(list.some((f) => f.topic === OTHER_TOPIC)).toBe(true);
    for (const f of list) expect(f.url).toMatch(/^https:\/\//);
  });
});

describe('resolveFunction', () => {
  it('maps names and synonyms, ignoring case, a leading dot and trailing ()', () => {
    expect(resolveFunction('lpf')).toBe('lpf');
    expect(resolveFunction('cutoff')).toBe('lpf');
    expect(resolveFunction('.LPF()')).toBe('lpf');
    expect(resolveFunction('notAFunction')).toBeNull();
    expect(resolveFunction('_euclidRot')).toBeNull();
  });
});

describe('searchFunctions', () => {
  it('ranks an exact name or synonym first', () => {
    expect(searchFunctions('cutoff')[0]).toBe('lpf');
    expect(searchFunctions('.lpf')[0]).toBe('lpf');
    expect(searchFunctions('LPF')[0]).toBe('lpf');
  });

  it('matches part of a name or synonym', () => {
    const hits = searchFunctions('roll');
    expect(hits).toContain('pianoroll');
    expect(searchFunctions('utof')).toContain('lpf'); // part of the synonym "cutoff"
  });

  it('also matches description words, and returns nothing for gibberish or an empty query', () => {
    expect(searchFunctions('low-pass filter')).toContain('lpf');
    expect(searchFunctions('zzqxv')).toEqual([]);
    expect(searchFunctions('  ')).toEqual([]);
  });

  it('returns unique, visible names within the limit', () => {
    const hits = searchFunctions('e');
    expect(hits.length).toBe(REFERENCE_SEARCH_LIMIT);
    expect(new Set(hits).size).toBe(hits.length);
    expect(hits.every((n) => resolveFunction(n) === n)).toBe(true);
  });
});

describe('lookupFunction (#178)', () => {
  it('finds the visible function for a name, with no synonym', () => {
    expect(lookupFunction('lpf')).toMatchObject({ fn: { name: 'lpf' }, synonym: null });
    expect(lookupFunction('.LPF')).toMatchObject({ fn: { name: 'lpf' }, synonym: null });
  });

  it('reports a synonym as written and returns the main function', () => {
    expect(lookupFunction('cutoff')).toMatchObject({ fn: { name: 'lpf' }, synonym: 'cutoff' });
  });

  it('returns null for unknown words and hidden or internal entries', () => {
    expect(lookupFunction('myBeat')).toBeNull();
    expect(lookupFunction('_euclidRot')).toBeNull();
    expect(lookupFunction('')).toBeNull();
  });

  it("prefers a real name over another function's synonym", () => {
    for (const f of listFunctions()) expect(lookupFunction(f.name)!.fn.name).toBe(f.name);
  });
});
