import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { checkOutput, passed } from './eval/checks.js';
import { isChat, loadFixtures } from './eval/fixtures.js';
import { scoreOutput, scorePassed } from './eval/score.js';
import {
  buildChatRequest,
  buildRequest,
  CHANGED_FILE_MARK,
  CHAT_CONTEXT_BUDGET,
  extractCode,
  MODEL,
  parseChatReply,
  SYSTEM_V1,
  SYSTEM_V2,
  type ChatTurn,
} from './index.js';

describe('SYSTEM_V1', () => {
  it('is byte-identical to v1 as shipped (v2 shares its pieces, so it must not drift)', () => {
    expect(createHash('sha256').update(SYSTEM_V1).digest('hex')).toBe(
      '66b6f2f2354f185abe00d900664971a7a631de1d99da9277c7ab5e3446a5cc3e',
    );
  });
});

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

  it('has new-track, edit and chat fixtures; every one that writes code sets a tempo', () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(12);
    expect(fixtures.some((f) => f.mode === 'edit')).toBe(true);
    const chat = fixtures.filter(isChat);
    expect(chat.length).toBeGreaterThanOrEqual(4);
    expect(chat.some((f) => !f.expectFile)).toBe(true);
    expect(chat.some((f) => f.currentCode === '')).toBe(true);
    expect(chat.some((f) => (f.turns ?? []).length > 0)).toBe(true);
    for (const f of fixtures) {
      if (!isChat(f) || f.expectFile) expect(f.constraints.bpm).toBeTypeOf('number');
    }
  });

  it.each(fixtures.map((f) => [f.id, f] as const))(
    '%s: the reference output passes every check (the dry run)',
    async (_id, f) => {
      const score = await scoreOutput(f, f.reference);
      expect(score, JSON.stringify(score)).toSatisfy(scorePassed);
    },
  );

  it('fails a chat reply with a missing, unexpected or broken file block', async () => {
    const [add, question] = ['chat-add-part', 'chat-question'].map((id) =>
      fixtures.find((f) => f.id === id)!,
    );
    expect(scorePassed(await scoreOutput(add!, 'Sure, added a bassline.'))).toBe(false);
    expect(
      scorePassed(await scoreOutput(question!, 'Faster:\n<file>\nsetcps(1)\ns("bd")\n</file>')),
    ).toBe(false);
    // Changed what was asked but dropped the existing drums (check 8).
    const dropped = await scoreOutput(
      add!,
      'Done.\n<file>\nsetcps(124/60/4)\nnote("a1*4").s("sawtooth")\n</file>',
    );
    expect(dropped.check).toMatchObject({ kept: false, missingKept: ['bd', 'cp', 'hh'] });
    expect(scorePassed(dropped)).toBe(false);
    // A file that never closed (cut off) is not a valid change.
    expect(scorePassed(await scoreOutput(add!, 'Done.\n<file>\nsetcps(124/60/4)\n'))).toBe(false);
  });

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

describe('parseChatReply', () => {
  it('a reply with no block changes nothing', () => {
    expect(parseChatReply('It runs at 110 BPM.')).toEqual({
      message: 'It runs at 110 BPM.',
      file: null,
    });
  });

  it('a fenced code example in the message is not a file', () => {
    const text = 'Change the first line:\n```js\nsetcps(128/60/4)\n```';
    expect(parseChatReply(text)).toEqual({ message: text, file: null });
  });

  it('splits a complete block from the message around it', () => {
    expect(parseChatReply('Added hats.\n<file>\nsetcps(1)\ns("hh*8")\n</file>\nEnjoy.')).toEqual({
      message: 'Added hats.\n\nEnjoy.',
      file: { code: 'setcps(1)\ns("hh*8")\n', complete: true },
    });
  });

  it('is safe on streaming text cut at any point', () => {
    expect(parseChatReply('Added hats.\n<fi')).toEqual({ message: 'Added hats.', file: null });
    expect(parseChatReply('Added hats.\n<file>\nsetcps(1)\ns("h')).toEqual({
      message: 'Added hats.',
      file: { code: 'setcps(1)\ns("h\n', complete: false },
    });
    expect(parseChatReply('Ok.\n<file>\ns("bd")\n</fi')).toEqual({
      message: 'Ok.',
      file: { code: 's("bd")\n', complete: false },
    });
    expect(parseChatReply('Ok.\n<file>\n')).toEqual({
      message: 'Ok.',
      file: { code: '', complete: false },
    });
  });

  it('tolerates a markdown fence inside the block', () => {
    expect(parseChatReply('Ok.\n<file>\n```js\ns("bd")\n```\n</file>').file).toEqual({
      code: 's("bd")\n',
      complete: true,
    });
  });
});

