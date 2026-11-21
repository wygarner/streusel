// Create AI through the local Streusel API (#57). The browser never holds a provider key and never
// calls Anthropic: it sends a bounded envelope to `POST /ai/messages` and reads back NDJSON events.
// Requests and events carry user content, so nothing here logs them or puts them in an error.
import {
  AiStatusResponse,
  AiStreamEvent,
  type AiAssistantBlock,
  type AiMessagesRequest,
  type AiStopReason,
  type AiUsage,
} from '@streusel/shared';
import { API_BASE, ApiError, apiHeaders, failure, request } from './client';

/** Whether the local server has an Anthropic key. Never the key itself. */
export function getAiStatus(): Promise<AiStatusResponse> {
  return request('/ai/status', { method: 'GET' }, AiStatusResponse);
}

/** The final `message` event of one provider turn. */
export interface AiTurn {
  content: AiAssistantBlock[];
  stopReason: AiStopReason;
  usage: AiUsage;
}

/** The request was cancelled by its AbortSignal. Not a failure: the caller stopped it. */
export class AiAborted extends Error {
  override name = 'AiAborted';
}

/**
 * One provider turn. `onText` receives each text delta as it arrives. Resolves with the final message;
 * rejects with `AiAborted`, `OperatorTokenRequired` (the temporary operator gate, until #57 PR 3), or
 * `ApiError` with an `ai_*` code, `network` (the local server is unreachable) or `bad_response`.
 */
export async function streamAiMessages(
  body: AiMessagesRequest,
  { onText, signal }: { onText: (delta: string) => void; signal?: AbortSignal },
): Promise<AiTurn> {
  const aborted = () => signal?.aborted === true;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/ai/messages`, {
      method: 'POST',
      headers: apiHeaders({ 'content-type': 'application/json' }),
      body: JSON.stringify(body),
      signal,
    });
  } catch {
    throw aborted() ? new AiAborted() : new ApiError('network');
  }
  if (!res.ok) throw await failure(res);
  if (!res.body || !/^application\/x-ndjson\b/.test(res.headers.get('content-type') ?? '')) {
    throw new ApiError('bad_response', res.status);
  }

  const reader = res.body.getReader();
  // `stream: true` keeps a code point split across chunks until its last byte arrives.
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let buffered = '';
  const turn: { final: AiTurn | null } = { final: null };

  const handle = (line: string) => {
    if (!line.trim()) return;
    let event: AiStreamEvent;
    try {
      const parsed = AiStreamEvent.safeParse(JSON.parse(line));
      if (!parsed.success) throw new Error('schema');
      event = parsed.data;
    } catch {
      throw new ApiError('bad_response', res.status);
    }
    // Nothing may follow the final message or an error.
    if (turn.final) throw new ApiError('bad_response', res.status);
    if (event.type === 'text_delta') onText(event.text);
    else if (event.type === 'error') throw new ApiError(event.error, res.status);
    else turn.final = { content: event.content, stopReason: event.stopReason, usage: event.usage };
  };

  try {
    for (;;) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await reader.read();
      } catch {
        throw aborted() ? new AiAborted() : new ApiError('network');
      }
      if (chunk.done) break;
      try {
        buffered += decoder.decode(chunk.value, { stream: true });
      } catch {
        throw new ApiError('bad_response', res.status);
      }
      let newline: number;
      while ((newline = buffered.indexOf('\n')) !== -1) {
        const line = buffered.slice(0, newline);
        buffered = buffered.slice(newline + 1);
        handle(line);
      }
    }
    try {
      buffered += decoder.decode();
    } catch {
      throw new ApiError('bad_response', res.status);
    }
    // A last line without its newline still counts; a truncated one fails to parse.
    handle(buffered);
  } catch (e) {
    void reader.cancel().catch(() => {});
    throw e;
  }
  if (aborted()) throw new AiAborted();
  // The stream ended without its final message: it was cut off.
  if (!turn.final) throw new ApiError('bad_response', res.status);
  return turn.final;
}
