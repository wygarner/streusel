// Browser-safe: no evaluator, no network. The browser builds chat messages here; the local API and the
// eval harness turn them into the provider request here, so both send exactly the same thing (#57).
import type { BetaMessageStreamParams } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import {
  AI_CONTEXT_BUDGET,
  type AiMessage,
  type AiMessagesRequest,
  type AiPromptVersion,
} from '@streusel/shared';
import { SYSTEM_V1 } from './v1/system.js';
import { FILE_CLOSE, FILE_OPEN, SYSTEM_V2 } from './v2/system.js';
import { SYSTEM_V3 } from './v3/system.js';
import { SYSTEM_V4 } from './v4/system.js';
import { SYSTEM_V5 } from './v5/system.js';
import { SYSTEM_V6 } from './v6/system.js';
import { SYSTEM_V7 } from './v7/system.js';
import { SYSTEM_V8 } from './v8/system.js';
import { SYSTEM_V9 } from './v9/system.js';
import { SYSTEM_V10 } from './v10/system.js';
import { SYSTEM_V11 } from './v11/system.js';
import { applyEdits, correctionMessage, EDIT_OPEN, splitEdits, type FileEdit } from './edits.js';
import { exampleState, type TeachingExample } from './examples.js';
import { TOOL_DEFINITIONS } from './tools.js';

/**
 * The version behind `buildRequest` (one-shot new/edit). The app no longer uses it (the chat, #46,
 * uses v2); it stays so the eval keeps scoring the v1 fixtures comparably.
 */
export const PROMPT_VERSION = 'v1';
/** The version behind `buildChatRequest` (the Create workspace chat). */
export const CHAT_PROMPT_VERSION = 'v2' satisfies AiPromptVersion;
/**
 * The version behind `buildAgentRequest`: the Create agent with read-only tools (#54), following the
 * Streusel code standard (#68), with coloured, labelled piano rolls (#84), targeted edits (#171),
 * Strudel-syntax explanations of each change with labelled edits (#180) and stricter explanation
 * rules (#192), the one-object playlist layout (#221), and the standard clip form (v10).
 */
export const AGENT_PROMPT_VERSION = 'v10' satisfies AiPromptVersion;
/** The agent versions the eval scores (tools on). v3 to v7 stay servable by the API but are no longer scored. */
export const AGENT_PROMPT_VERSIONS = ['v9', 'v10'] as const satisfies readonly AiPromptVersion[];
export type AgentPromptVersion = (typeof AGENT_PROMPT_VERSIONS)[number];
/** The Create web app's educational prompt. Kept separate from historical edit eval versions. */
export const TEACHING_PROMPT_VERSION = 'v11' satisfies AiPromptVersion;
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
export { FILE_CLOSE, FILE_OPEN, SYSTEM_V2 } from './v2/system.js';
export { SYSTEM_V3 } from './v3/system.js';
export { SYSTEM_V4 } from './v4/system.js';
export { SYSTEM_V5 } from './v5/system.js';
export { SYSTEM_V6 } from './v6/system.js';
export { SYSTEM_V7 } from './v7/system.js';
export { SYSTEM_V8 } from './v8/system.js';
export { SYSTEM_V9 } from './v9/system.js';
export { SYSTEM_V10 } from './v10/system.js';
export { SYSTEM_V11 } from './v11/system.js';
export * from './edits.js';
export * from './examples.js';
export * from './tools.js';
export * from './agent.js';

// ---------------------------------------------------------------------------------------------------
// Chat (v2, #46). The conversation lives only in the browser's memory; this builds the request from it.

export type ChatTurn =
  { role: 'user'; text: string } | { role: 'assistant'; text: string; changedFile: boolean };

export interface ChatInput {
  /** Earlier turns, oldest first. Assistant turns carry their message text only, never code. */
  turns: ChatTurn[];
  /** The new user message. */
  message: string;
  /** The editor's contents right now, including the user's own edits since the last turn. */
  currentCode: string;
}

export type TeachingTurn =
  { role: 'user'; text: string } | { role: 'assistant'; text: string; examples: TeachingExample[] };

export interface TeachingInput {
  /** Earlier turns with the current in-memory version of their examples. */
  turns: TeachingTurn[];
  message: string;
  /** Always sent in full on the latest turn. */
  currentCode: string;
}

/**
 * Character budget for everything sent as messages (earlier turns, the new message and the file).
 * Over it, the oldest turns are dropped; the new message and the current file are always sent.
 */
export const CHAT_CONTEXT_BUDGET = AI_CONTEXT_BUDGET;

export const CHANGED_FILE_MARK = '[changed the file]';
/** Follows an earlier reply whose edits couldn't be applied, so the model doesn't think they were. */
export const NOT_APPLIED_MARK = '[the change could not be applied; the file was not changed]';

type ApiMessage = { role: 'user' | 'assistant'; content: { type: 'text'; text: string }[] };

function turnText(turn: ChatTurn): string {
  if (turn.role === 'user') return turn.text.trim() || '(empty message)';
  const parts = [turn.text.trim(), turn.changedFile ? CHANGED_FILE_MARK : ''].filter(Boolean);
  return parts.join('\n\n') || '(no reply)';
}