describe('buildChatRequest', () => {
  const turns: ChatTurn[] = [
    { role: 'user', text: 'a techno beat' },
    { role: 'assistant', text: 'Here is a beat.', changedFile: true },
    { role: 'user', text: 'what tempo?' },
    { role: 'assistant', text: '128 BPM.', changedFile: false },
  ];

  it('uses v2 and attaches the current file to the latest message only', () => {
    const { request, trimmed } = buildChatRequest({
      turns,
      message: 'busier hats',
      currentCode: 's("bd*4")',
    });
    expect(trimmed).toBe(false);
    expect(request.system).toBe(SYSTEM_V2);
    expect(request.model).toBe(MODEL);
    const messages = request.messages as { role: string; content: { text: string }[] }[];
    expect(messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant', 'user']);
    expect(messages[1]!.content[0]!.text).toBe(`Here is a beat.\n\n${CHANGED_FILE_MARK}`);
    expect(messages[3]!.content[0]!.text).toBe('128 BPM.');
    const latest = messages[4]!.content;
    expect(latest[0]!.text).toContain('<pattern>\ns("bd*4")\n</pattern>');
    expect(latest[1]!.text).toBe('busier hats');
    expect(
      messages.slice(0, 4).some((m) => m.content.some((c) => c.text.includes('<pattern>'))),
    ).toBe(false);
  });

  it('says when the file is empty', () => {
    const { request } = buildChatRequest({ turns: [], message: 'a pad', currentCode: '  \n' });
    const content = (request.messages[0]!.content as { text: string }[])[0]!.text;
    expect(content).toContain('The current file is empty.');
  });

  it('merges consecutive user turns so roles alternate', () => {
    const { request } = buildChatRequest({
      turns: [{ role: 'user', text: 'first try (failed)' }],
      message: 'retry',
      currentCode: 's("bd")',
    });
    expect(request.messages).toHaveLength(1);
    expect((request.messages[0]!.content as { text: string }[]).map((c) => c.text)).toEqual([
      'first try (failed)',
      expect.stringContaining('<pattern>'),
      'retry',
    ]);
  });

  it('drops the oldest turns over the budget, never the message or the file', () => {
    const long = 'x'.repeat(CHAT_CONTEXT_BUDGET / 2);
    const many: ChatTurn[] = [
      { role: 'user', text: long },
      { role: 'assistant', text: long, changedFile: false },
      { role: 'user', text: 'recent' },
      { role: 'assistant', text: 'recent reply', changedFile: true },
    ];
    const { request, trimmed } = buildChatRequest({
      turns: many,
      message: 'now',
      currentCode: 's("bd")',
    });
    expect(trimmed).toBe(true);
    const messages = request.messages as { role: string; content: { text: string }[] }[];
    expect(messages[0]!.role).toBe('user');
    expect(messages[0]!.content[0]!.text).toBe('recent');
    expect(messages.at(-1)!.content.map((c) => c.text)).toEqual([
      expect.stringContaining('s("bd")'),
      'now',
    ]);
    const total = messages.flatMap((m) => m.content).reduce((n, c) => n + c.text.length, 0);
    expect(total).toBeLessThanOrEqual(CHAT_CONTEXT_BUDGET);
  });
});
