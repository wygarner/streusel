// The Create agent's tool-use loop (#54, task brief A6–A8, A18). Shared by the web app and the eval,
// so both run identical requests. It never touches the network itself: the caller injects `stream`
// (the web app: the local API's `POST /ai/messages`; the eval: the provider through
// `buildProviderRequest`) and one executor per tool.
//
// One turn: stream a provider response; when it stops for tool use, run each requested lookup through
// its executor (one at a time), append the assistant content unchanged (thinking blocks included)
// and the tool results, and stream again. It ends when the model stops for any other reason, when
// the caller aborts, or after the lookup limit, when one last request with tool choice `none` makes
// the model answer with what it has.
import type {
  AiAssistantBlock,
  AiMessage,
  AiMessagesRequest,
  AiStopReason,
  AiToolName,
  AiUsage,
  AiUserBlock,
} from '@streusel/shared';
import {
  isToolName,
  MAX_LOOKUPS_PER_TURN,
  ToolError,
  validateToolInput,
  wrapToolResult,
  type ToolFailure,
  type ToolInput,
} from './tools.js';

/** One provider turn: the final content, why it stopped, and token usage. */
export interface AgentStreamResult {
  content: AiAssistantBlock[];
  stopReason: AiStopReason;
  usage: AiUsage;
}

/** Streams one request. Calls `onText` for each text delta; resolves with the final message. */
export type AgentStream = (
  request: AiMessagesRequest,
  options: { onText: (text: string) => void; signal?: AbortSignal },
) => Promise<AgentStreamResult>;

/**
 * Runs one lookup and returns its result as plain text (the loop wraps and bounds it). Report a
 * failure by throwing `ToolError(kind)`; any other error counts as `unavailable`. Must honour `signal`.
 */
export type ToolExecutor = (input: ToolInput, options: { signal?: AbortSignal }) => Promise<string>;
export type ToolExecutors = Record<AiToolName, ToolExecutor>;

/** Progress for the UI (activity lines, A17). Inputs are for labels only: never log them. */
export type AgentEvent =
  | { type: 'text'; text: string }
  /** The reply was rejected by `check`: forget the text so far, another reply follows. */
  | { type: 'restart' }
  | { type: 'lookup-start'; id: string; tool: AiToolName; input: ToolInput }
  | { type: 'lookup-done'; id: string; tool: AiToolName }
  | { type: 'lookup-failed'; id: string; tool: AiToolName; kind: ToolFailure };

export interface AgentTurnResult {
  /** Every iteration's text, in order: what `parseChatReply` reads (after a `check` rejection, only the new reply's). */
  text: string;
  /** Why the last response stopped (`tool_use` only if the model ignored a tool choice of `none`). */
  stopReason: AiStopReason;
  /** Lookups run (at most `maxLookups`). */
  lookups: number;
  /** Provider requests made. */
  requests: number;
  /** Token usage summed over the requests. */
  usage: AiUsage;
  /** Tools that were called, in call order (the eval's check 9). */
  toolsCalled: AiToolName[];
}

/** The caller's signal fired. The file must be left as it was before the turn. */
export class AgentAborted extends Error {
  override name = 'AgentAborted';
  constructor() {
    super('aborted');
  }
}

export interface AgentTurnOptions {
  /** A v3 request from `buildAgentRequest`: the conversation so far, ending with the user's message. */
  request: AiMessagesRequest;
  stream: AgentStream;
  executors: ToolExecutors;
  maxLookups?: number;
  signal?: AbortSignal;
  onEvent?: (event: AgentEvent) => void;
  /**
   * Checks a finished reply's text. A returned message is sent to the model, once per turn, and its new
   * reply replaces the rejected one (edits that don't match the file, #171).
   */
  check?: (text: string) => string | null;
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new AgentAborted();
}

