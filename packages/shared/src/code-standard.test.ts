import { describe, expect, it } from 'vitest';
import {
  HEADER_DETAILS,
  INSTRUMENT_COLORS,
  INSTRUMENT_LABELS,
  INSTRUMENTS,
  STRUDEL_VISUALS,
  VOLUME_SLIDER,
} from './index.js';

describe('code standard constants', () => {
  it('gives every instrument a label and a colour, and nothing else', () => {
    expect(Object.keys(INSTRUMENT_LABELS).sort()).toEqual([...INSTRUMENTS].sort());
    expect(Object.keys(INSTRUMENT_COLORS).sort()).toEqual([...INSTRUMENTS].sort());
  });

  it('uses a different colour for every instrument', () => {
    const colours = Object.values(INSTRUMENT_COLORS);
    expect(new Set(colours).size).toBe(colours.length);
    for (const c of colours) expect(c).toMatch(/^[a-z]+$/);
  });

  it('uses identifiers that are valid lowerCamelCase JavaScript names', () => {
    for (const name of INSTRUMENTS) expect(name).toMatch(/^[a-z][A-Za-z]*$/);
  });

  it('keeps header text free of quotes and newlines so it fits one comment line', () => {
    for (const text of Object.values(HEADER_DETAILS)) expect(text).not.toMatch(/["'`\n]/);
  });

  it('has a volume slider default inside its range', () => {
    expect(VOLUME_SLIDER.value).toBeGreaterThanOrEqual(VOLUME_SLIDER.min);
    expect(VOLUME_SLIDER.value).toBeLessThanOrEqual(VOLUME_SLIDER.max);
  });

  it('lists each Strudel visual once', () => {
    expect(new Set(STRUDEL_VISUALS).size).toBe(STRUDEL_VISUALS.length);
  });
});
