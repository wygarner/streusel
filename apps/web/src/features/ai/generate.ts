import {
  AgentAborted,
  buildTeachingAgentRequest,
  runAgentTurn,
  teachingCorrection,
  type TeachingInput,
  type ToolExecutors,
  type ToolFailure,
  type ToolInput,
} from '@streusel/prompts';
import type { AiMessagesRequest, AiToolName } from '@streusel/shared';
import { AiAborted, streamAiMessages, type AiTurn } from '../../api/ai';
import { ApiError } from '../../api/client';

export type GenerationFailure =
  | 'not_configured'
  | 'auth'
  | 'rate_limit'
  | 'network'
  | 'offline'
  | 'refusal'
  | 'aborted'
  | 'invalid_reply'
  | 'api';

/** Plain copy for each failure: never the provider's own text. Never asks for a key in the browser. */
export const GENERATION_MESSAGES: Record<GenerationFailure, string> = {
  not_configured:
    'AI isn’t set up. Set ANTHROPIC_API_KEY in the Streusel server’s environment, then restart Streusel.',
  auth: 'Anthropic rejected the server’s key. Check ANTHROPIC_API_KEY in the server’s configuration.',
  rate_limit: 'Anthropic is rate-limiting the server’s key. Wait a moment and try again.',
  network: 'The Streusel server couldn’t reach Anthropic. Try again.',
  offline: 'Couldn’t reach the Streusel server. Check that it’s running.',
  refusal: 'The model declined this request. Try rewording it.',
  aborted: 'Stopped.',
  invalid_reply: 'The AI reply could not be shown safely. Try asking again.',
  api: 'The AI request failed. Try again.',
};

export class GenerationError extends Error {
  override name = 'GenerationError';
  constructor(readonly kind: GenerationFailure) {
    super(kind);
  }
}

/** Maps a transport error to its category. Never reads a message or body: codes only. */
export function classify(e: unknown): GenerationFailure {
  if (e instanceof GenerationError) return e.kind;
  if (e instanceof AiAborted) return 'aborted';
  if (!(e instanceof ApiError)) return 'api';
  switch (e.code) {
    case 'ai_not_configured':
      return 'not_configured';
    case 'ai_auth':
      return 'auth';
    case 'ai_rate_limited':
      return 'rate_limit';
    case 'ai_provider_unavailable':
      return 'network';
    case 'network':
      return 'offline';
    default:
      return 'api';
  }
}

/**
 * One provider turn through the local API (#57): the only way the app reaches the AI. The agent loop
 * below takes it as its injected `stream`.
 */
export function aiStream(
  body: AiMessagesRequest,
  { onText, signal }: { onText: (delta: string) => void; signal?: AbortSignal },
): Promise<AiTurn> {
  return streamAiMessages(body, { onText, signal });
}

export interface ChatResult {
  /** The whole reply text (message and any <edit> or <file> blocks). */
  text: string;
  /** True when the model hit its output limit: a file may be cut off. */
  truncated: boolean;
  /** True when older turns were left out to fit the context budget. */
  trimmed: boolean;
}

/** Progress the chat shows while a turn runs: text so far, and one activity line per lookup (A17). */
export type TurnEvent =
  | { type: 'text'; text: string }
  | { type: 'lookup-start'; id: string; tool: AiToolName; input: ToolInput }
  | { type: 'lookup-done'; id: string }
  | { type: 'lookup-failed'; id: string; tool: AiToolName; kind: ToolFailure };

/**
 * One Create agent turn (#54, prompt v6: the code standard, #68, labelled piano rolls, #84, targeted edits, #171): the shared tool loop, streamed
 * through the local Streusel API, which holds the key and calls Anthropic (#57). The executors are
 * read-only and nothing here touches the player. `text` events carry the whole reply so far; the caller
 * splits it with `parseChatReply`. Edits that don't match `currentFile()` are sent back for correction once.
 */
export async function streamAgentTurn(
  input: TeachingInput,
  {
    executors,
    onEvent,
    signal,
  }: {
    executors: ToolExecutors;
    onEvent: (event: TurnEvent) => void;
    signal?: AbortSignal;
  },
): Promise<ChatResult> {
  const { request, trimmed } = buildTeachingAgentRequest(input);
  let text = '';
  try {
    const turn = await runAgentTurn({
      request,
      stream: aiStream,
      executors,
      signal,
      check: teachingCorrection,
      onEvent: (event) => {
        if (event.type === 'text') {
          text += event.text;
          onEvent({ type: 'text', text });
        } else if (event.type === 'restart') {
          text = '';
          onEvent({ type: 'text', text });
        } else if (event.type === 'lookup-done') onEvent({ type: 'lookup-done', id: event.id });
        else onEvent(event);
      },
    });
    if (turn.stopReason === 'refusal') throw new GenerationError('refusal');
    return { text: turn.text || text, truncated: turn.stopReason === 'max_tokens', trimmed };
  } catch (e) {
    if (e instanceof AgentAborted) throw new GenerationError('aborted');
    throw new GenerationError(classify(e));
  }
}
