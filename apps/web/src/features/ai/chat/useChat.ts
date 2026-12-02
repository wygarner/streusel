import {
  applyEdits,
  NOT_APPLIED_MARK,
  parseChatReply,
  type ChatTurn,
  type EditChange,
  type ToolInput,
} from '@streusel/prompts';
import { useCallback, useRef, useState, type RefObject } from 'react';
import type { CatalogGroup } from '../../../protocol/player';
import type { EditorHandle } from '../../editor/CodeEditor';
import { activityLabel, failureLabel, type Activity } from '../agent/activity';
import { createExecutors } from '../agent/executors';
import { GenerationError, streamAgentTurn, type GenerationFailure } from '../generate';

export interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  /** Assistant only: the reply replaced the file. */
  changedFile: boolean;
  /** Assistant only: still streaming. */
  streaming?: boolean;
  /** Assistant only: the output limit cut the reply (and maybe the file) off. */
  truncated?: boolean;
  /** Assistant only: the reply's edits didn't match the file, or were cut off; nothing changed (#171). */
  notApplied?: boolean;
  /** Assistant only: the user pressed Stop; the file was put back. Not sent as context. */
  stopped?: boolean;
  /** Assistant only: one line per lookup (#54 A17). Shown only; never sent back or stored. */
  activity?: Activity[];
  /** Assistant only: one chip per targeted change (#180), to jump to its mark. Shown only; never sent back or stored. */
  chips?: ChangeChip[];
}

/** A link from a reply to one of its changes in the editor (#180). */
export interface ChangeChip {
  markId: number;
  /** The edit's short label from the reply, when it had one. */
  label?: string;
  /** 1-based lines right after the change applied. */
  fromLine: number;
  toLine: number;
  removed: boolean;
}

/** The latest AI change: what Revert puts back. */
interface LastChange {
  messageId: number;
  before: string;
}

/**
 * The Create chat (#46, task brief C14–C16). The conversation lives only in this hook's memory: it
 * is never stored and is cleared by New, Open, Clear chat or a reload. Each turn sends the conversation
 * and the editor's current file through the local Streusel API to Anthropic (#57); the API keeps
 * nothing after the request. A reply's <edit> blocks change only the text they name (#171); a <file>
 * block, for a new or fully reworked file, streams into the editor. The editor is read-only meanwhile,
 * and either lands as one undo step; it never plays. The agent can look things up with read-only tools
 * (#54): sounds, saved files, the Strudel docs and example songs; each lookup shows an activity line.
 */
