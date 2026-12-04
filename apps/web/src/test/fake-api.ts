import {
  type AiStopReason,
  type AiStreamEvent,
  patternPreview,
  TrackName,
  TrackSection,
  type ConversionResult,
  type JobStatusResponse,
  type TrackSummary,
} from '@streusel/shared';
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

/** A reply, or a function making one; it receives the request options (e.g. its abort signal). */
type Reply = Response | Error | ((init?: RequestInit) => Response | Error);

export interface StoredTrack {
  name: string;
  code: string;
  savedAt: string;
}

/**
 * An in-memory tracks backend with the API's rules (saved-tracks task brief, contract table):
 * newest first, case-insensitive no-clobber names, read-only imports, one import per job.
 */
export class FakeTracks {
  readonly sections: Record<TrackSection, StoredTrack[]> = {
    library: [],
    imports: [],
    patterns: [],
  };
  private readonly importedJobs = new Set<string>();
  private clock = Date.parse('2026-11-18T12:00:00Z');

  constructor(initial: Partial<Record<TrackSection, { name: string; code: string }[]>> = {}) {
    for (const section of TrackSection.options) {
      for (const t of initial[section] ?? []) this.add(section, t.name, t.code);
    }
  }

  private now() {
    this.clock += 60_000;
    return new Date(this.clock).toISOString();
  }

  private find(section: TrackSection, name: string) {
    const folded = name.toLocaleLowerCase('en-US');
    return this.sections[section].find((t) => t.name.toLocaleLowerCase('en-US') === folded);
  }

  add(section: TrackSection, name: string, code: string): StoredTrack {
    const track = { name, code, savedAt: this.now() };
    this.sections[section].push(track);
    return track;
  }

  names(section: TrackSection) {
    return this.list(section).map((t) => t.name);
  }

  list(section: TrackSection): TrackSummary[] {
    return [...this.sections[section]]
      .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
      .map(({ name, savedAt }) => ({ section, name, savedAt }));
  }

  /** Handles /api/tracks/*. Returns undefined for any other URL. */
  handle(method: string, url: string, body: unknown): Response | undefined {
    const match = /^\/api\/tracks\/([^/]+)(?:\/([^/]+))?$/.exec(url);
    if (!match) return undefined;
    const sectionParse = TrackSection.safeParse(match[1]);
    const rawName = match[2] === undefined ? undefined : decodeURIComponent(match[2]);
    const data = typeof body === 'string' ? (JSON.parse(body) as Record<string, unknown>) : {};
    const error = (code: string, status: number) => json({ error: code }, status);
    const summary = (section: TrackSection, t: StoredTrack) => ({
      section,
      name: t.name,
      savedAt: t.savedAt,
    });
    if (!sectionParse.success) return error('bad_request', 400);
    const section = sectionParse.data;

    if (rawName === undefined) {
      if (method === 'GET') {
        const tracks = this.list(section).map((t) =>
          section === 'patterns'
            ? { ...t, preview: patternPreview(this.find(section, t.name)!.code) }
            : t,
        );
        return json({ tracks });
      }
      if (method !== 'POST') return error('bad_request', 400);
      const name = TrackName.safeParse(data.name);
      if (!name.success) return error('invalid_name', 400);
      if (section === 'imports') {
        const jobId = String(data.jobId);
        if (this.importedJobs.has(jobId)) return error('already_imported', 409);
        let unique = name.data;
        for (let n = 2; this.find('imports', unique); n++) unique = `${name.data} (${n})`;
        this.importedJobs.add(jobId);
        return json(summary(section, this.add(section, unique, String(data.code))), 201);
      }
      if (section === 'library' || section === 'patterns') {
        if (this.find(section, name.data)) return error('name_taken', 409);
        return json(summary(section, this.add(section, name.data, String(data.code))), 201);
      }
      return error('bad_request', 400);
    }

    const track = this.find(section, rawName);
    if (method === 'PUT') {
      // Imports (E8) and patterns (C2) are never overwritten.
      if (section !== 'library') return error('read_only', 405);
      if (!track) return error('not_found', 404);
      track.code = String(data.code);
      track.savedAt = this.now();
      return json(summary(section, track));
    }
    if (!track) return error('not_found', 404);
    if (method === 'GET') return json({ ...summary(section, track), code: track.code });
    if (method === 'PATCH') {
      const name = TrackName.safeParse(data.name);
      if (!name.success) return error('invalid_name', 400);
      const other = this.find(section, name.data);
      if (other && other !== track) return error('name_taken', 409);
      track.name = name.data;
      return json(summary(section, track));
    }
    if (method === 'DELETE') {
      this.sections[section] = this.sections[section].filter((t) => t !== track);
      return new Response(null, { status: 204 });
    }
    return error('bad_request', 400);
  }
}

