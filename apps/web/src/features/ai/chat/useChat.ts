import {
  parseTeachingReply,
  type TeachingExample,
  type TeachingTurn,
  type ToolInput,
} from '@streusel/prompts';
import { useCallback, useRef, useState } from 'react';
import type { CatalogGroup } from '../../../protocol/player';
import { activityLabel, failureLabel, type Activity } from '../agent/activity';
import { createExecutors } from '../agent/executors';
import { GenerationError, streamAgentTurn, type GenerationFailure } from '../generate';

export interface ChatExample extends TeachingExample {
  /** Stable only for this in-memory conversation; never sent to the provider. */
  id: string;
}

export interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  examples?: ChatExample[];
  streaming?: boolean;
  stopped?: boolean;
  /** Shown only; never sent back or stored. */
  activity?: Activity[];
}

/**
 * Create's educational AI conversation. It and its editable examples live only in React memory.
 * Every turn sends a read-only snapshot of the complete current file through the local API; no AI
 * output has an editor handle or any other route to mutate the track.
 */
export function useChat({
  getCode,
  catalog,
}: {
  getCode: () => string;
  catalog: (signal?: AbortSignal) => Promise<readonly CatalogGroup[]>;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<GenerationFailure | null>(null);
  const [trimmed, setTrimmed] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const run = useRef(0);
  const nextId = useRef(1);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const update = (id: number, patch: Partial<ChatMessage>) =>
    setMessages((list) =>
      list.map((message) => (message.id === id ? { ...message, ...patch } : message)),
    );

  const send = useCallback(
    async (text: string) => {
      const message = text.trim();
      if (!message || abort.current) return;
      const turns: TeachingTurn[] = messagesRef.current
        .filter((turn) => !turn.stopped && !turn.streaming)
        .map((turn) =>
          turn.role === 'user'
            ? { role: 'user', text: turn.text }
            : {
                role: 'assistant',
                text: turn.text,
                // eslint-disable-next-line @typescript-eslint/no-unused-vars
                examples: (turn.examples ?? []).map(({ id: _id, ...example }) => example),
              },
        );
      const userId = nextId.current++;
      const replyId = nextId.current++;
      setMessages((list) => [
        ...list,
        { id: userId, role: 'user', text: message },
        { id: replyId, role: 'assistant', text: '', examples: [], streaming: true },
      ]);
      setError(null);
      setBusy(true);
      const id = ++run.current;
      const alive = () => run.current === id;
      const controller = new AbortController();
      abort.current = controller;

      const activity: Activity[] = [];
      const inputs = new Map<string, ToolInput>();
      const setActivity = (activityId: string, patch: Partial<Activity>) => {
        const index = activity.findIndex((item) => item.id === activityId);
        if (index >= 0) activity[index] = { ...activity[index]!, ...patch };
        update(replyId, { activity: [...activity] });
      };

      try {
        const result = await streamAgentTurn(
          { turns, message, currentCode: getCode() },
          {
            executors: createExecutors({ catalog }),
            signal: controller.signal,
            onEvent: (event) => {
              if (!alive()) return;
              if (event.type === 'text') {
                update(replyId, { text: parseTeachingReply(event.text).message });
              } else if (event.type === 'lookup-start') {
                inputs.set(event.id, event.input);
                activity.push({
                  id: event.id,
                  tool: event.tool,
                  label: activityLabel(event.tool, event.input),
                  status: 'running',
                });
                update(replyId, { activity: [...activity] });
              } else if (event.type === 'lookup-done') {
                setActivity(event.id, { status: 'done' });
              } else {
                console.warn('[streusel] AI lookup failed', { tool: event.tool, kind: event.kind });
                setActivity(event.id, {
                  status: 'failed',
                  label: failureLabel(event.tool, inputs.get(event.id) ?? {}),
                });
              }
            },
          },
        );
        if (!alive()) return;
        const reply = parseTeachingReply(result.text, true);
        if (reply.invalid || reply.incomplete || result.truncated)
          throw new GenerationError('invalid_reply');
        update(replyId, {
          text: reply.message,
          examples: reply.examples.map((example, index) => ({
            ...example,
            id: `example-${replyId}-${index + 1}`,
          })),
          streaming: false,
        });
        setTrimmed(result.trimmed);
      } catch (caught) {
        if (!alive()) return;
        const kind = caught instanceof GenerationError ? caught.kind : 'api';
        if (kind === 'aborted') {
          update(replyId, { streaming: false, stopped: true });
        } else {
          setMessages((list) => list.filter((turn) => turn.id !== replyId));
          console.warn('[streusel] AI chat failed', { kind });
          setError(kind);
        }
      } finally {
        if (alive()) {
          abort.current = null;
          setBusy(false);
        }
      }
    },
    [getCode, catalog],
  );

  const stop = useCallback(() => abort.current?.abort(), []);

  /** Ends the conversation and forgets all examples and edits. */
  const clear = useCallback(() => {
    run.current++;
    if (abort.current) {
      abort.current.abort();
      abort.current = null;
    }
    setMessages([]);
    setBusy(false);
    setError(null);
    setTrimmed(false);
  }, []);

  const updateExample = useCallback((messageId: number, exampleId: string, code: string) => {
    setMessages((list) =>
      list.map((message) =>
        message.id === messageId
          ? {
              ...message,
              examples: message.examples?.map((example) =>
                example.id === exampleId ? { ...example, code } : example,
              ),
            }
          : message,
      ),
    );
  }, []);

  return { messages, busy, error, trimmed, send, stop, clear, updateExample };
}

export type Chat = ReturnType<typeof useChat>;
