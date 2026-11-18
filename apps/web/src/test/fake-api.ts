import type { ConversionResult, JobStatusResponse } from '@streusel/shared';
import { vi } from 'vitest';

export const JOB_ID = '7f1d6a2e-3b4c-4d5e-8f90-a1b2c3d4e5f6';

export const RESULT: ConversionResult = {
  durationSec: 2,
  tempoBpm: 120,
  notes: [
    { kind: 'drum', stem: 'drums', startSec: 0, hit: 'kick', velocity: 0.8 },
    { kind: 'drum', stem: 'drums', startSec: 0.5, hit: 'snare', velocity: 0.8 },
    { kind: 'pitched', stem: 'bass', startSec: 0, endSec: 0.5, midi: 36, velocity: 0.7 },
  ],
};

export const job = (over: Partial<JobStatusResponse>): JobStatusResponse => ({
  jobId: JOB_ID,
  status: 'queued',
  stage: null,
  error: null,
  result: null,
  ...over,
});

export interface Recorded {
  url: string;
  method: string;
  headers: Headers;
  body: unknown;
}

type Reply = Response | Error | (() => Response | Error);

/**
 * Stubs `fetch`. `post` answers POST /api/jobs; `polls` answers successive GET /api/jobs/:id calls
 * (the last one repeats). Every request is recorded.
 */
export function fakeApi({
  post = created(),
  polls = [],
  anthropic,
}: {
  post?: Reply;
  polls?: Reply[];
  /** Answers POST https://api.anthropic.com/v1/messages (see `anthropicStream`). */
  anthropic?: Reply;
}) {
  const requests: Recorded[] = [];
  let poll = 0;
  const resolve = (r: Reply) => {
    const v = typeof r === 'function' ? r() : r;
    if (v instanceof Error) throw v;
    return v.clone();
  };
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    const method = init.method ?? 'GET';
    requests.push({ url, method, headers: new Headers(init.headers), body: init.body });
    if (url.startsWith('https://api.anthropic.com/')) {
      if (!anthropic) throw new Error('unexpected provider request');
      return resolve(anthropic);
    }
    if (method === 'POST' && url === '/api/jobs') return resolve(post);
    if (method === 'GET' && url === `/api/jobs/${JOB_ID}`) {
      const r = polls[Math.min(poll, polls.length - 1)];
      poll++;
      if (!r) throw new Error('no poll reply');
      return resolve(r);
    }
    throw new Error(`unexpected request ${method} ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return { requests };
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export const created = () => json({ jobId: JOB_ID }, 201);

export const FAST = { pollMs: 1, backoffMs: [1], maxNetworkFailures: 3 };

/** A streamed Messages API response (server-sent events) whose text arrives in `chunks`. */
export function anthropicStream(chunks: string[], stopReason = 'end_turn') {
  const events: [string, unknown][] = [
    [
      'message_start',
      {
        type: 'message_start',
        message: {
          id: 'msg_test',
          type: 'message',
          role: 'assistant',
          model: 'claude-opus-5-5',
          content: [],
          stop_reason: null,
          stop_sequence: null,
          usage: { input_tokens: 10, output_tokens: 1 },
        },
      },
    ],
    [
      'content_block_start',
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    ],
    ...chunks.map(
      (text) =>
        [
          'content_block_delta',
          { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } },
        ] as [string, unknown],
    ),
    ['content_block_stop', { type: 'content_block_stop', index: 0 }],
    [
      'message_delta',
      {
        type: 'message_delta',
        delta: { stop_reason: stopReason, stop_sequence: null },
        usage: { output_tokens: 20 },
      },
    ],
    ['message_stop', { type: 'message_stop' }],
  ];
  const body = events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');
  return () =>
    new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}
