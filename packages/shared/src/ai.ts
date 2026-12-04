import { z } from 'zod';
import { MAX_TRACK_BYTES } from './tracks.js';

// Create AI through the local API (#57). The browser sends a bounded, provider-neutral envelope; the
// API maps its prompt version to the repository's fixed model, system prompt, tools and limits. The
// browser can never choose a model, prompt, token limit, provider header, URL or key.
//
// Everything in these messages is transient user/provider content: it must never be logged, stored,
// or bound to an error object (task brief § API and schema contract).

/** Route body limit for `POST /ai/messages`. */
export const AI_BODY_LIMIT_BYTES = 512 * 1024;

/**
 * Character budget for the conversation history sent with a chat turn. Older turns are dropped to fit
 * it; the new message and the current file are always sent. `@streusel/prompts` re-exports it as
 * `CHAT_CONTEXT_BUDGET`, so there is one value.
 */
export const AI_CONTEXT_BUDGET = 120_000;

/**
 * Longest single text or thinking block. The largest legitimate block is the current file (at most
 * `MAX_TRACK_BYTES`) inside its `<pattern>` wrapper.
 */
export const AI_MAX_TEXT_CHARS = MAX_TRACK_BYTES + 4096;

/** #54: a tool result is cut to 16,000 characters before it is wrapped in `<tool_data>`. */
export const AI_TOOL_RESULT_CHARS = 16_000;
/** Room for the `<tool_data source="…">` wrapper and the truncation marker around a tool result. */
const TOOL_RESULT_OVERHEAD = 1024;

export const AI_MAX_MESSAGES = 1000;
export const AI_MAX_BLOCKS_PER_MESSAGE = 100;
/** Opaque provider-issued strings that must round-trip unchanged (thinking signatures, redacted data). */
const AI_MAX_OPAQUE_CHARS = 256 * 1024;

/**
 * Prompt versions the API can serve: `v2` (the Create chat), `v3` (the Create agent with tools, #54) and
 * `v4` (the agent following the Streusel code standard, #68) and `v5` (v4 with coloured, labelled piano
 * rolls, #84), `v6` (v5 with targeted edits, #171) `v7` (v6 explaining each change in Strudel
 * syntax, with labelled edits, #180), `v8` (v7 with stricter explanation rules, #192), `v9`
 * (v8 with the playlist layout, #221), `v10` (v9 with the standard clip form and letters), and
 * `v11` (the educational playground).
 */
export const AI_PROMPT_VERSIONS = [
  'v2',
  'v3',
  'v4',
  'v5',
  'v6',
  'v7',
  'v8',
  'v9',
  'v10',
  'v11',
] as const;
export const AiPromptVersion = z.enum(AI_PROMPT_VERSIONS);
export type AiPromptVersion = z.infer<typeof AiPromptVersion>;

/** #54's seven read-only tool definitions. No other tool name is ever accepted. */
export const AI_TOOL_NAMES = [
  'search_sounds',
  'list_saved',
  'read_saved',
  'search_docs',
  'read_doc',
  'search_songs',
  'read_song',
] as const;
export const AiToolName = z.enum(AI_TOOL_NAMES);
export type AiToolName = z.infer<typeof AiToolName>;

const AiToolUseId = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);

/** Tool inputs are small, flat JSON objects (#54 A5: section, name, query, kind, id, path). */
const AiToolInput = z
  .record(
    z.string().regex(/^[a-z_]{1,32}$/),
    z.union([z.string().max(1000), z.number(), z.boolean()]),
  )
  .refine((input) => Object.keys(input).length <= 8, { message: 'too many tool input fields' });

export const AiTextBlock = z.strictObject({
  type: z.literal('text'),
  text: z.string().max(AI_MAX_TEXT_CHARS),
});
export const AiThinkingBlock = z.strictObject({
  type: z.literal('thinking'),
  thinking: z.string().max(AI_MAX_TEXT_CHARS),
  signature: z.string().max(AI_MAX_OPAQUE_CHARS),
});
export const AiRedactedThinkingBlock = z.strictObject({
  type: z.literal('redacted_thinking'),
  data: z.string().max(AI_MAX_OPAQUE_CHARS),
});
export const AiToolUseBlock = z.strictObject({
  type: z.literal('tool_use'),
  id: AiToolUseId,
  name: AiToolName,
  input: AiToolInput,
});
export const AiToolResultBlock = z.strictObject({
  type: z.literal('tool_result'),
  tool_use_id: AiToolUseId,
  content: z.string().max(AI_TOOL_RESULT_CHARS + TOOL_RESULT_OVERHEAD),
  is_error: z.boolean().optional(),
});

/** Blocks the model produces. They are returned in the final `message` event and may be sent back. */
export const AiAssistantBlock = z.discriminatedUnion('type', [
  AiTextBlock,
  AiThinkingBlock,
  AiRedactedThinkingBlock,
  AiToolUseBlock,
]);
export type AiAssistantBlock = z.infer<typeof AiAssistantBlock>;

/** Blocks the client writes in a user message. */
export const AiUserBlock = z.discriminatedUnion('type', [AiTextBlock, AiToolResultBlock]);
export type AiUserBlock = z.infer<typeof AiUserBlock>;