export async function runAgentTurn(options: AgentTurnOptions): Promise<AgentTurnResult> {
  const { request, stream, executors, signal } = options;
  const maxLookups = options.maxLookups ?? MAX_LOOKUPS_PER_TURN;
  const emit = options.onEvent ?? (() => {});
  const messages: AiMessage[] = [...request.messages];
  const usage: AiUsage = { inputTokens: 0, outputTokens: 0 };
  const toolsCalled: AiToolName[] = [];
  let toolChoice: 'auto' | 'none' = request.toolChoice ?? (maxLookups > 0 ? 'auto' : 'none');
  let text = '';
  let lookups = 0;
  let requests = 0;
  let corrected = false;

  for (;;) {
    throwIfAborted(signal);
    // Text from separate requests is joined by a blank line, streamed like the rest of the text.
    let joined = text === '';
    const onText = (delta: string) => {
      if (!delta) return;
      if (!joined) {
        joined = true;
        if (!/\s$/.test(text)) {
          text += '\n\n';
          emit({ type: 'text', text: '\n\n' });
        }
      }
      text += delta;
      emit({ type: 'text', text: delta });
    };
    let result: AgentStreamResult;
    try {
      result = await stream(
        {
          promptVersion: request.promptVersion,
          messages,
          ...(toolChoice === 'none' ? { toolChoice } : {}),
        },
        { onText, signal },
      );
    } catch (error) {
      if (signal?.aborted) throw new AgentAborted();
      throw error;
    }
    requests++;
    usage.inputTokens += result.usage.inputTokens;
    usage.outputTokens += result.usage.outputTokens;

    const calls = result.content.filter(
      (b): b is Extract<AiAssistantBlock, { type: 'tool_use' }> => b.type === 'tool_use',
    );
    if (result.stopReason !== 'tool_use' || toolChoice === 'none' || !calls.length) {
      const correction =
        corrected || result.stopReason !== 'end_turn' || calls.length || !result.content.length
          ? null
          : (options.check?.(text) ?? null);
      if (correction !== null) {
        corrected = true;
        messages.push({ role: 'assistant', content: result.content });
        messages.push({ role: 'user', content: [{ type: 'text', text: correction }] });
        text = '';
        emit({ type: 'restart' });
        continue;
      }
      return { text, stopReason: result.stopReason, lookups, requests, usage, toolsCalled };
    }

    // Sent back unchanged, including thinking blocks and their signatures (adaptive thinking).
    messages.push({ role: 'assistant', content: result.content });
    const results: AiUserBlock[] = [];
    for (const call of calls) {
      throwIfAborted(signal);
      if (lookups >= maxLookups) {
        // Every tool call needs a result; ones past the limit are answered without running.
        results.push(failure(call.id, 'limit_reached'));
        continue;
      }
      lookups++;
      const tool = call.name;
      toolsCalled.push(tool);
      let input: ToolInput;
      try {
        input = validateToolInput(tool, call.input);
      } catch {
        emit({ type: 'lookup-start', id: call.id, tool, input: {} });
        emit({ type: 'lookup-failed', id: call.id, tool, kind: 'invalid_input' });
        results.push(failure(call.id, 'invalid_input'));
        continue;
      }
      emit({ type: 'lookup-start', id: call.id, tool, input });
      try {
        const executor = isToolName(tool) ? executors[tool] : undefined;
        if (!executor) throw new ToolError('invalid_input');
        const output = await executor(input, { signal });
        throwIfAborted(signal);
        results.push({
          type: 'tool_result',
          tool_use_id: call.id,
          content: wrapToolResult(tool, output),
        });
        emit({ type: 'lookup-done', id: call.id, tool });
      } catch (error) {
        if (signal?.aborted) throw new AgentAborted();
        const kind = error instanceof ToolError ? error.kind : 'unavailable';
        results.push(failure(call.id, kind));
        emit({ type: 'lookup-failed', id: call.id, tool, kind });
      }
    }
    messages.push({ role: 'user', content: results });
    if (lookups >= maxLookups) toolChoice = 'none';
  }
}

function failure(id: string, kind: ToolFailure): AiUserBlock {
  return { type: 'tool_result', tool_use_id: id, content: kind, is_error: true };
}
