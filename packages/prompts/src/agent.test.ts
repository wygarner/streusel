import { describe, expect, it, vi } from 'vitest';
import {
  AiMessagesRequest,
  type AiAssistantBlock,
  type AiMessage,
  type AiStopReason,
} from '@streusel/shared';
import {
  AgentAborted,
  buildAgentRequest,
  MAX_LOOKUPS_PER_TURN,
  parseChatReply,
  runAgentTurn,
  ToolError,
  type AgentEvent,
  type AgentStream,
  type AgentStreamResult,
  type ToolExecutors,
} from './index.js';

const usage = { inputTokens: 10, outputTokens: 5 };

/** A scripted provider: each call returns the next response and records the request it got. */
function scripted(responses: { text?: string; content: AiAssistantBlock[]; stop: AiStopReason }[]) {
  const requests: AiMessagesRequest[] = [];
  const stream: AgentStream = async (request, { onText }) => {
    // Snapshot: the loop keeps appending to its own array.
    requests.push(structuredClone(request));
    const next = responses.shift();
    if (!next) throw new Error('no more scripted responses');
    if (next.text) onText(next.text);
    return { content: next.content, stopReason: next.stop, usage } satisfies AgentStreamResult;
  };
  return { stream, requests };
}

const thinking: AiAssistantBlock = { type: 'thinking', thinking: 'plan', signature: 'sig-123' };
const call = (id: string, name: string, input: Record<string, string>): AiAssistantBlock =>
  ({ type: 'tool_use', id, name, input }) as AiAssistantBlock;
const text = (t: string): AiAssistantBlock => ({ type: 'text', text: t });

const noExecutor = async () => {
  throw new Error('not expected');
};
function executors(overrides: Partial<ToolExecutors> = {}): ToolExecutors {
  return {
    search_sounds: noExecutor,
    list_saved: noExecutor,
    read_saved: noExecutor,
    search_docs: noExecutor,
    read_doc: noExecutor,
    search_songs: noExecutor,
    read_song: noExecutor,
    ...overrides,
  };
}

const request = () =>
  buildAgentRequest({ turns: [], message: 'use my bassline', currentCode: 's("bd*4")\n' }).request;

