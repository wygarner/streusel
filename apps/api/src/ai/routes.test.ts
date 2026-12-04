import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AiStatusResponse,
  AiStreamEvent,
  ApiErrorResponse,
  HealthResponse,
  type AiMessagesRequest,
} from '@streusel/shared';
import { FsUploadStorage } from '../jobs/storage.js';
import { buildServer } from '../server.js';
import { captureLogs, MemoryJobsRepo, tempStorageDir, testConfig } from '../test-helpers.js';
import { FsTrackStorage } from '../tracks/storage.js';
import {
  AiProviderError,
  createAnthropicProvider,
  type AiProvider,
  type AiProviderEvent,
  type AiProviderFailure,
} from './provider.js';

// Distinctive sentinels: none may appear in logs, headers, status/health/error bodies.
const KEY = 'sk-ant-SENTINEL-KEY-0123456789';
const PROMPT = 'SENTINEL-PROMPT-make-it-groovy';
const CODE = 's("SENTINEL_CODE_bd*4")';
const TRACK = 'SENTINEL-TRACK-NAME';
const COMPLETION = 'SENTINEL-COMPLETION-here-you-go';
const THINKING = 'SENTINEL-THINKING';
const PROVIDER_BODY = 'SENTINEL-PROVIDER-ERROR-BODY';

const body = (text = PROMPT): AiMessagesRequest => ({
  promptVersion: 'v2',
  messages: [
    {
      role: 'user',
      content: [
        {
          type: 'text',
          text: `Here is the current file:\n<pattern>\n// ${TRACK}\n${CODE}\n</pattern>`,
        },
        { type: 'text', text },
      ],
    },
  ],
});

const final = (
  stopReason: 'end_turn' | 'max_tokens' | 'refusal' = 'end_turn',
): Extract<AiProviderEvent, { type: 'message' }> => ({
  type: 'message',
  content: [
    { type: 'thinking', thinking: THINKING, signature: 'sig' },
    { type: 'text', text: COMPLETION },
  ],
  stopReason,
  usage: { inputTokens: 12, outputTokens: 34 },
});

/** A scripted provider. Records the requests and signals it was given. */
function fakeProvider(script: (signal: AbortSignal) => AsyncIterable<AiProviderEvent>) {
  const calls: { request: AiMessagesRequest; signal: AbortSignal }[] = [];
  const provider: AiProvider = {
    stream(request, signal) {
      calls.push({ request, signal });
      return script(signal);
    },
  };
  return { provider, calls };
}

async function* success(stopReason?: 'end_turn' | 'max_tokens' | 'refusal') {
  yield { type: 'text_delta', text: COMPLETION.slice(0, 10) } as const;
  yield { type: 'text_delta', text: COMPLETION.slice(10) } as const;
  yield final(stopReason);
}

function failBefore(code: AiProviderFailure): AsyncIterable<AiProviderEvent> {
  return {
    [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(new AiProviderError(code)) }),
  };
}

async function* failAfter(code: AiProviderFailure): AsyncGenerator<AiProviderEvent> {
  yield { type: 'text_delta', text: COMPLETION };
  throw new AiProviderError(code);
}

const closers: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  while (closers.length) await closers.pop()!();
});

async function setup(ai?: AiProvider, env: Record<string, string> = {}) {
  const dir = await tempStorageDir();
  const logs = captureLogs();
  const tracks = new FsTrackStorage(dir);
  await tracks.ensureReady();
  const app = await buildServer({
    config: testConfig({ ...(ai ? { ANTHROPIC_API_KEY: KEY } : {}), ...env }, dir),
    repo: new MemoryJobsRepo(),
    storage: new FsUploadStorage(dir),
    tracks,
    ai,
    logStream: logs.stream,
  });
  closers.push(() => app.close());
  return { app, logs };
}

const parseStream = (payload: string) =>
  payload
    .split('\n')
    .filter(Boolean)
    .map((l) => AiStreamEvent.parse(JSON.parse(l)));

function expectNoSentinels(text: string) {
  for (const s of [KEY, PROMPT, CODE, TRACK, COMPLETION, THINKING, PROVIDER_BODY])
    expect(text).not.toContain(s);
}

const logRecords = (lines: string[]) => lines.map((l) => JSON.parse(l) as Record<string, unknown>);

