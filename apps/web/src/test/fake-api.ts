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
export function fakeApi({ post, polls = [] }: { post: Reply; polls?: Reply[] }) {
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
