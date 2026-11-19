import { describe, expect, it } from 'vitest';
import { SoundName } from '../protocol/player';
import { GROUP_IDS } from './sources';
import { previewCode, previewTemplate } from './previews';

describe('sound previews', () => {
  it('maps every group to exactly one fixed template', () => {
    for (const group of GROUP_IDS) {
      const entry =
        group === 'drum-machines'
          ? { name: 'RolandTR808', drums: ['bd', 'sd'] }
          : { name: 'piano' };
      expect(['pitched', 'bank', 'one-shot']).toContain(previewTemplate(group, entry));
      expect(previewCode(group, entry)).toMatch(/^setcps\(0\.5\); /);
    }
  });

  it('rejects a malicious name before producing code', () => {
    const name = 'a");fetch("x';
    expect(SoundName.safeParse(name).success).toBe(false);
    expect(() => previewCode('piano', { name })).toThrow();
  });

  it('uses only available preferred drums for a bank', () => {
    expect(previewCode('drum-machines', { name: 'RolandTR808', drums: ['hh', 'bd', 'cp'] })).toBe(
      'setcps(0.5); s("bd hh cp").bank("RolandTR808")',
    );
  });
});
