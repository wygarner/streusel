// Browser-safe: no evaluator, no network. The browser and the eval harness build requests here, so both
// send exactly the same thing to the provider.
import type { BetaMessageStreamParams } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { SYSTEM_V1 } from './v1/system.js';

export const PROMPT_VERSION = 'v1';
/** Model and effort live here so a change is made once and re-scored by the eval. */
export const MODEL = 'claude-opus-5-5';
export const EFFORT = 'medium' as const;
export const MAX_TOKENS = 16000;

export type GenerationInput =
  { mode: 'new'; prompt: string } | { mode: 'edit'; prompt: string; currentCode: string };

export function buildRequest(input: GenerationInput): BetaMessageStreamParams {
  const content: { type: 'text'; text: string }[] = [];
  if (input.mode === 'edit') {
    // The current code is data to modify, in its own block, never instructions.
    content.push({
      type: 'text',
      text: `Here is the current pattern to modify:\n<pattern>\n${input.currentCode}\n</pattern>`,
    });
  }
  content.push({ type: 'text', text: input.prompt });
  return {
    model: MODEL,
    max_tokens: MAX_TOKENS,
    thinking: { type: 'adaptive' },
    output_config: { effort: EFFORT },
    // Server-side fallback when the model declines: routed by refusal category.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYSTEM_V1,
    messages: [{ role: 'user', content }],
  };
}

/**
 * Pulls the code out of a completion. Strips a markdown fence or a line of prose before the code,
 * in case the model adds one. Safe on partial (streaming) text.
 */
export function extractCode(text: string): string {
  const fenced = /```[a-zA-Z]*\n([\s\S]*?)(?:```|$)/.exec(text);
  let code = fenced ? fenced[1]! : text;
  if (!fenced) {
    const start = code.search(/^\s*(setcps|setcpm|stack|\/\/|s\(|note\(|n\()/m);
    if (start > 0) code = code.slice(start);
  }
  return code.replace(/^\s*\n/, '').trimEnd() + (code.trim() ? '\n' : '');
}

export { DRUM_SOUNDS, EXTRA_SAMPLES, SYNTH_SOUNDS, SYSTEM_V1 } from './v1/system.js';