describe('runAgentTurn', () => {
  it('round-trips a tool call: assistant content (thinking included) goes back unchanged', async () => {
    const first = [
      thinking,
      text('Let me look.'),
      call('toolu_1', 'list_saved', { section: 'library' }),
    ];
    const { stream, requests } = scripted([
      { text: 'Let me look.', content: first, stop: 'tool_use' },
      {
        text: 'Found it.\n<file>\ns("bd*4")\n</file>',
        content: [text('Found it.')],
        stop: 'end_turn',
      },
    ]);
    const list = vi.fn(async () => 'night-drive');
    const result = await runAgentTurn({
      request: request(),
      stream,
      executors: executors({ list_saved: list }),
    });

    expect(requests).toHaveLength(2);
    const second = requests[1]!.messages;
    expect(second.at(-2)).toEqual({ role: 'assistant', content: first });
    expect(second.at(-1)).toEqual({
      role: 'user',
      content: [
        {
          type: 'tool_result',
          tool_use_id: 'toolu_1',
          content: '<tool_data source="list_saved">\nnight-drive\n</tool_data>',
        },
      ],
    });
    // Every request is a valid v3 envelope for the local API.
    for (const r of requests) expect(AiMessagesRequest.safeParse(r).success).toBe(true);
    expect(list).toHaveBeenCalledWith({ section: 'library' }, { signal: undefined });
    expect(result).toMatchObject({ stopReason: 'end_turn', lookups: 1, requests: 2 });
    expect(result.toolsCalled).toEqual(['list_saved']);
    expect(result.usage).toEqual({ inputTokens: 20, outputTokens: 10 });
  });

  it("joins every iteration's text, so parseChatReply reads the whole reply", async () => {
    const { stream } = scripted([
      {
        text: 'Checking the docs.',
        content: [call('t1', 'search_docs', { query: 'jux' })],
        stop: 'tool_use',
      },
      {
        text: 'jux pans a copy.\n<file>\ns("bd").jux(rev)\n</file>',
        content: [],
        stop: 'end_turn',
      },
    ]);
    const events: AgentEvent[] = [];
    const result = await runAgentTurn({
      request: request(),
      stream,
      executors: executors({ search_docs: async () => 'fn:jux' }),
      onEvent: (e) => events.push(e),
    });
    expect(result.text).toBe(
      'Checking the docs.\n\njux pans a copy.\n<file>\ns("bd").jux(rev)\n</file>',
    );
    const streamed = events.flatMap((e) => (e.type === 'text' ? [e.text] : [])).join('');
    expect(streamed).toBe(result.text);
    expect(parseChatReply(result.text)).toEqual({
      message: 'Checking the docs.\n\njux pans a copy.',
      file: { code: 's("bd").jux(rev)\n', complete: true },
    });
    expect(events.filter((e) => e.type !== 'text')).toEqual([
      { type: 'lookup-start', id: 't1', tool: 'search_docs', input: { query: 'jux' } },
      { type: 'lookup-done', id: 't1', tool: 'search_docs' },
    ]);
  });

  it('at the lookup limit, answers the extra calls without running them and asks for a final answer', async () => {
    const calls = Array.from({ length: MAX_LOOKUPS_PER_TURN + 2 }, (_, i) =>
      call(`t${i}`, 'search_sounds', { query: `q${i}` }),
    );
    const { stream, requests } = scripted([
      { content: calls.slice(0, 5), stop: 'tool_use' },
      { content: calls.slice(5), stop: 'tool_use' },
      { text: 'Done.', content: [text('Done.')], stop: 'end_turn' },
    ]);
    const search = vi.fn(async () => 'sawtooth (synths)');
    const result = await runAgentTurn({
      request: request(),
      stream,
      executors: executors({ search_sounds: search }),
    });
    expect(search).toHaveBeenCalledTimes(MAX_LOOKUPS_PER_TURN);
    expect(result.lookups).toBe(MAX_LOOKUPS_PER_TURN);
    expect(requests.map((r) => r.toolChoice)).toEqual([undefined, undefined, 'none']);
    const lastResults = requests[2]!.messages.at(-1)!.content;
    expect(lastResults.slice(-2)).toEqual([
      { type: 'tool_result', tool_use_id: 't8', content: 'limit_reached', is_error: true },
      { type: 'tool_result', tool_use_id: 't9', content: 'limit_reached', is_error: true },
    ]);
    expect(result.text).toBe('Done.');
  });

  it('stops after the no-tools request even if the model still stops for tool use', async () => {
    const { stream, requests } = scripted([
      { content: [call('t1', 'search_docs', { query: 'a' })], stop: 'tool_use' },
      { content: [call('t2', 'search_docs', { query: 'b' })], stop: 'tool_use' },
    ]);
    const result = await runAgentTurn({
      request: request(),
      stream,
      executors: executors({ search_docs: async () => 'x' }),
      maxLookups: 1,
    });
    expect(requests).toHaveLength(2);
    expect(result.lookups).toBe(1);
  });

  it('turns an executor failure into an is_error result with a category only, and continues', async () => {
    const { stream, requests } = scripted([
      {
        content: [
          call('t1', 'read_song', { path: 'blackbird.js' }),
          call('t2', 'read_saved', { section: 'library', name: 'x' }),
          call('t3', 'read_doc', { id: 'fn:jux' }),
        ],
        stop: 'tool_use',
      },
      { text: 'Answered from the docs.', content: [], stop: 'end_turn' },
    ]);
    const events: AgentEvent[] = [];
    const result = await runAgentTurn({
      request: request(),
      stream,
      executors: executors({
        read_song: async () => {
          throw new TypeError('fetch failed for https://raw.githubusercontent.com/secret-path');
        },
        read_saved: async () => {
          throw new ToolError('not_found');
        },
        read_doc: async () => 'jux docs',
      }),
      onEvent: (e) => events.push(e),
    });
    const results = requests[1]!.messages.at(-1)!.content;
    expect(results[0]).toEqual({
      type: 'tool_result',
      tool_use_id: 't1',
      content: 'unavailable',
      is_error: true,
    });
    expect(results[1]).toEqual({
      type: 'tool_result',
      tool_use_id: 't2',
      content: 'not_found',
      is_error: true,
    });
    expect(results[2]).toMatchObject({ tool_use_id: 't3' });
    expect(JSON.stringify(requests)).not.toContain('secret-path');
    expect(events).toContainEqual({
      type: 'lookup-failed',
      id: 't1',
      tool: 'read_song',
      kind: 'unavailable',
    });
    expect(result.stopReason).toBe('end_turn');
  });

  it('rejects invalid tool input without calling the executor', async () => {
    const { stream, requests } = scripted([
      { content: [call('t1', 'list_saved', { section: 'secrets' })], stop: 'tool_use' },
      { content: [], stop: 'end_turn' },
    ]);
    const list = vi.fn(async () => 'x');
    await runAgentTurn({ request: request(), stream, executors: executors({ list_saved: list }) });
    expect(list).not.toHaveBeenCalled();
    expect(requests[1]!.messages.at(-1)!.content[0]).toMatchObject({
      content: 'invalid_input',
      is_error: true,
    });
  });

  it('stops when aborted during an executor, without another request', async () => {
    const controller = new AbortController();
    const { stream, requests } = scripted([
      { content: [call('t1', 'read_saved', { section: 'library', name: 'a' })], stop: 'tool_use' },
      { content: [], stop: 'end_turn' },
    ]);
    const turn = runAgentTurn({
      request: request(),
      stream,
      signal: controller.signal,
      executors: executors({
        read_saved: (_input, { signal }) =>
          new Promise((_resolve, reject) => {
            signal?.addEventListener('abort', () =>
              reject(new DOMException('aborted', 'AbortError')),
            );
            controller.abort();
          }),
      }),
    });
    await expect(turn).rejects.toBeInstanceOf(AgentAborted);
    expect(requests).toHaveLength(1);
  });

  it('reports an aborted stream as AgentAborted and passes other stream errors through', async () => {
    const controller = new AbortController();
    const aborting: AgentStream = async () => {
      controller.abort();
      throw new Error('socket closed');
    };
    await expect(
      runAgentTurn({
        request: request(),
        stream: aborting,
        executors: executors(),
        signal: controller.signal,
      }),
    ).rejects.toBeInstanceOf(AgentAborted);
    const failing: AgentStream = async () => {
      throw new Error('ai_rate_limited');
    };
    await expect(
      runAgentTurn({ request: request(), stream: failing, executors: executors() }),
    ).rejects.toThrow('ai_rate_limited');
  });

  it('truncates a long result at a line boundary inside the wrapper', async () => {
    const long = Array.from({ length: 2000 }, (_, i) => `line ${i} of a long track`).join('\n');
    const { stream, requests } = scripted([
      { content: [call('t1', 'read_doc', { id: 'x' })], stop: 'tool_use' },
      { content: [], stop: 'end_turn' },
    ]);
    await runAgentTurn({
      request: request(),
      stream,
      executors: executors({ read_doc: async () => long }),
    });
    const content = (requests[1]!.messages.at(-1)!.content[0] as { content: string }).content;
    expect(content).toMatch(/\n\[truncated: \d+ more characters\]\n<\/tool_data>$/);
    const body = content.slice('<tool_data source="read_doc">\n'.length).split('\n[truncated')[0]!;
    expect(body.length).toBeLessThanOrEqual(16_000);
    expect(long.startsWith(`${body}\n`)).toBe(true);
    expect(AiMessagesRequest.safeParse(requests[1]).success).toBe(true);
  });

  describe('check (#171)', () => {
    const final = (t: string, stop: AiStopReason = 'end_turn') => ({
      text: t,
      content: [text(t)],
      stop,
    });
    const run = async (
      responses: Parameters<typeof scripted>[0],
      check: (t: string) => string | null,
    ) => {
      const { stream, requests } = scripted(responses);
      const events: AgentEvent[] = [];
      const result = await runAgentTurn({
        request: request(),
        stream,
        executors: executors(),
        check,
        onEvent: (e) => events.push(e),
      });
      return { requests, events, result };
    };

    it('sends a rejected reply back once; the new reply replaces it', async () => {
      const { requests, events, result } = await run([final('bad'), final('good')], (t) =>
        t === 'bad' ? 'try again' : null,
      );
      expect(requests).toHaveLength(2);
      expect(requests[1]!.messages.slice(-2)).toEqual([
        { role: 'assistant', content: [text('bad')] },
        { role: 'user', content: [text('try again')] },
      ]);
      expect(AiMessagesRequest.safeParse(requests[1]).success).toBe(true);
      expect(events.map((e) => e.type)).toEqual(['text', 'restart', 'text']);
      expect(result).toMatchObject({ text: 'good', requests: 2, usage: { outputTokens: 10 } });
    });

    it('gives up after one correction', async () => {
      const { requests, result } = await run([final('bad'), final('worse')], () => 'try again');
      expect(requests).toHaveLength(2);
      expect(result.text).toBe('worse');
    });

    it('does not correct a refusal or a cut-off reply', async () => {
      for (const stop of ['refusal', 'max_tokens'] as const) {
        const { requests } = await run([final('bad', stop)], () => 'try again');
        expect(requests).toHaveLength(1);
      }
    });
  });

  it('never re-sends earlier turns’ lookups: history is text only (A9)', () => {
    const { request: r } = buildAgentRequest({
      turns: [
        { role: 'user', text: 'use my bassline' },
        { role: 'assistant', text: 'Added it.', changedFile: true },
      ],
      message: 'louder',
      currentCode: '',
    });
    expect(r.promptVersion).toBe('v10');
    expect(r.messages.flatMap((m: AiMessage) => m.content.map((b) => b.type))).toEqual([
      'text',
      'text',
      'text',
      'text',
    ]);
  });
});