function patternBlock(code: string): string {
  // The current file is data to modify, in its own block, never instructions (as in v1's edit mode).
  return code.trim()
    ? `Here is the current file:\n<pattern>\n${code}\n</pattern>`
    : 'The current file is empty.\n<pattern>\n</pattern>';
}

/** Merges consecutive same-role turns (e.g. a failed turn the user retried), so roles alternate. */
function alternate(messages: ApiMessage[]): ApiMessage[] {
  const out: ApiMessage[] = [];
  for (const m of messages) {
    const last = out.at(-1);
    if (last && last.role === m.role) last.content = [...last.content, ...m.content];
    else out.push({ role: m.role, content: [...m.content] });
  }
  return out;
}

const size = (m: ApiMessage) => m.content.reduce((n, c) => n + c.text.length, 0);

/**
 * The v2 conversation messages for one chat turn: what the browser sends to the local API's
 * `POST /ai/messages` (#57). Bounded by `CHAT_CONTEXT_BUDGET`.
 */
export function buildChatMessages(input: ChatInput): {
  messages: AiMessage[];
  /** True when older turns were left out to fit CHAT_CONTEXT_BUDGET. */
  trimmed: boolean;
} {
  const latest: ApiMessage = {
    role: 'user',
    content: [
      { type: 'text', text: patternBlock(input.currentCode) },
      { type: 'text', text: input.message },
    ],
  };
  let history: ApiMessage[] = input.turns.map((turn) => ({
    role: turn.role,
    content: [{ type: 'text', text: turnText(turn) }],
  }));
  let trimmed = false;
  let total = size(latest) + history.reduce((n, m) => n + size(m), 0);
  while (history.length && total > CHAT_CONTEXT_BUDGET) {
    total -= size(history.shift()!);
    trimmed = true;
  }
  // The conversation must start with a user turn.
  while (history[0]?.role === 'assistant') {
    history = history.slice(1);
    trimmed = true;
  }
  return { messages: alternate([...history, latest]), trimmed };
}

function teachingTurnText(turn: TeachingTurn): string {
  if (turn.role === 'user') return turn.text.trim() || '(empty message)';
  return (
    [turn.text.trim(), exampleState(turn.examples)].filter(Boolean).join('\n\n') || '(no reply)'
  );
}

/** v10 conversation messages: edited example state stays with its retained assistant turn as data. */
export function buildTeachingMessages(input: TeachingInput): {
  messages: AiMessage[];
  trimmed: boolean;
} {
  const latest: ApiMessage = {
    role: 'user',
    content: [
      { type: 'text', text: patternBlock(input.currentCode) },
      { type: 'text', text: input.message },
    ],
  };
  let history: ApiMessage[] = input.turns.map((turn) => ({
    role: turn.role,
    content: [{ type: 'text', text: teachingTurnText(turn) }],
  }));
  let trimmed = false;
  let total = size(latest) + history.reduce((n, message) => n + size(message), 0);
  while (history.length && total > CHAT_CONTEXT_BUDGET) {
    total -= size(history.shift()!);
    trimmed = true;
  }
  while (history[0]?.role === 'assistant') {
    history = history.slice(1);
    trimmed = true;
  }
  return { messages: alternate([...history, latest]), trimmed };
}

/**
 * Repository-owned settings per prompt version. Clients choose only the version (and, for versions
 * with tools, whether this request may use them).
 */
const PROVIDER_SETTINGS: Record<AiPromptVersion, { system: string; tools: boolean }> = {
  v2: { system: SYSTEM_V2, tools: false },
  v3: { system: SYSTEM_V3, tools: true },
  v4: { system: SYSTEM_V4, tools: true },
  v5: { system: SYSTEM_V5, tools: true },
  v6: { system: SYSTEM_V6, tools: true },
  v7: { system: SYSTEM_V7, tools: true },
  v8: { system: SYSTEM_V8, tools: true },
  v9: { system: SYSTEM_V9, tools: true },
  v10: { system: SYSTEM_V10, tools: true },
  v11: { system: SYSTEM_V11, tools: true },
};

/**
 * Turns a validated `AiMessagesRequest` into the exact provider request. The local API (the only
 * runtime caller with network credentials) and the eval both use this, so they send the same thing.
 * Model, effort, token limit, system prompt and betas are fixed here, never taken from the client.
 */
export function buildProviderRequest(envelope: AiMessagesRequest): BetaMessageStreamParams {
  const { system, tools } = PROVIDER_SETTINGS[envelope.promptVersion];
  const base = {
    model: MODEL,
    max_tokens: MAX_TOKENS,
    thinking: { type: 'adaptive' },
    output_config: { effort: EFFORT },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    messages: envelope.messages,
  } satisfies Partial<BetaMessageStreamParams>;
  if (!tools) return { ...base, system };
  // A4: every request in an agent turn shares the tool definitions and system prompt, so the system
  // block is cached (tools come before it in the cache prefix and are cached with it).
  return {
    ...base,
    tools: [...TOOL_DEFINITIONS],
    tool_choice: { type: envelope.toolChoice ?? 'auto' },
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
  };
}

