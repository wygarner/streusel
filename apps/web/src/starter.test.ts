import { checkStandard } from '@streusel/pattern-gen';
import { describe, expect, it } from 'vitest';
import { STARTER_CODE } from './App';

describe('new-track starter (#93)', () => {
  it('follows the code standard with labels: header, setcpm, drums group, sliders, piano roll', () => {
    expect(checkStandard(STARTER_CODE, { kind: 'create', labels: true })).toEqual({
      ok: true,
      failures: [],
    });
    expect(STARTER_CODE).toContain('setcpm(120/4)');
    // One volume slider each for the kick and the hats (#95), none on the mix line.
    expect(STARTER_CODE).toContain('kick: s("bd*4").gain(slider(0.8, 0, 1)),');
    expect(STARTER_CODE).toContain('hats: s("[~ hh]*4").gain(slider(0.6, 0, 1)),');
    expect(STARTER_CODE.match(/\bslider\(/g)).toHaveLength(2);
    expect(STARTER_CODE.trimEnd()).toMatch(/\.pianoroll\(\{ labels: 1 \}\)$/);
    expect(STARTER_CODE).toContain('Write your own pattern here, or convert audio on Imports.');
  });
});