export function useChat({
  editor,
  getCode,
  catalog,
}: {
  editor: RefObject<EditorHandle | null>;
  getCode: () => string;
  /** The trusted sound catalogue, from the preview-only player (A10). */
  catalog: (signal?: AbortSignal) => Promise<readonly CatalogGroup[]>;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<GenerationFailure | null>(null);
  const [trimmed, setTrimmed] = useState(false);
  const [lastChange, setLastChange] = useState<LastChange | null>(null);
  /** The change marks still in the editor (#180); a chip whose mark is gone can't be used. */
  const [liveMarks, setLiveMarks] = useState<ReadonlySet<number>>(() => new Set());
  const abort = useRef<AbortController | null>(null);
  const run = useRef(0);
  const nextId = useRef(1);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const update = (id: number, patch: Partial<ChatMessage>) =>
    setMessages((list) => list.map((m) => (m.id === id ? { ...m, ...patch } : m)));

  const send = useCallback(
    async (text: string) => {
      const message = text.trim();
      if (!message || abort.current) return;
      const turns: ChatTurn[] = messagesRef.current
        .filter((m) => !m.stopped && !m.streaming)
        .map((m) =>
          m.role === 'user'
            ? { role: 'user', text: m.text }
            : {
                role: 'assistant',
                text: m.notApplied ? `${m.text}\n\n${NOT_APPLIED_MARK}`.trim() : m.text,
                changedFile: m.changedFile,
              },
        );
      const userId = nextId.current++;
      const replyId = nextId.current++;
      setMessages((list) => [
        ...list,
        { id: userId, role: 'user', text: message, changedFile: false },
        { id: replyId, role: 'assistant', text: '', changedFile: false, streaming: true },
      ]);
      setError(null);
      setBusy(true);
      const id = ++run.current;
      const alive = () => run.current === id;
      const controller = new AbortController();
      abort.current = controller;
      const before = getCode();
      let began = false;
      const begin = () => {
        if (began) return;
        editor.current?.beginAi();
        began = true;
      };

      const activity: Activity[] = [];
      const inputs = new Map<string, ToolInput>();
      const setActivity = (id: string, patch: Partial<Activity>) => {
        const i = activity.findIndex((a) => a.id === id);
        if (i >= 0) activity[i] = { ...activity[i]!, ...patch };
        update(replyId, { activity: [...activity] });
      };

      const onText = (full: string) => {
        if (!alive()) return;
        const reply = parseChatReply(full);
        update(replyId, { text: reply.message });
        if (reply.file) {
          begin();
          editor.current?.streamAi(reply.file.code);
        } else if (reply.edits) begin();
      };

      try {
        const result = await streamAgentTurn(
          { turns, message, currentCode: before },
          {
            executors: createExecutors({ catalog }),
            signal: controller.signal,
            currentFile: getCode,
            onEvent: (event) => {
              if (!alive()) return;
              if (event.type === 'text') onText(event.text);
              else if (event.type === 'lookup-start') {
                inputs.set(event.id, event.input);
                activity.push({
                  id: event.id,
                  tool: event.tool,
                  label: activityLabel(event.tool, event.input),
                  status: 'running',
                });
                update(replyId, { activity: [...activity] });
              } else if (event.type === 'lookup-done') setActivity(event.id, { status: 'done' });
              else {
                // Category only: never the input, name, query, path or result.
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
        const reply = parseChatReply(result.text);
        let code = reply.file?.code ?? '';
        let base = before;
        let changes: EditChange[] | undefined;
        let notApplied = false;
        if (reply.edits) {
          // Read-only since the first edit, so this is what the edits were checked against.
          base = getCode();
          const edits = reply.edits.complete ? reply.edits.list : [...reply.edits.list, null];
          const applied = applyEdits(base, edits);
          // All or nothing: edits after a cut-off are missing, so the ones before it don't apply either.
          notApplied = !applied.ok || result.truncated;
          if (applied.ok && !notApplied) ({ code, changes } = applied);
          if (!applied.ok)
            // Categories only: never the edits or the file.
            console.warn('[streusel] AI edits not applied', {
              kinds: applied.failures.map((f) => f.kind),
            });
        }
        const changed =
          began && !notApplied && code !== base && (changes !== undefined || code.trim() !== '');
        let chips: ChangeChip[] | undefined;
        if (changed) {
          const placed = editor.current?.commitAi(code, changes) ?? [];
          if (placed.length)
            chips = placed.map((p, i) => {
              const label = changes?.[i]?.label;
              return {
                markId: p.id,
                fromLine: p.fromLine,
                toLine: p.toLine,
                removed: p.removed,
                ...(label ? { label } : {}),
              };
            });
          setLastChange({ messageId: replyId, before: base });
        } else if (began) {
          editor.current?.cancelAi();
        }
        update(replyId, {
          ...(chips ? { chips } : {}),
          text: reply.message,
          changedFile: changed,
          streaming: false,
          truncated: result.truncated,
          notApplied,
        });
        setTrimmed(result.trimmed);
      } catch (e) {
        if (!alive()) return;
        if (began) editor.current?.cancelAi();
        const kind = e instanceof GenerationError ? e.kind : 'api';
        if (kind === 'aborted') {
          update(replyId, { streaming: false, stopped: true });
        } else {
          // The failed turn's question stays; its reply is dropped. The file is unchanged.
          setMessages((list) => list.filter((m) => m.id !== replyId));
          // Category only: never the message, reply, code or response body.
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
    [editor, getCode, catalog],
  );

  const stop = useCallback(() => abort.current?.abort(), []);

  /** Puts the file back to before the latest AI change, as its own undo step. */
  const revert = useCallback(() => {
    if (!lastChange || editor.current?.editedSinceLastAi()) return;
    editor.current?.replace(lastChange.before);
    setLastChange(null);
  }, [editor, lastChange]);

  /** Ends the conversation: stops a reply in progress (its partial change is undone) and forgets it. */
  const clear = useCallback(() => {
    run.current++;
    if (abort.current) {
      abort.current.abort();
      abort.current = null;
      editor.current?.cancelAi();
    }
    editor.current?.clearMarks();
    setMessages([]);
    setBusy(false);
    setError(null);
    setTrimmed(false);
    setLastChange(null);
  }, [editor]);

  const onMarksChange = useCallback((ids: readonly number[]) => setLiveMarks(new Set(ids)), []);

  /** Chips are live only on the latest change's reply, and only while their mark is in the file. */
  const latestChipsId = [...messages].reverse().find((m) => m.chips?.length)?.id;
  const chipLive = (messageId: number, chip: ChangeChip) =>
    messageId === latestChipsId && liveMarks.has(chip.markId);
  const isLatestChips = (messageId: number) => messageId === latestChipsId;
  const goToChange = useCallback(
    (chip: ChangeChip) => editor.current?.goToMark(chip.markId) ?? false,
    [editor],
  );

  /** Revert is offered only for the latest AI change, and only until the user edits by hand. */
  const canRevert = (messageId: number) =>
    !busy && lastChange?.messageId === messageId && !editor.current?.editedSinceLastAi();

  return {
    messages,
    busy,
    error,
    trimmed,
    send,
    stop,
    revert,
    clear,
    canRevert,
    onMarksChange,
    chipLive,
    isLatestChips,
    goToChange,
  };
}

export type Chat = ReturnType<typeof useChat>;