/** v2 chat request, as built before #57. Kept for the eval; equals `buildProviderRequest` of the messages. */
export function buildChatRequest(input: ChatInput): {
  request: BetaMessageStreamParams;
  /** True when older turns were left out to fit CHAT_CONTEXT_BUDGET. */
  trimmed: boolean;
} {
  const { messages, trimmed } = buildChatMessages(input);
  return {
    request: buildProviderRequest({ promptVersion: CHAT_PROMPT_VERSION, messages }),
    trimmed,
  };
}

/**
 * Agent request for one turn (v10 by default; the eval also asks for v9): the same bounded, text-only conversation as v2 (earlier turns' tool
 * calls and results are not re-sent, A9), tagged with the agent's prompt version. A client sends it to
 * the local API, and `runAgentTurn` extends it with this turn's lookups.
 */
export function buildAgentRequest(
  input: ChatInput,
  promptVersion: AgentPromptVersion = AGENT_PROMPT_VERSION,
): {
  request: AiMessagesRequest;
  /** True when older turns were left out to fit CHAT_CONTEXT_BUDGET. */
  trimmed: boolean;
} {
  const { messages, trimmed } = buildChatMessages(input);
  return { request: { promptVersion, messages }, trimmed };
}

/** The educational Create agent request (v11). */
export function buildTeachingAgentRequest(input: TeachingInput): {
  request: AiMessagesRequest;
  trimmed: boolean;
} {
  const { messages, trimmed } = buildTeachingMessages(input);
  return { request: { promptVersion: TEACHING_PROMPT_VERSION, messages }, trimmed };
}

export interface ChatReply {
  /** The text shown in the chat: everything outside the file block. */
  message: string;
  /** The new file, or null when the reply doesn't change it. `complete` is false while streaming. */
  file: { code: string; complete: boolean } | null;
  /** Targeted edits (v6), when the reply has any and no whole file. Apply with `applyEdits`. */
  edits?: { list: (FileEdit | null)[]; complete: boolean };
}

/** Drops a trailing partial "<file>" or "<edit>" tag (e.g. "<fi") from streaming text, so it never flashes in chat. */
function withoutPartialOpen(text: string): string {
  for (let n = Math.min(FILE_OPEN.length - 1, text.length); n > 0; n--) {
    const end = text.slice(-n);
    if (FILE_OPEN.startsWith(end) || EDIT_OPEN.startsWith(end)) return text.slice(0, -n);
  }
  return text;
}

function cleanFile(raw: string, complete: boolean): string {
  let code = raw.replace(/^[^\S\n]*\n/, '');
  // While streaming, hide a partial closing tag at the end.
  if (!complete) {
    for (let n = Math.min(FILE_CLOSE.length - 1, code.length); n > 0; n--) {
      if (FILE_CLOSE.startsWith(code.slice(-n))) {
        code = code.slice(0, -n);
        break;
      }
    }
  }
  // Tolerate a markdown fence the model wasn't supposed to add.
  const fenced = /^\s*```[a-zA-Z]*\n([\s\S]*?)(?:\n```\s*)?$/.exec(code);
  if (fenced) code = fenced[1]!;
  code = code.trimEnd();
  return code ? `${code}\n` : '';
}

/**
 * Splits a (possibly still streaming) chat reply into its message and its file or edit blocks. Only
 * literal tags count: a fenced code example in the message never changes the file. A whole file wins
 * over edits, since it stands on its own.
 */
export function parseChatReply(text: string): ChatReply {
  const { rest, list, complete } = splitEdits(text);
  if ((list.length || !complete) && !text.includes(FILE_OPEN)) {
    const message = withoutPartialOpen(rest)
      .trim()
      .replace(/\n{3,}/g, '\n\n');
    return { message, file: null, edits: { list, complete } };
  }
  return parseFileReply(list.length || !complete ? rest : text);
}

/**
 * The message to send back when a finished reply's edits can't be applied to `code`, or null when they
 * can (or it has none). For `runAgentTurn`'s `check`.
 */
export function editCorrection(text: string, code: string): string | null {
  const { edits } = parseChatReply(text);
  if (!edits) return null;
  const list = edits.complete ? edits.list : [...edits.list, null];
  const result = applyEdits(code, list);
  return result.ok ? null : correctionMessage(result.failures);
}

function parseFileReply(text: string): ChatReply {
  const open = text.indexOf(FILE_OPEN);
  if (open === -1) return { message: withoutPartialOpen(text).trim(), file: null };
  const before = text.slice(0, open);
  const rest = text.slice(open + FILE_OPEN.length);
  const close = rest.indexOf(FILE_CLOSE);
  if (close === -1)
    return { message: before.trim(), file: { code: cleanFile(rest, false), complete: false } };
  const after = rest.slice(close + FILE_CLOSE.length);
  return {
    message: [before.trim(), after.trim()].filter(Boolean).join('\n\n'),
    file: { code: cleanFile(rest.slice(0, close), true), complete: true },
  };
}
