import { buildChatMessages, CHAT_PROMPT_VERSION, type ChatInput } from '@streusel/prompts';
import type { AiMessagesRequest } from '@streusel/shared';
import { AiAborted, streamAiMessages, type AiTurn } from '../../api/ai';
import { ApiError } from '../../api/client';
import { withOperatorToken, type AskForToken } from '../../api/operator-token';

export type GenerationFailure =
  | 'not_configured'
  | 'auth'
  | 'rate_limit'
  | 'network'
  | 'offline'
  | 'unauthorized'
  | 'refusal'
  | 'aborted'
  | 'api';

/** Plain copy for each failure: never the provider's own text. Never asks for a key in the browser. */
export const GENERATION_MESSAGES: Record<GenerationFailure, string> = {
  not_configured:
    'AI isn’t set up. Set ANTHROPIC_API_KEY in the Streusel server’s environment, then restart Streusel.',
  auth: 'Anthropic rejected the server’s key. Check ANTHROPIC_API_KEY in the server’s configuration.',
  rate_limit: 'Anthropic is rate-limiting the server’s key. Wait a moment and try again.',
  network: 'The Streusel server couldn’t reach Anthropic. Try again.',
  offline: 'Couldn’t reach the Streusel server. Check that it’s running.',
  unauthorized: 'This server needs an operator token.',
  refusal: 'The model declined this request. Try rewording it.',
  aborted: 'Stopped.',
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
    case 'unauthorized':
      return 'unauthorized';
    default:
      return 'api';
  }
}

/**
 * One provider turn through the local API (#57): the only way the app reaches the AI. The chat below
 * uses it, and #54's `runAgentTurn` takes it as its injected `stream`. A 401 from the temporary
 * operator gate prompts for the token and retries; nothing has streamed by then.
 */
export function aiStream(
  body: AiMessagesRequest,
  {
    onText,
    signal,
    ask,
  }: { onText: (delta: string) => void; signal?: AbortSignal; ask: AskForToken },
): Promise<AiTurn> {
  return withOperatorToken(() => streamAiMessages(body, { onText, signal }), ask);
}

export interface ChatResult {
  /** The whole reply text (message and any <file> block). */
  text: string;
  /** True when the model hit its output limit: a file may be cut off. */
  truncated: boolean;
  /** True when older turns were left out to fit the context budget. */
  trimmed: boolean;
}

/**
 * One chat turn (prompt v2, #46), streamed through the local Streusel API, which holds the key and
 * calls Anthropic. Nothing here touches the player. `onText` receives the reply so far; the caller
 * splits it with `parseChatReply`.
 */
export async function streamChat(
  input: ChatInput,
  {
    onText,
    signal,
    ask,
  }: { onText: (text: string) => void; signal?: AbortSignal; ask: AskForToken },
): Promise<ChatResult> {
  const { messages, trimmed } = buildChatMessages(input);
  let text = '';
  try {
    const turn = await aiStream(
      { promptVersion: CHAT_PROMPT_VERSION, messages },
      {
        onText: (delta) => {
          text += delta;
          onText(text);
        },
        signal,
        ask,
      },
    );
    if (turn.stopReason === 'refusal') throw new GenerationError('refusal');
    // The final message is authoritative; v2 replies are text blocks only.
    const final = turn.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
    return { text: final || text, truncated: turn.stopReason === 'max_tokens', trimmed };
  } catch (e) {
    throw new GenerationError(classify(e));
  }
}