/**
 * Stubs `fetch`. `post` answers POST /api/jobs; `polls` answers successive GET /api/jobs/:id calls
 * (the last one repeats). `/api/tracks/*` goes to an in-memory `FakeTracks`, unless `trackReplies`
 * has an entry for `"METHOD /api/tracks/..."` (a Reply, used once per matching call). `aiStatus`
 * answers GET /api/ai/status (configured by default) and `ai` answers POST /api/ai/messages. Any
 * request to another origin throws. Every request is recorded.
 */
export function fakeApi({
  post = created(),
  polls = [],
  ai,
  aiStatus = json({ configured: true }),
  conversionStatus = json({ state: 'ready' }),
  tracks = new FakeTracks(),
  trackReplies = {},
}: {
  post?: Reply;
  polls?: Reply[];
  /** Answers POST /api/ai/messages (see `aiStream`). */
  ai?: Reply;
  aiStatus?: Reply;
  conversionStatus?: Reply;
  tracks?: FakeTracks;
  /** A function returning undefined falls through to the in-memory backend. */
  trackReplies?: Record<string, Reply | Reply[] | (() => Response | Error | undefined)>;
}) {
  const requests: Recorded[] = [];
  let poll = 0;
  let currentInit: RequestInit | undefined;
  const resolve = (r: Reply) => {
    const v = typeof r === 'function' ? r(currentInit) : r;
    if (v instanceof Error) throw v;
    return v.clone();
  };
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    const method = init.method ?? 'GET';
    currentInit = init;
    requests.push({ url, method, headers: new Headers(init.headers), body: init.body });
    if (method === 'GET' && url === '/api/ai/status') return resolve(aiStatus);
    if (method === 'GET' && url === '/api/jobs/status') return resolve(conversionStatus);
    if (method === 'POST' && url === '/api/ai/messages') {
      if (!ai) throw new Error('unexpected AI request');
      return resolve(ai);
    }
    if (method === 'POST' && url === '/api/jobs') return resolve(post);
    if (url.startsWith('/api/tracks/')) {
      const override = trackReplies[`${method} ${url}`];
      if (override !== undefined) {
        // A list is used in order; its last reply repeats.
        const next = Array.isArray(override)
          ? override.length > 1
            ? override.shift()!
            : override[0]!
          : override;
        const value = typeof next === 'function' ? next() : next;
        if (value !== undefined) return resolve(value);
      }
      const reply = tracks.handle(method, url, init.body);
      if (reply) return reply;
    }
    if (method === 'GET' && url === `/api/jobs/${JOB_ID}`) {
      const r = polls[Math.min(poll, polls.length - 1)];
      poll++;
      if (!r) throw new Error('no poll reply');
      return resolve(r);
    }
    throw new Error(`unexpected request ${method} ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return { requests, tracks };
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export const created = () => json({ jobId: JOB_ID }, 201);

export const FAST = { pollMs: 1, backoffMs: [1], maxNetworkFailures: 3 };

const NDJSON = { 'content-type': 'application/x-ndjson; charset=utf-8' };

/** NDJSON lines for `events`, each ending in a newline. */
export const ndjson = (events: AiStreamEvent[]) =>
  events.map((e) => `${JSON.stringify(e)}\n`).join('');

/** The final `message` event for a text reply. */
export const finalMessage = (
  text: string,
  stopReason: AiStopReason = 'end_turn',
): AiStreamEvent => ({
  type: 'message',
  content: text ? [{ type: 'text', text }] : [],
  stopReason,
  usage: { inputTokens: 10, outputTokens: 20 },
});

/**
 * A `POST /api/ai/messages` success stream (#57): one `text_delta` per chunk, then the final message.
 * `split` cuts the encoded body into pieces of that many bytes, to test lines and code points that
 * arrive across chunks.
 */
export function aiStream(
  chunks: string[],
  stopReason: AiStopReason = 'end_turn',
  { split }: { split?: number } = {},
) {
  const body = ndjson([
    ...chunks.map((text): AiStreamEvent => ({ type: 'text_delta', text })),
    finalMessage(chunks.join(''), stopReason),
  ]);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  return (_init?: RequestInit) => rawStream(body, { split });
}

/** A response whose body is exactly `body`, optionally delivered in `split`-byte pieces. */
export function rawStream(
  body: string,
  { split, headers = NDJSON }: { split?: number; headers?: HeadersInit } = {},
) {
  const bytes = new TextEncoder().encode(body);
  const size = split ?? Math.max(bytes.length, 1);
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      for (let i = 0; i < bytes.length; i += size) c.enqueue(bytes.slice(i, i + size));
      c.close();
    },
  });
  return new Response(stream, { status: 200, headers });
}

/** A stream that sends text deltas and then waits until it is aborted, like a real fetch. */
export function hangingAiStream(partial: string) {
  return (init?: RequestInit) => {
    const enc = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(enc.encode(ndjson([{ type: 'text_delta', text: partial }])));
        init?.signal?.addEventListener('abort', () =>
          c.error(new DOMException('The operation was aborted.', 'AbortError')),
        );
      },
    });
    return new Response(body, { status: 200, headers: NDJSON });
  };
}