describe('GET /ai/status', () => {
  it('reports not configured, and /health stays ok', async () => {
    const { app } = await setup();
    const status = await app.inject({ method: 'GET', url: '/ai/status' });
    expect(status.statusCode).toBe(200);
    expect(AiStatusResponse.parse(status.json())).toEqual({ configured: false });
    const health = await app.inject({ method: 'GET', url: '/health' });
    expect(HealthResponse.parse(health.json()).status).toBe('ok');
  });

  it('reports configured with a boolean only', async () => {
    const { app, logs } = await setup(fakeProvider(() => success()).provider);
    const status = await app.inject({ method: 'GET', url: '/ai/status' });
    expect(status.json()).toEqual({ configured: true });
    const health = await app.inject({ method: 'GET', url: '/health' });
    for (const res of [status, health]) {
      expectNoSentinels(res.payload);
      expectNoSentinels(JSON.stringify(res.headers));
    }
    expectNoSentinels(logs.lines.join(''));
  });

  it('needs no token (#57): localhost is the boundary', async () => {
    const { app } = await setup(fakeProvider(() => success()).provider, {
      OPERATOR_TOKEN: 'a-long-operator-token-123',
    });
    const status = await app.inject({ method: 'GET', url: '/ai/status' });
    expect(status.statusCode).toBe(200);
    expect(status.json()).toEqual({ configured: true });
    const turn = await app.inject({ method: 'POST', url: '/ai/messages', payload: body() });
    expect(turn.statusCode).toBe(200);
  });
});