export const AiMessage = z.discriminatedUnion('role', [
  z.strictObject({
    role: z.literal('user'),
    content: z.array(AiUserBlock).min(1).max(AI_MAX_BLOCKS_PER_MESSAGE),
  }),
  z.strictObject({
    role: z.literal('assistant'),
    content: z.array(AiAssistantBlock).min(1).max(AI_MAX_BLOCKS_PER_MESSAGE),
  }),
]);
export type AiMessage = z.infer<typeof AiMessage>;

/**
 * Block types each prompt version accepts in a request. v2 (the Create chat) is text only. v3 (the
 * agent) also sends back the model's thinking and tool calls unchanged, with the tool results.
 */
const ALLOWED_BLOCKS: Record<AiPromptVersion, ReadonlySet<string>> = {
  v2: new Set(['text']),
  v3: new Set(['text', 'thinking', 'redacted_thinking', 'tool_use', 'tool_result']),
  v4: new Set(['text', 'thinking', 'redacted_thinking', 'tool_use', 'tool_result']),
  v5: new Set(['text', 'thinking', 'redacted_thinking', 'tool_use', 'tool_result']),
  v6: new Set(['text', 'thinking', 'redacted_thinking', 'tool_use', 'tool_result']),
  v7: new Set(['text', 'thinking', 'redacted_thinking', 'tool_use', 'tool_result']),
  v8: new Set(['text', 'thinking', 'redacted_thinking', 'tool_use', 'tool_result']),
  v9: new Set(['text', 'thinking', 'redacted_thinking', 'tool_use', 'tool_result']),
  v10: new Set(['text', 'thinking', 'redacted_thinking', 'tool_use', 'tool_result']),
  v11: new Set(['text', 'thinking', 'redacted_thinking', 'tool_use', 'tool_result']),
};

/** `POST /ai/messages` body: one provider turn. */
export const AiMessagesRequest = z
  .strictObject({
    promptVersion: AiPromptVersion,
    messages: z.array(AiMessage).min(1).max(AI_MAX_MESSAGES),
    /** `none` forces a final answer without tools (#54 lookup limit). Only versions with tools accept it. */
    toolChoice: z.enum(['auto', 'none']).optional(),
  })
  .superRefine((req, ctx) => {
    // Roles alternate, starting and ending with the user.
    req.messages.forEach((m, i) => {
      if (m.role !== (i % 2 === 0 ? 'user' : 'assistant'))
        ctx.addIssue({
          code: 'custom',
          path: ['messages', i, 'role'],
          message: 'roles must alternate',
        });
    });
    if (req.messages.at(-1)?.role !== 'user')
      ctx.addIssue({
        code: 'custom',
        path: ['messages'],
        message: 'last message must be from the user',
      });
    const allowed = ALLOWED_BLOCKS[req.promptVersion];
    req.messages.forEach((m, i) =>
      m.content.forEach((block, j) => {
        if (!allowed.has(block.type))
          ctx.addIssue({
            code: 'custom',
            path: ['messages', i, 'content', j, 'type'],
            message: 'block type not allowed for this prompt version',
          });
      }),
    );
    if (req.toolChoice && !allowed.has('tool_use'))
      ctx.addIssue({
        code: 'custom',
        path: ['toolChoice'],
        message: 'this prompt version has no tools',
      });
  });
export type AiMessagesRequest = z.infer<typeof AiMessagesRequest>;

/** `GET /ai/status`: whether the local server has an Anthropic key. Never the key itself. */
export const AiStatusResponse = z.strictObject({ configured: z.boolean() });
export type AiStatusResponse = z.infer<typeof AiStatusResponse>;

export const AiStopReason = z.enum(['end_turn', 'tool_use', 'max_tokens', 'refusal']);
export type AiStopReason = z.infer<typeof AiStopReason>;

export const AiUsage = z.strictObject({
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
});
export type AiUsage = z.infer<typeof AiUsage>;

/** Safe AI failure categories. Never a provider message, body, header or ID. */
export const AI_FAILURE_CODES = [
  'ai_not_configured',
  'ai_auth',
  'ai_rate_limited',
  'ai_provider_unavailable',
  'ai_failed',
] as const;
export const AiFailureCode = z.enum(AI_FAILURE_CODES);
export type AiFailureCode = z.infer<typeof AiFailureCode>;

/**
 * One line of the `application/x-ndjson` success stream: any number of `text_delta`s, then exactly one
 * `message`, or exactly one `error` if the provider fails after streaming started.
 */
export const AiStreamEvent = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('text_delta'), text: z.string().max(AI_MAX_TEXT_CHARS) }),
  z.strictObject({
    type: z.literal('message'),
    content: z.array(AiAssistantBlock).max(AI_MAX_BLOCKS_PER_MESSAGE),
    stopReason: AiStopReason,
    usage: AiUsage,
  }),
  z.strictObject({ type: z.literal('error'), error: AiFailureCode }),
]);
export type AiStreamEvent = z.infer<typeof AiStreamEvent>;
