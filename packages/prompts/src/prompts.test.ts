import { describe, expect, it } from 'vitest';
import { checkOutput, passed } from './eval/checks.js';
import { loadFixtures } from './eval/fixtures.js';
import { buildRequest, extractCode, MODEL, SYSTEM_V1 } from './index.js';

describe('buildRequest', () => {
  it('new track: the prompt is the only user content', () => {
    const r = buildRequest({ mode: 'new', prompt: 'a beat' });
    expect(r.model).toBe(MODEL);
    expect(r.system).toBe(SYSTEM_V1);
    expect(r.thinking).toEqual({ type: 'adaptive' });
    expect(r.fallbacks).toBe('default');
    expect(r.messages).toEqual([{ role: 'user', content: [{ type: 'text', text: 'a beat' }] }]);
  });

  it('edit: the current code goes in its own block, before the request', () => {
    const r = buildRequest({ mode: 'edit', prompt: 'faster', currentCode: 's("bd")' });
    const content = r.messages[0]!.content as { text: string }[];
    expect(content).toHaveLength(2);
    expect(content[0]!.text).toContain('<pattern>\ns("bd")\n</pattern>');
    expect(content[1]!.text).toBe('faster');
  });
});

describe('extractCode', () => {
  it('passes plain code through', () => {
    expect(extractCode('setcps(1)\ns("bd")')).toBe('setcps(1)\ns("bd")\n');
  });
  it('strips a markdown fence, complete or still streaming', () => {
    expect(extractCode('```javascript\nsetcps(1)\ns("bd")\n```')).toBe('setcps(1)\ns("bd")\n');
    expect(extractCode('```js\nsetcps(1)\ns("b')).toBe('setcps(1)\ns("b\n');
  });
  it('drops a line of prose before the code', () => {
    expect(extractCode('Here is your beat:\nsetcps(1)\ns("bd")')).toBe('setcps(1)\ns("bd")\n');
  });
  it('returns empty for empty text', () => {
    expect(extractCode('')).toBe('');
  });
});

describe('eval fixtures and checks', () => {
  const fixtures = loadFixtures();

  it('has new-track and edit fixtures, each with constraints', () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(8);
    expect(fixtures.some((f) => f.mode === 'edit')).toBe(true);
    for (const f of fixtures) expect(f.constraints.bpm).toBeTypeOf('number');
  });

  it.each(fixtures.map((f) => [f.id, f] as const))(
    '%s: the reference output passes every check (the dry run)',
    async (_id, f) => {
      const r = await checkOutput(f.reference, f.constraints);
      expect(r, JSON.stringify(r)).toSatisfy(passed);
    },
  );

  it('fails code that does not parse, does not evaluate, or misses constraints', async () => {
    expect((await checkOutput('s("bd [', {})).parses).toBe(false);
    expect((await checkOutput('nope()', {})).evaluates).toBe(false);
    const wrong = await checkOutput('setcps(100/60/4)\ns("bd")', {
      bpm: 124,
      instruments: ['bd', 'hh'],
    });
    expect(wrong).toMatchObject({ tempo: false, instruments: false, missingInstruments: ['hh'] });
    expect(passed(wrong)).toBe(false);
    expect((await checkOutput('setcps(1)\nsilence', {})).hasEvents).toBe(false);
  });
});