describe('POST /ai/messages', () => {
  it('returns 503 ai_not_configured without a key and calls no provider', async () => {
    const { app } = await setup();
    const res = await app.inject({ method: 'POST', url: '/ai/messages', payload: body() });
    expect(res.statusCode).toBe(503);
    expect(ApiErrorResponse.parse(res.json())).toEqual({ error: 'ai_not_configured' });
  });

  it('streams text deltas then one final message as NDJSON', async () => {
    const { provider, calls } = fakeProvider(() => success());
    const { app, logs } = await setup(provider);
    const res = await app.inject({ method: 'POST', url: '/ai/messages', payload: body() });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('application/x-ndjson; charset=utf-8');
    expect(res.headers['cache-control']).toBe('no-store');
    const events = parseStream(res.payload);
    expect(events.map((e) => e.type)).toEqual(['text_delta', 'text_delta', 'message']);
    expect(
      events
        .slice(0, 2)
        .map((e) => (e.type === 'text_delta' ? e.text : ''))
        .join(''),
    ).toBe(COMPLETION);
    expect(events[2]).toEqual(final());
    expect(calls[0]!.request).toEqual(body());

    // Content goes only into the intended stream: never logs or headers.
    expectNoSentinels(JSON.stringify(res.headers));
    expectNoSentinels(logs.lines.join(''));
    const outcome = logRecords(logs.lines).find((r) => r.feature === 'ai');
    expect(outcome).toMatchObject({
      feature: 'ai',
      outcome: 'success',
      inputTokens: 12,
      outputTokens: 34,
    });
    expect(Object.keys(outcome!).sort()).toEqual(
      [
        'env',
        'feature',
        'inputTokens',
        'level',
        'msg',
        'outcome',
        'outputTokens',
        'release',
        'reqId',
        'service',
        'time',
      ].sort(),
    );
  });

  it('accepts a v3 agent turn with thinking, a tool call and its result, unchanged (#54)', async () => {
    const { provider, calls } = fakeProvider(() => success());
    const { app, logs } = await setup(provider);
    const agentTurn: AiMessagesRequest = {
      promptVersion: 'v3',
      toolChoice: 'none',
      messages: [
        ...body().messages,
        {
          role: 'assistant',
          content: [
            { type: 'thinking', thinking: THINKING, signature: 'sig' },
            {
              type: 'tool_use',
              id: 'toolu_1',
              name: 'read_saved',
              input: { section: 'library', name: TRACK },
            },
          ],
        },
        {
          role: 'user',
          content: [
            {
              type: 'tool_result',
              tool_use_id: 'toolu_1',
              content: `<tool_data source="read_saved">\n${CODE}\n</tool_data>`,
            },
          ],
        },
      ],
    };
    const res = await app.inject({ method: 'POST', url: '/ai/messages', payload: agentTurn });
    expect(res.statusCode).toBe(200);
    expect(calls[0]!.request).toEqual(agentTurn);
    expectNoSentinels(logs.lines.join(''));
  });

  it.each(['v4', 'v5', 'v6', 'v7', 'v8', 'v9', 'v10'] as const)(
    'accepts a %s agent turn (the code standard, #68; labelled piano rolls, #84)',
    async (promptVersion) => {
      const { provider, calls } = fakeProvider(() => success());
      const { app } = await setup(provider);
      const payload: AiMessagesRequest = { ...body(), promptVersion };
      const res = await app.inject({ method: 'POST', url: '/ai/messages', payload });
      expect(res.statusCode).toBe(200);
      expect(calls[0]!.request).toEqual(payload);
    },
  );

  it.each(['refusal', 'max_tokens'] as const)('passes a %s stop reason through', async (reason) => {
    const { app, logs } = await setup(fakeProvider(() => success(reason)).provider);
    const res = await app.inject({ method: 'POST', url: '/ai/messages', payload: body() });
    const events = parseStream(res.payload);
    expect(events.at(-1)).toMatchObject({ type: 'message', stopReason: reason });
    expect(logRecords(logs.lines).find((r) => r.feature === 'ai')).toMatchObject({
      outcome: reason,
    });
  });

  it.each([
    ['ai_auth', 502, 'auth'],
    ['ai_rate_limited', 429, 'rate_limited'],
    ['ai_provider_unavailable', 502, 'provider_unavailable'],
    ['ai_failed', 502, 'failed'],
  ] as const)('maps %s before streaming to HTTP %i', async (code, status, outcome) => {
    const { app, logs } = await setup(fakeProvider(() => failBefore(code)).provider);
    const res = await app.inject({ method: 'POST', url: '/ai/messages', payload: body() });
    expect(res.statusCode).toBe(status);
    expect(res.json()).toEqual({ error: code });
    expect(logRecords(logs.lines).find((r) => r.feature === 'ai')).toMatchObject({ outcome });
    expectNoSentinels(res.payload + JSON.stringify(res.headers) + logs.lines.join(''));
  });

  it.each(['ai_auth', 'ai_rate_limited', 'ai_provider_unavailable', 'ai_failed'] as const)(
    'ends with one sanitized error event when %s happens after streaming started',
    async (code) => {
      const { app, logs } = await setup(fakeProvider(() => failAfter(code)).provider);
      const res = await app.inject({ method: 'POST', url: '/ai/messages', payload: body() });
      expect(res.statusCode).toBe(200);
      const events = parseStream(res.payload);
      expect(events.at(-1)).toEqual({ type: 'error', error: code });
      expect(events.filter((e) => e.type === 'error')).toHaveLength(1);
      expect(events.some((e) => e.type === 'message')).toBe(false);
      expectNoSentinels(logs.lines.join(''));
    },
  );

  it('fails safely when the provider ends without a final message', async () => {
    const { app } = await setup(
      fakeProvider(async function* () {
        yield { type: 'text_delta', text: 'partial' } as const;
      }).provider,
    );
    const res = await app.inject({ method: 'POST', url: '/ai/messages', payload: body() });
    expect(parseStream(res.payload).at(-1)).toEqual({ type: 'error', error: 'ai_failed' });
  });

  it.each([
    ['a client-chosen model', { ...body(), model: 'claude-other' }],
    ['a credential', { ...body(), apiKey: KEY }],
    ['a system prompt', { ...body(), system: PROMPT }],
    ['an unknown prompt version', { ...body(), promptVersion: 'v0' }],
    ['tools on v2', { ...body(), toolChoice: 'none' }],
    ['a non-object', [1, 2, 3]],
  ])('rejects %s with 400 bad_request and no provider call', async (_label, payload) => {
    const { provider, calls } = fakeProvider(() => success());
    const { app, logs } = await setup(provider);
    const res = await app.inject({ method: 'POST', url: '/ai/messages', payload });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'bad_request' });
    expect(calls).toHaveLength(0);
    expectNoSentinels(res.payload + logs.lines.join(''));
  });

  it('rejects malformed JSON with 400 bad_request', async () => {
    const { app } = await setup(fakeProvider(() => success()).provider);
    const res = await app.inject({
      method: 'POST',
      url: '/ai/messages',
      headers: { 'content-type': 'application/json' },
      payload: `{"promptVersion":"v2","messages":[${PROMPT}`,
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'bad_request' });
  });

  it('rejects a body over 512 KiB with 413 bad_request', async () => {
    const { provider, calls } = fakeProvider(() => success());
    const { app } = await setup(provider);
    const huge = body('x'.repeat(200_000));
    huge.messages[0]!.content.push({ type: 'text', text: 'y'.repeat(200_000) });
    huge.messages[0]!.content.push({ type: 'text', text: 'z'.repeat(200_000) });
    const res = await app.inject({ method: 'POST', url: '/ai/messages', payload: huge });
    expect(res.statusCode).toBe(413);
    expect(res.json()).toEqual({ error: 'bad_request' });
    expect(calls).toHaveLength(0);
  });

  it('redacts provider-key headers even if a client sends one', async () => {
    const { app, logs } = await setup(fakeProvider(() => success()).provider);
    await app.inject({
      method: 'POST',
      url: '/ai/messages',
      headers: { 'x-api-key': KEY, 'anthropic-api-key': KEY },
      payload: body(),
    });
    expectNoSentinels(logs.lines.join(''));
  });
});

