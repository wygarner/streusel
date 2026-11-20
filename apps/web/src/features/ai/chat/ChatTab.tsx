import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { Alert } from '../../../components/ui/alert';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { cn } from '../../../lib/utils';
import { GENERATION_MESSAGES } from '../generate';
import { keyStore } from '../keyStore';
import type { Chat } from './useChat';

/** Adds the user's Anthropic key to this browser only. */
function KeyForm({ onSaved }: { onSaved: () => void }) {
  const [draft, setDraft] = useState('');
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    keyStore.set(draft);
    setDraft('');
    onSaved();
  };
  return (
    <form onSubmit={save} className="space-y-2">
      <label htmlFor="anthropic-key" className="block text-sm font-medium">
        Anthropic API key
      </label>
      <div className="flex gap-2">
        <Input
          id="anthropic-key"
          type="password"
          autoComplete="off"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="sk-ant-…"
        />
        <Button type="submit" size="sm" className="h-9" disabled={!draft.trim()}>
          Save key
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Stored only in this browser and sent only to Anthropic. Streusel’s server never sees it,
        your messages, or the replies.
      </p>
    </form>
  );
}

/**
 * The Chat tab (#46): a conversation with an AI agent that edits the current file. Needs the user's
 * own Anthropic key; the conversation is kept only while the app is open.
 */
export function ChatTab({ chat }: { chat: Chat }) {
  const [hasKey, setHasKey] = useState(keyStore.has);
  const [draft, setDraft] = useState('');
  const { messages, busy, error, trimmed } = chat;

  const send = (e?: FormEvent) => {
    e?.preventDefault();
    if (!draft.trim() || busy || !hasKey) return;
    void chat.send(draft);
    setDraft('');
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  if (!hasKey) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Chat with an AI agent that edits this file: ask for a new track, a change, or an
          explanation. Add your own Anthropic API key to start.
        </p>
        <KeyForm onSaved={() => setHasKey(true)} />
      </div>
    );
  }

  return (
    <div className="flex min-h-full flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>Your key is saved in this browser and sent only to Anthropic.</span>
        <div className="flex gap-1">
          <Button
            size="sm"
            variant="ghost"
            onClick={chat.clear}
            disabled={messages.length === 0 && !error}
          >
            Clear chat
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              chat.clear();
              keyStore.clear();
              setHasKey(false);
            }}
          >
            Clear key
          </Button>
        </div>
      </div>

      {trimmed && (
        <p className="text-xs text-muted-foreground" role="status">
          Older messages are no longer sent to the AI. Clear the chat to start fresh.
        </p>
      )}

      {messages.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Ask for something, like “add an open hi-hat on the off-beats” or “what tempo is this?”.
          Changes go straight into the file, and you can undo them. Nothing plays until you press
          Play.
        </p>
      ) : (
        <ol aria-label="Conversation" role="log" aria-live="polite" className="space-y-3">
          {messages.map((m) => (
            <li
              key={m.id}
              className={cn(
                'rounded-md px-3 py-2 text-sm whitespace-pre-wrap break-words',
                m.role === 'user' ? 'ml-6 bg-muted' : 'mr-6 border border-border',
              )}
            >
              <span className="sr-only">{m.role === 'user' ? 'You: ' : 'AI: '}</span>
              {m.text ||
                (m.streaming ? <span className="text-muted-foreground">Writing…</span> : null)}
              {m.changedFile && (
                <p className="mt-1 text-xs font-medium text-muted-foreground">Changed the file</p>
              )}
              {m.truncated && (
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

      <form onSubmit={send} className="sticky bottom-0 mt-auto space-y-2 bg-card pt-2">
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
