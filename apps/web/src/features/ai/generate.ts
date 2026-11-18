import Anthropic from '@anthropic-ai/sdk';
import { buildRequest, extractCode, type GenerationInput } from '@streusel/prompts';
import { keyStore } from './keyStore';

export type GenerationFailure =
  'no_key' | 'auth' | 'rate_limit' | 'network' | 'refusal' | 'aborted' | 'api';

export class GenerationError extends Error {
  override name = 'GenerationError';
  constructor(readonly kind: GenerationFailure) {
    super(kind);
  }
}

export interface GenerationResult {
  code: string;
  /** True when the model hit its output limit: the code may be cut off. */
  truncated: boolean;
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
 * Streams a pattern from Anthropic, browser to provider directly, with the user's own key. Nothing here
 * touches the Streusel API or the player. `onCode` receives the code so far as it streams.
 */
export async function generateStreaming(
  input: GenerationInput,
  { onCode, signal }: { onCode: (code: string) => void; signal?: AbortSignal },
): Promise<GenerationResult> {
  const apiKey = keyStore.get();
  if (!apiKey) throw new GenerationError('no_key');
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1 });

  let text = '';
  try {
    const stream = client.beta.messages.stream(buildRequest(input), { signal });
    stream.on('text', (delta) => {
      text += delta;
      onCode(extractCode(text));
    });
    const message = await stream.finalMessage();
    if (message.stop_reason === 'refusal') throw new GenerationError('refusal');
    return { code: extractCode(text), truncated: message.stop_reason === 'max_tokens' };
  } catch (e) {
    if (e instanceof GenerationError) throw e;
    throw new GenerationError(classify(e));
  }
}
