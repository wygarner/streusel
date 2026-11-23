import { checkStandard } from '@streusel/pattern-gen';
import { describe, expect, it } from 'vitest';
import { STARTER_CODE } from './App';

describe('new-track starter (#93)', () => {
  it('follows the code standard with labels: header, setcpm, drums group, slider, piano roll', () => {
    expect(checkStandard(STARTER_CODE, { kind: 'create', labels: true })).toEqual({
      ok: true,
      failures: [],
    });
    expect(STARTER_CODE).toContain('setcpm(120/4)');
    expect(STARTER_CODE).toContain('kick: s("bd*4")');
    expect(STARTER_CODE).toContain('hats: s("[~ hh]*4")');
    expect(STARTER_CODE.match(/\bslider\(/g)).toHaveLength(1);
    expect(STARTER_CODE.trimEnd()).toMatch(/\.pianoroll\(\{ labels: 1 \}\)$/);
    expect(STARTER_CODE).toContain('Write your own pattern here, or convert audio on Imports.');
  });
});
