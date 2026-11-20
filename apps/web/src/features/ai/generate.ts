import Anthropic from '@anthropic-ai/sdk';
import { buildChatRequest, type ChatInput } from '@streusel/prompts';
import { keyStore } from './keyStore';

export type GenerationFailure =
  'no_key' | 'auth' | 'rate_limit' | 'network' | 'refusal' | 'aborted' | 'api';

/** Plain copy for each failure: never the provider's own text. */
export const GENERATION_MESSAGES: Record<GenerationFailure, string> = {
  no_key: 'Add your Anthropic API key first.',
  auth: 'Anthropic rejected that key. Check it, or clear it and add another.',
  rate_limit: 'Anthropic is rate-limiting this key. Wait a moment and try again.',
  network: 'Couldn’t reach Anthropic. Check your connection.',
  refusal: 'The model declined this request. Try rewording it.',
  aborted: 'Stopped.',
  api: 'Anthropic returned an error. Try again.',
};

export class GenerationError extends Error {
  override name = 'GenerationError';
  constructor(readonly kind: GenerationFailure) {
    super(kind);
  }
}

export interface ChatResult {
  /** The whole reply text (message and any <file> block). */
  text: string;
  /** True when the model hit its output limit: a file may be cut off. */
  truncated: boolean;
  /** True when older turns were left out to fit the context budget. */
  trimmed: boolean;
}

function classify(e: unknown): GenerationFailure {
  if (e instanceof Anthropic.APIUserAbortError) return 'aborted';
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError)
    return 'auth';
  if (e instanceof Anthropic.RateLimitError) return 'rate_limit';
  if (e instanceof Anthropic.APIConnectionError) return 'network';
  return 'api';
}

/**
 * One chat turn (prompt v2, #46), streamed from Anthropic: browser to provider directly, with the
 * user's own key. Nothing here touches the Streusel API or the player. `onText` receives the reply so
 * far; the caller splits it with `parseChatReply`.
 */
export async function streamChat(
  input: ChatInput,
  { onText, signal }: { onText: (text: string) => void; signal?: AbortSignal },
): Promise<ChatResult> {
  const apiKey = keyStore.get();
  if (!apiKey) throw new GenerationError('no_key');
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1 });
  const { request, trimmed } = buildChatRequest(input);

  let text = '';
  try {
    const stream = client.beta.messages.stream(request, { signal });
    stream.on('text', (delta) => {
      text += delta;
      onText(text);
    });
    const message = await stream.finalMessage();
    if (message.stop_reason === 'refusal') throw new GenerationError('refusal');
    return { text, truncated: message.stop_reason === 'max_tokens', trimmed };
  } catch (e) {
    if (e instanceof GenerationError) throw e;
    throw new GenerationError(classify(e));
  }
}