describe('POST /ai/messages over a real socket', () => {
  async function listen(ai: AiProvider) {
    const { app, logs } = await setup(ai);
    await app.listen({ host: '127.0.0.1', port: 0 });
    const { port } = app.server.address() as AddressInfo;
    return { url: `http://127.0.0.1:${port}/ai/messages`, logs };
  }

  it('aborts the provider when the browser disconnects (Stop)', async () => {
    let aborted!: () => void;
    const providerAborted = new Promise<void>((resolve) => (aborted = resolve));
    const { provider } = fakeProvider(async function* (signal) {
      signal.addEventListener('abort', () => aborted());
      yield { type: 'text_delta', text: 'first' } as const;
      // Wait "forever" for the model, until aborted.
      await new Promise((_, reject) =>
        signal.addEventListener('abort', () => reject(new AiProviderError('aborted'))),
      );
    });
    const { url, logs } = await listen(provider);
    const controller = new AbortController();
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body()),
      signal: controller.signal,
    });
    const reader = res.body!.getReader();
    const chunk = await reader.read();
    expect(new TextDecoder().decode(chunk.value)).toContain('"text_delta"');
    controller.abort();
    await providerAborted;
    await expect.poll(() => logRecords(logs.lines).some((r) => r.outcome === 'aborted')).toBe(true);
  });

  it('completes a large stream under backpressure', async () => {
    const chunk = 'n'.repeat(64 * 1024);
    const { provider } = fakeProvider(async function* () {
      for (let i = 0; i < 64; i++) yield { type: 'text_delta', text: chunk } as const;
      yield final();
    });
    const { url } = await listen(provider);
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body()),
    });
    // Read slowly so the server's writes outpace the client.
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let text = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
      await new Promise((r) => setTimeout(r, 1));
    }
    const events = parseStream(text);
    expect(events.filter((e) => e.type === 'text_delta')).toHaveLength(64);
    expect(events.at(-1)?.type).toBe('message');
  });
});

