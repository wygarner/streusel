// Create AI through the local API (#57, task brief E2–E5, E8). Validation, NDJSON streaming with
// backpressure, disconnect cancellation and error mapping live here; the provider call is injected.
//
// Privacy: request bodies, messages, code, thinking, tool data and completions are transient. They are
// never logged, stored or attached to an error. Logs carry `feature`, `outcome` and token counts only.
import { once } from 'node:events';
import { PassThrough } from 'node:stream';
import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import {
  AI_BODY_LIMIT_BYTES,
  AiMessagesRequest,
  type AiFailureCode,
  type AiStatusResponse,
  type AiStreamEvent,
  type AiUsage,
  type ApiErrorResponse,
} from '@streusel/shared';
import { AiProviderError, type AiProvider, type AiProviderEvent } from './provider.js';

export interface AiRoutesDeps {
  /** Absent when `ANTHROPIC_API_KEY` is unset: AI is not configured. */
  ai?: AiProvider;
}

type Outcome =
  | 'success'
  | 'refusal'
  | 'max_tokens'
  | 'auth'
  | 'rate_limited'
  | 'provider_unavailable'
  | 'failed'
  | 'aborted';

const OUTCOME: Record<Exclude<AiFailureCode, 'ai_not_configured'>, Outcome> = {
  ai_auth: 'auth',
  ai_rate_limited: 'rate_limited',
  ai_provider_unavailable: 'provider_unavailable',
  ai_failed: 'failed',
};

/** HTTP status for a provider failure before the stream starts (E5). 401 stays the operator gate's. */
const STATUS: Record<Exclude<AiFailureCode, 'ai_not_configured'>, number> = {
  ai_auth: 502,
  ai_rate_limited: 429,
  ai_provider_unavailable: 502,
  ai_failed: 502,
};

const err = (error: ApiErrorResponse['error']): ApiErrorResponse => ({ error });
const line = (event: AiStreamEvent) => `${JSON.stringify(event)}\n`;

function logOutcome(log: FastifyBaseLogger, outcome: Outcome, usage?: AiUsage) {
  const fields = { feature: 'ai', outcome, ...(usage ?? {}) };
  if (outcome === 'aborted') log.info(fields, 'AI turn stopped');
  else if (outcome === 'success' || outcome === 'refusal' || outcome === 'max_tokens')
    log.info(fields, 'AI turn finished');
  else log.warn(fields, 'AI turn failed');
}

function finalOutcome(event: Extract<AiProviderEvent, { type: 'message' }>): Outcome {
  if (event.stopReason === 'refusal') return 'refusal';
  if (event.stopReason === 'max_tokens') return 'max_tokens';
  return 'success';
}

export async function aiRoutes(app: FastifyInstance, { ai }: AiRoutesDeps) {
  app.setErrorHandler((error, request, reply) => {
    const code = (error as { code?: string }).code;
    if (code === 'FST_ERR_CTP_BODY_TOO_LARGE') return reply.code(413).send(err('bad_request'));
    const status = (error as { statusCode?: number }).statusCode;
    if (status && status >= 400 && status < 500) return reply.code(400).send(err('bad_request'));
    // Never bind the error itself: it can carry request content.
    request.log.error(
      { feature: 'ai', outcome: 'failed', errCode: code ?? 'UNKNOWN' },
      'AI route error',
    );
    return reply.code(500).send(err('ai_failed'));
  });

  app.get('/ai/status', async (): Promise<AiStatusResponse> => ({ configured: ai !== undefined }));

  app.post('/ai/messages', { bodyLimit: AI_BODY_LIMIT_BYTES }, async (request, reply) => {
    if (!ai) return reply.code(503).send(err('ai_not_configured'));
    const parsed = AiMessagesRequest.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send(err('bad_request'));

    // Browser disconnect or Stop: abort the provider so spend stops promptly (E8).
    const controller = new AbortController();
    const onClose = () => {
      if (!reply.raw.writableFinished) controller.abort();
    };
    reply.raw.once('close', onClose);

    const events = ai.stream(parsed.data, controller.signal)[Symbol.asyncIterator]();

    // Wait for the first event, so a failure before any output is an ordinary JSON error (E5).
    let first: IteratorResult<AiProviderEvent>;
    try {
      first = await events.next();
    } catch (error) {
      const code = error instanceof AiProviderError ? error.code : 'ai_failed';
      if (code === 'aborted' || controller.signal.aborted) {
        logOutcome(request.log, 'aborted');
        return reply.code(499).send(err('ai_failed'));
      }
      logOutcome(request.log, OUTCOME[code]);
      return reply.code(STATUS[code]).send(err(code));
    }
    if (first.done) {
      logOutcome(request.log, 'failed');
      return reply.code(502).send(err('ai_failed'));
    }

    const body = new PassThrough();
    void pump(first.value, events, body, controller.signal, request.log);
    return reply
      .code(200)
      .type('application/x-ndjson; charset=utf-8')
      .header('cache-control', 'no-store')
      .header('x-content-type-options', 'nosniff')
      .send(body);
  });
}

/** Writes events as NDJSON with backpressure, ending with one `message` or one `error` event. */
async function pump(
  first: AiProviderEvent,
  events: AsyncIterator<AiProviderEvent>,
  body: PassThrough,
  signal: AbortSignal,
  log: FastifyBaseLogger,
) {
  const write = async (event: AiStreamEvent) => {
    if (!body.write(line(event))) await once(body, 'drain', { signal });
  };
  let next: IteratorResult<AiProviderEvent> = { done: false, value: first };
  try {
    while (!next.done) {
      if (signal.aborted) throw new AiProviderError('aborted');
      const event = next.value;
      await write(event);
      if (event.type === 'message') {
        logOutcome(log, finalOutcome(event), event.usage);
        await events.return?.();
        body.end();
        return;
      }
      next = await events.next();
    }
    // The provider ended without a final message.
    throw new AiProviderError('ai_failed');
  } catch (error) {
    const code =
      signal.aborted || (error as { name?: string }).name === 'AbortError'
        ? 'aborted'
        : error instanceof AiProviderError
          ? error.code
          : 'ai_failed';
    if (code === 'aborted') {
      logOutcome(log, 'aborted');
      await events.return?.().catch(() => undefined);
      body.destroy();
      return;
    }
    logOutcome(log, OUTCOME[code]);
    // Error after streaming started: exactly one sanitized error event, then end (E4).
    body.end(line({ type: 'error', error: code }));
  }
}
