import { checkStandard } from '@streusel/pattern-gen';
import { describe, expect, it } from 'vitest';
import { STARTER_CODE } from './App';

describe('new-track starter (#93, #111)', () => {
  it('follows the code standard with labels: header, setcpm, drums group, sliders, piano roll', () => {
    expect(checkStandard(STARTER_CODE, { kind: 'create', labels: true })).toEqual({
      ok: true,
      failures: [],
    });
    expect(STARTER_CODE).toContain('setcpm(120/4)');
    // A 909 kick, D-70 hats (#111) and a jvbass line, nine sliders each (the bass has lpq instead of speed).
    expect(STARTER_CODE).toContain('kick: s("bd*4").bank("RolandTR909")');
    expect(STARTER_CODE).toContain('hats: s("[~ hh]*4").bank("RolandD70")');
    expect(STARTER_CODE).toContain('const bass = note("<[a1 ~ ~ ~ ~ ~ ~ ~]>")');
    expect(STARTER_CODE).toContain('bass.color("dodgerblue").label("bass"),');
    expect(STARTER_CODE.match(/\bslider\(/g)).toHaveLength(27);
    expect(STARTER_CODE.trimEnd()).toMatch(/\.pianoroll\(\{ labels: 1 \}\)$/);
    expect(STARTER_CODE).toContain('Write your own pattern here, or convert audio on Imports.');
  });

  it('starts every slider inside its range, so each thumb sits on its number (#109, #111)', () => {
    const sliders = [...STARTER_CODE.matchAll(/slider\(([^,]+), ([^,]+), ([^,)]+)\)/g)];
    expect(sliders.length).toBe(27);
    for (const [, value, min, max] of sliders) {
      expect(Number(value)).toBeGreaterThanOrEqual(Number(min));
      expect(Number(value)).toBeLessThanOrEqual(Number(max));
    }
  });
});