describe('Anthropic provider boundary', () => {
  type Handler = (
    req: IncomingMessage,
    body: string,
  ) => { status: number; headers?: Record<string, string>; body: string };

  async function fakeAnthropic(handler: Handler) {
    const seen: { headers: IncomingMessage['headers']; body: string }[] = [];
    const server: Server = createServer((req, res) => {
      let data = '';
      req.on('data', (c: Buffer) => (data += c.toString()));
      req.on('end', () => {
        seen.push({ headers: req.headers, body: data });
        const out = handler(req, data);
        res.writeHead(out.status, { 'content-type': 'application/json', ...out.headers });
        res.end(out.body);
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    closers.push(() => new Promise((r) => server.close(r)));
    const { port } = server.address() as AddressInfo;
    return { baseURL: `http://127.0.0.1:${port}`, seen };
  }

  const sse = (events: object[]) =>
    events
      .map((e) => `event: ${(e as { type: string }).type}\ndata: ${JSON.stringify(e)}\n\n`)
      .join('');

  const happy = sse([
    {
      type: 'message_start',
      message: {
        id: 'msg_SENTINEL_ID',
        type: 'message',
        role: 'assistant',
        model: 'claude-opus-5-5',
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 7, output_tokens: 0 },
      },
    },
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Hello ' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'beat' } },
    { type: 'content_block_stop', index: 0 },
    {
      type: 'message_delta',
      delta: { stop_reason: 'end_turn', stop_sequence: null },
      usage: { output_tokens: 3 },
    },
    { type: 'message_stop' },
  ]);

  async function run(provider: AiProvider) {
    const events: AiProviderEvent[] = [];
    for await (const e of provider.stream(body(), new AbortController().signal)) events.push(e);
    return events;
  }

  it('sends the v3 request with tools, a cached system prompt and tool choice (#54)', async () => {
    const toolTurn = sse([
      {
        type: 'message_start',
        message: {
          id: 'msg_1',
          type: 'message',
          role: 'assistant',
          model: 'claude-opus-5-5',
          content: [],
          stop_reason: null,
          stop_sequence: null,
          usage: { input_tokens: 9, output_tokens: 0 },
        },
      },
      {
        type: 'content_block_start',
        index: 0,
        content_block: { type: 'tool_use', id: 'toolu_01', name: 'search_sounds', input: {} },
      },
      {
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'input_json_delta', partial_json: '{"query":"808"}' },
      },
      { type: 'content_block_stop', index: 0 },
      {
        type: 'message_delta',
        delta: { stop_reason: 'tool_use', stop_sequence: null },
        usage: { output_tokens: 5 },
      },
      { type: 'message_stop' },
    ]);
    const { baseURL, seen } = await fakeAnthropic(() => ({
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
      body: toolTurn,
    }));
    const provider = createAnthropicProvider(KEY, { baseURL });
    const events: AiProviderEvent[] = [];
    const signal = new AbortController().signal;
    for await (const e of provider.stream({ ...body(), promptVersion: 'v3' }, signal))
      events.push(e);
    expect(events).toEqual([
      {
        type: 'message',
        content: [
          { type: 'tool_use', id: 'toolu_01', name: 'search_sounds', input: { query: '808' } },
        ],
        stopReason: 'tool_use',
        usage: { inputTokens: 9, outputTokens: 5 },
      },
    ]);
    const sent = JSON.parse(seen[0]!.body) as {
      tools: { name: string }[];
      tool_choice: unknown;
      system: { cache_control?: unknown }[];
    };
    expect(sent.tools).toHaveLength(7);
    expect(sent.tool_choice).toEqual({ type: 'auto' });
    expect(sent.system[0]!.cache_control).toEqual({ type: 'ephemeral' });
    expect(JSON.stringify(sent)).not.toContain(KEY);
  });

  it('sends the fixed v2 request with the key only in the outbound header', async () => {
    const { baseURL, seen } = await fakeAnthropic(() => ({
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
      body: happy,
    }));
    const events = await run(createAnthropicProvider(KEY, { baseURL }));
    expect(events).toEqual([
      { type: 'text_delta', text: 'Hello ' },
      { type: 'text_delta', text: 'beat' },
      {
        type: 'message',
        content: [{ type: 'text', text: 'Hello beat' }],
        stopReason: 'end_turn',
        usage: { inputTokens: 7, outputTokens: 3 },
      },
    ]);
    expect(JSON.stringify(events)).not.toContain('msg_SENTINEL_ID');
    const auth = seen[0]!.headers['x-api-key'] ?? seen[0]!.headers.authorization;
    expect(auth).toContain(KEY);
    const sent = JSON.parse(seen[0]!.body) as Record<string, unknown>;
    expect(sent.model).toBe('claude-opus-5-5');
    expect(sent.stream).toBe(true);
    expect(JSON.stringify(sent)).not.toContain(KEY);
  });

  it.each([
    [401, 'ai_auth'],
    [403, 'ai_auth'],
    [429, 'ai_rate_limited'],
    [500, 'ai_provider_unavailable'],
    [529, 'ai_provider_unavailable'],
    [400, 'ai_failed'],
  ] as const)('maps provider HTTP %i to %s without its body', async (status, code) => {
    const { baseURL } = await fakeAnthropic(() => ({
      status,
      headers: { 'retry-after': '0', 'x-should-retry': 'false' },
      body: JSON.stringify({
        type: 'error',
        error: { type: 'x', message: `${PROVIDER_BODY} ${KEY}` },
      }),
    }));
    const error = await run(createAnthropicProvider(KEY, { baseURL })).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AiProviderError);
    expect((error as AiProviderError).code).toBe(code);
    expect(String(error) + JSON.stringify(error)).not.toContain(PROVIDER_BODY);
    expectNoSentinels((error as Error).message + ((error as Error).stack ?? ''));
  });

  it('maps an unreachable provider to ai_provider_unavailable', async () => {
    const error = await run(createAnthropicProvider(KEY, { baseURL: 'http://127.0.0.1:9' })).catch(
      (e: unknown) => e,
    );
    expect((error as AiProviderError).code).toBe('ai_provider_unavailable');
  });
});
