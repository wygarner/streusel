import { describe, expect, it } from 'vitest';
import { loadTeachingFixtures, scoreTeaching, teachingPassed } from './teaching.js';

describe('v10 teaching eval', () => {
  it.each(loadTeachingFixtures())(
    '$id reference is grounded, safe and playable',
    async (fixture) => {
      expect(teachingPassed(await scoreTeaching(fixture, fixture.reference))).toBe(true);
    },
  );

  it('rejects a generic, paste-oriented answer that invents the requested location', async () => {
    const fixture = loadTeachingFixtures().find((item) => item.uncertainty)!;
    const output = `<example>
<title>Generic build</title>
<cycles>1</cycles>
<code>setcpm(120/4)\ns("cp")</code>
<explanation>At measure 94, replace your build with this.</explanation>
<listen>Listen for tension.</listen>
<practice>Paste this into the file.</practice>
</example>`;
    const score = await scoreTeaching(fixture, output);
    expect(score.noTransferInstruction).toBe(false);
    expect(score.grounded).toBe(false);
    expect(score.located).toBe(false);
  });
});
