import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { getAiStatus } from '../../../api/ai';
import { Alert } from '../../../components/ui/alert';
import { Button } from '../../../components/ui/button';
import { cn } from '../../../lib/utils';
import { classify, GENERATION_MESSAGES } from '../generate';
import { ChatText } from './ChatText';
import type { ChangeChip, Chat } from './useChat';
import { useFollowBottom } from './useFollowBottom';

type AiStatus = 'checking' | 'ready' | 'not_configured' | 'unavailable';

/** "L12–14", "L27": where a change landed, as lines right after it applied. */
export function chipLines(chip: ChangeChip): string {
  return chip.toLine > chip.fromLine ? `L${chip.fromLine}–${chip.toLine}` : `L${chip.fromLine}`;
}

const chipText = (chip: ChangeChip) =>
  [chipLines(chip), chip.label, chip.removed ? 'removed' : ''].filter(Boolean).join(' · ');

/**
 * One chip per change in the reply (#180). On the latest change, a chip jumps to its mark in the editor;
 * once the mark is gone (the user edited there) it shows as unavailable and never guesses a place.
 * Older replies list their changes as plain text.
 */
function ChangeChips({
  chips,
  latest,
  live,
  onGo,
}: {
  chips: ChangeChip[];
  latest: boolean;
  live: (chip: ChangeChip) => boolean;
  onGo: (chip: ChangeChip) => void;
}) {
  if (!latest)
    return (
      <p className="mt-2 font-mono text-xs text-muted-foreground">
        {chips.map(chipText).join(', ')}
      </p>
    );
  return (
    <ul aria-label="Changes in the file" className="mt-2 flex flex-wrap gap-1.5">
      {chips.map((chip) => {
        const ok = live(chip);
        return (
          <li key={chip.markId}>
            <button
              type="button"
              disabled={!ok}
              onClick={() => onGo(chip)}
              title={ok ? 'Show this change in the editor' : 'No longer in the file'}
              aria-label={`${ok ? 'Show change' : 'Change no longer in the file'}: ${chipText(chip)}`}
              className={cn(
                'rounded-full border px-2 py-0.5 font-mono text-xs',
                'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                ok
                  ? 'border-[var(--ai-change)] text-foreground hover:bg-muted'
                  : 'cursor-not-allowed border-border text-muted-foreground line-through',
              )}
            >
              {chipText(chip)}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Whether the local server has an Anthropic key (#57). The browser never sees the key itself. Checked
 * once Create is showing, not while another page is (Sounds makes no API calls), and again when the
 * user asks (after setting the key and restarting, or after a failed check).
 */
function useAiStatus(active: boolean) {
  const [status, setStatus] = useState<AiStatus>('checking');
  const [attempt, setAttempt] = useState(0);
  const checked = useRef(-1);
  useEffect(() => {
    if (!active || checked.current === attempt) return;
    checked.current = attempt;
    let live = true;
    setStatus('checking');
    getAiStatus().then(
      ({ configured }) => live && setStatus(configured ? 'ready' : 'not_configured'),
      (e: unknown) => {
        if (!live) return;
        // Category only.
        console.warn('[streusel] AI status check failed', { kind: classify(e) });
        setStatus('unavailable');
      },
    );
    return () => {
      live = false;
      // An unfinished check runs again next time.
      if (checked.current === attempt) checked.current = -1;
    };
  }, [active, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { status, retry };
}

const INTRO =
  'Chat with an AI agent that edits this file: ask for a new track, a change, or an explanation.';

/**
 * The Chat tab (#46): a conversation with an AI agent that edits the current file. Uses the Anthropic
 * key configured on the local Streusel server (#57); the conversation is kept only while the app is open.
 */
export function ChatTab({
  chat,
  active,
}: {
  chat: Chat;
  /** Create is the page showing. */
  active: boolean;
}) {
  const { status, retry } = useAiStatus(active);
  const [draft, setDraft] = useState('');
  const { messages, busy, error, trimmed } = chat;
  const thread = useFollowBottom(chat);
  const ready = status === 'ready';

  const send = (e?: FormEvent) => {
    e?.preventDefault();
    if (!draft.trim() || busy || !ready) return;
    void chat.send(draft);
    setDraft('');
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  if (status === 'checking') {
    return (
      <p className="text-sm text-muted-foreground" role="status">
        Checking whether AI is set up…
      </p>
    );
  }

  if (status === 'not_configured') {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">{INTRO}</p>
        <Alert>
          AI isn’t set up on this Streusel server. To use Chat, set <code>ANTHROPIC_API_KEY</code>{' '}
          in the server’s environment, then restart Streusel. The key stays on the server.
        </Alert>
        <Button size="sm" variant="outline" onClick={retry}>
          Check again
        </Button>
      </div>
    );
  }

  if (status === 'unavailable') {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">{INTRO}</p>
        <Alert>Couldn’t check whether AI is set up on the Streusel server.</Alert>
        <Button size="sm" variant="outline" onClick={retry}>
          Try again
        </Button>
      </div>
    );
  }

  return (
    // Only the thread scrolls. In a very short panel it keeps a minimum height and the tab scrolls too.
    <div className="flex h-full flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          Messages and this file go through your Streusel server to Anthropic. Streusel saves none
          of it.
        </span>
        <Button
          size="sm"
          variant="ghost"
          onClick={chat.clear}
          disabled={messages.length === 0 && !error}
        >
          Clear chat
        </Button>
      </div>

      <div
        {...thread}
        role="group"
        aria-label="Chat thread"
        tabIndex={0}
        className="relative min-h-24 flex-1 space-y-3 overflow-y-auto focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        {trimmed && (
          <p className="text-xs text-muted-foreground" role="status">
            Older messages are no longer sent to the AI. Clear the chat to start fresh.
          </p>
        )}

        {messages.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Ask for something, like “add an open hi-hat on the off-beats”, “use the bassline from my
            track Night drive” or “what does .jux do?”. The AI can look up sounds, your saved
            tracks, the Strudel docs and example songs, but never changes them. Changes go straight
            into the file, and you can undo them. Nothing plays until you press Play.
          </p>
        ) : (
          <ol aria-label="Conversation" role="log" aria-live="polite" className="space-y-3">
            {messages.map((m) => (
              <li
                key={m.id}
                className={cn(
                  'rounded-md px-3 py-2 text-sm break-words',
                  m.role === 'user'
                    ? 'ml-6 bg-muted whitespace-pre-wrap'
                    : 'mr-6 border border-border',
                )}
              >
                <span className="sr-only">{m.role === 'user' ? 'You: ' : 'AI: '}</span>
                {m.activity && m.activity.length > 0 && (
                  <ul
                    aria-label="Lookups"
                    className="mb-1 space-y-0.5 text-xs text-muted-foreground"
                  >
                    {m.activity.map((a) => (
                      <li
                        key={a.id}
                        data-status={a.status}
                        className={cn(a.status === 'failed' && 'text-destructive')}
                      >
                        {a.label}
                        {a.status === 'running' && '…'}
                      </li>
                    ))}
                  </ul>
                )}
                {m.text ? (
                  m.role === 'assistant' ? (
                    <ChatText text={m.text} />
                  ) : (
                    m.text
                  )
                ) : m.streaming ? (
                  <span className="text-muted-foreground">Writing…</span>
                ) : null}
                {m.chips && m.chips.length > 0 && (
                  <ChangeChips
                    chips={m.chips}
                    latest={chat.isLatestChips(m.id)}
                    live={(chip) => chat.chipLive(m.id, chip)}
                    onGo={chat.goToChange}
                  />
                )}
                {m.changedFile && (
                  <p className="mt-1 text-xs font-medium text-muted-foreground">Changed the file</p>
                )}
                {m.notApplied && (
                  <p className="mt-1 text-xs text-destructive">
                    {m.truncated
                      ? 'The reply was cut off, so its change wasn’t made. The file is unchanged.'
                      : 'The change didn’t match the file, so it wasn’t made. The file is unchanged. Try asking again.'}
                  </p>
                )}
                {m.truncated && !m.notApplied && (
                  <p className="mt-1 text-xs text-destructive">
                    The reply was cut off. Check the end of the file.
                  </p>
                )}
                {m.stopped && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Stopped. The file is unchanged.
                  </p>
                )}
                {chat.canRevert(m.id) && (
                  <Button size="sm" variant="outline" className="mt-2" onClick={chat.revert}>
                    Revert this change
                  </Button>
                )}
              </li>
            ))}
          </ol>
        )}

        {error && <Alert>{GENERATION_MESSAGES[error]}</Alert>}
      </div>

      <form onSubmit={send} className="shrink-0 space-y-2">
        <label htmlFor="chat-message" className="sr-only">
          Message
        </label>
        <textarea
          id="chat-message"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          rows={3}
          placeholder="Ask the AI to change this file…"
          className="w-full resize-y rounded-md border border-border bg-card px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        />
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            Enter to send · Shift+Enter for a new line
          </span>
          {busy ? (
            <Button type="button" size="sm" variant="outline" onClick={chat.stop}>
              Stop reply
            </Button>
          ) : (
            <Button type="submit" size="sm" disabled={!draft.trim()}>
              Send
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
