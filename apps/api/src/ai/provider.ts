// The only runtime module that imports the Anthropic SDK (#57, task brief E6). It holds the server key,
// streams one provider turn, and normalizes everything that leaves it: text deltas, one final message
// with validated content blocks, or an `AiProviderError` carrying a safe category. No SDK event,
// exception, message, header or provider ID crosses this boundary.
import Anthropic from '@anthropic-ai/sdk';
import type { BetaMessage } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { buildProviderRequest } from '@streusel/prompts';
import {
  AiAssistantBlock,
  type AiFailureCode,
  type AiMessagesRequest,
  type AiStopReason,
  type AiUsage,
} from '@streusel/shared';

export type AiProviderEvent =
  | { type: 'text_delta'; text: string }
  | { type: 'message'; content: AiAssistantBlock[]; stopReason: AiStopReason; usage: AiUsage };

/** A provider failure, by category only. `aborted` means the caller's signal fired. */
export type AiProviderFailure = Exclude<AiFailureCode, 'ai_not_configured'> | 'aborted';

export class AiProviderError extends Error {
  override name = 'AiProviderError';
  constructor(readonly code: AiProviderFailure) {
    // The message is the category alone: never the provider's text.
    super(code);
  }
}

export interface AiProvider {
  /** Streams one turn. Yields text deltas, then exactly one `message`. Throws `AiProviderError` only. */
  stream(request: AiMessagesRequest, signal: AbortSignal): AsyncIterable<AiProviderEvent>;
}

export function classifyProviderError(error: unknown, signal?: AbortSignal): AiProviderFailure {
  if (error instanceof AiProviderError) return error.code;
  if (signal?.aborted || error instanceof Anthropic.APIUserAbortError) return 'aborted';
  if (error instanceof Anthropic.AuthenticationError) return 'ai_auth';
  if (error instanceof Anthropic.PermissionDeniedError) return 'ai_auth';
  if (error instanceof Anthropic.RateLimitError) return 'ai_rate_limited';
  if (error instanceof Anthropic.APIConnectionError) return 'ai_provider_unavailable';
  if (error instanceof Anthropic.InternalServerError) return 'ai_provider_unavailable';
  return 'ai_failed';
}

function stopReason(reason: BetaMessage['stop_reason']): AiStopReason {
  switch (reason) {
    case 'end_turn':
    case 'stop_sequence':
      return 'end_turn';
    case 'tool_use':
      return 'tool_use';
    case 'max_tokens':
    case 'model_context_window_exceeded':
      return 'max_tokens';
    case 'refusal':
      return 'refusal';
    default:
      // pause_turn, compaction or null: not something the Create chat can continue from.
      throw new AiProviderError('ai_failed');
  }
}

/** Keeps the blocks a client may need to send back; drops provider metadata blocks (e.g. `fallback`). */
export function normalizeFinal(
  message: BetaMessage,
): Extract<AiProviderEvent, { type: 'message' }> {
  const content: AiAssistantBlock[] = [];
  for (const block of message.content) {
    let candidate: unknown;
    switch (block.type) {
      case 'text':
        candidate = { type: 'text', text: block.text };
        break;
      case 'thinking':
        candidate = { type: 'thinking', thinking: block.thinking, signature: block.signature };
        break;
      case 'redacted_thinking':
        candidate = { type: 'redacted_thinking', data: block.data };
        break;
      case 'tool_use':
        candidate = { type: 'tool_use', id: block.id, name: block.name, input: block.input };
        break;
      default:
        continue;
    }
    const parsed = AiAssistantBlock.safeParse(candidate);
    if (!parsed.success) throw new AiProviderError('ai_failed');
    content.push(parsed.data);
  }
  return {
    type: 'message',
    content,
    stopReason: stopReason(message.stop_reason),
    usage: { inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens },
  };
}

/** `baseURL` exists for tests against a local fake provider; production uses the SDK default. */
export function createAnthropicProvider(
  apiKey: string,
  options: { baseURL?: string } = {},
): AiProvider {
  const client = new Anthropic({ apiKey, maxRetries: 1, ...options });
  return {
    async *stream(request, signal) {
      try {
        const stream = client.beta.messages.stream(buildProviderRequest(request), { signal });
        for await (const event of stream) {
          if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
            yield { type: 'text_delta', text: event.delta.text };
          }
        }
        yield normalizeFinal(await stream.finalMessage());
      } catch (error) {
        throw new AiProviderError(classifyProviderError(error, signal));
      }
    },
  };
}
