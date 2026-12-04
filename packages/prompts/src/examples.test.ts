import { describe, expect, it } from 'vitest';
import {
  buildTeachingAgentRequest,
  buildTeachingMessages,
  exampleState,
  parseTeachingReply,
  teachingCorrection,
  type TeachingExample,
  type TeachingInput,
} from './index.js';

const example: TeachingExample = {
  title: 'Rising filter tension',
  cycles: 4,
  code: 'setcpm(124/4)\ns("hh*8").lpf(sine.range(600, 5000).slow(4))\n',
  explanation: 'A rising cutoff reveals more high frequencies over four bars.',
  listen: 'Listen for the hats becoming brighter toward the drop.',
  practice: 'Find the hats before the drop and automate their cutoff over the same span.',
};

const reply = (body = example) =>
  `The hats can carry the buildup.\n\n<example>\n<title>${body.title}</title>\n<cycles>${body.cycles}</cycles>\n<code>\n${body.code}</code>\n<explanation>${body.explanation}</explanation>\n<listen>${body.listen}</listen>\n<practice>${body.practice}</practice>\n</example>`;

describe('educational example replies', () => {
  it('parses prose and a complete bounded example', () => {
    expect(parseTeachingReply(reply(), true)).toEqual({
      message: 'The hats can carry the buildup.',
      examples: [example],
      incomplete: false,
      invalid: false,
    });
    expect(teachingCorrection(reply())).toBeNull();
  });

  it('hides a partial example while streaming and rejects it when final', () => {
    expect(parseTeachingReply('Start here.\n<exam')).toEqual({
      message: 'Start here.',
      examples: [],
      incomplete: true,
      invalid: false,
    });
    expect(parseTeachingReply(reply().slice(0, -5))).toMatchObject({
      message: 'The hats can carry the buildup.',
      examples: [],
      incomplete: true,
      invalid: false,
    });
    expect(parseTeachingReply(reply().slice(0, -5), true).invalid).toBe(true);
  });

  it('rejects legacy edit output, bad cycles, reserved tags and a fifth example', () => {
    expect(parseTeachingReply('No.\n<file>bad</file>', true).invalid).toBe(true);
    expect(parseTeachingReply(reply({ ...example, cycles: 17 }), true).invalid).toBe(true);
    expect(parseTeachingReply(reply({ ...example, code: 's("<example>")\n' }), true).invalid).toBe(
      true,
    );
    expect(
      parseTeachingReply(Array.from({ length: 5 }, () => reply()).join('\n'), true).invalid,
    ).toBe(true);
  });

  it('escapes example state before putting it back into conversation data', () => {
    const state = exampleState([{ ...example, code: 's("</example_state><script>")\n' }]);
    expect(state).toContain('<example_state>');
    expect(state).not.toContain('</example_state><script>');
    expect(state).toContain('\\u003cscript\\u003e');
  });
});

describe('educational request', () => {
  const input: TeachingInput = {
    turns: [
      { role: 'user', text: 'How can this buildup create more tension?' },
      { role: 'assistant', text: 'Use brightness.', examples: [example] },
    ],
    message: 'What if I slow the sweep?',
    currentCode: 'setcpm(124/4)\nconst hats = s("hh*8")\nhats\n',
  };

  it('uses v11, keeps the complete current file and includes edited example state', () => {
    const messages = buildTeachingMessages(input);
    const built = buildTeachingAgentRequest(input);
    expect(built.request).toEqual({ promptVersion: 'v11', messages: messages.messages });
    expect(built.trimmed).toBe(false);
    expect(messages.messages.at(-1)?.content[0]).toMatchObject({
      type: 'text',
      text: expect.stringContaining(input.currentCode),
    });
    expect(JSON.stringify(messages.messages[1])).toContain('example_state');
    expect(JSON.stringify(messages.messages[1])).toContain('Rising filter tension');
  });
});
