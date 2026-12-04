import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type MutableRefObject,
} from 'react';
import { getAiStatus } from '../../../api/ai';
import { Alert } from '../../../components/ui/alert';
import { Button } from '../../../components/ui/button';
import { cn } from '../../../lib/utils';
import { PlayerFrame } from '../../player/PlayerFrame';
import { usePlayer } from '../../player/usePlayer';
import { classify, GENERATION_MESSAGES } from '../generate';
import { ChatText } from './ChatText';
import { TeachingExampleCard } from './TeachingExampleCard';
import type { Chat } from './useChat';
import { useFollowBottom } from './useFollowBottom';

type AiStatus = 'checking' | 'ready' | 'not_configured' | 'unavailable';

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
      (error: unknown) => {
        if (!live) return;
        console.warn('[streusel] AI status check failed', { kind: classify(error) });
        setStatus('unavailable');
      },
    );
    return () => {
      live = false;
      if (checked.current === attempt) checked.current = -1;
    };
  }, [active, attempt]);
  return { status, retry: useCallback(() => setAttempt((value) => value + 1), []) };
}

const INTRO =
  'Chat is an educational playground: ask about your track, music theory, or how to make a change yourself.';

/** Educational chat plus one opaque-origin sandbox player shared by all teaching examples. */
export function ChatTab({
  chat,
  active,
  beforeExamplePlay,
  stopRef,
}: {
  chat: Chat;
  active: boolean;
  /** Stops the track and panel previews before generated code is evaluated. */
  beforeExamplePlay: () => void;
  /** Lets track and panel playback stop this player first. */
  stopRef: MutableRefObject<(() => void) | null>;
}) {
  const { status, retry } = useAiStatus(active);
  const [draft, setDraft] = useState('');
  const [loops, setLoops] = useState<ReadonlySet<string>>(() => new Set());
  const player = usePlayer();
  const { messages, busy, error, trimmed } = chat;
  const thread = useFollowBottom(chat);
  const ready = status === 'ready';
  const examples = messages.flatMap((message) => message.examples ?? []);

  useEffect(() => {
    stopRef.current = player.stopAudition;
    return () => {
      stopRef.current = null;
    };
  }, [player.stopAudition, stopRef]);
  useEffect(() => {
    if (!active || examples.length === 0) player.stopAudition();
  }, [active, examples.length, player.stopAudition]);

  const send = (event?: FormEvent) => {
    event?.preventDefault();
    if (!draft.trim() || busy || !ready) return;
    void chat.send(draft);
    setDraft('');
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send();
    }
  };
  const clear = () => {
    player.stopAudition();
    setLoops(new Set());
    chat.clear();
  };
  const setLoop = (exampleId: string, on: boolean) => {
    setLoops((current) => {
      const next = new Set(current);
      if (on) next.add(exampleId);
      else next.delete(exampleId);
      return next;
    });
    if (player.audition?.key === exampleId) player.setAuditionLoop(on);
  };

  if (status === 'checking')
    return (
      <p className="text-sm text-muted-foreground" role="status">
        Checking whether AI is set up…
      </p>
    );

  if (status === 'not_configured' || status === 'unavailable') {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">{INTRO}</p>
        <Alert>
          {status === 'not_configured' ? (
            <>
              AI isn’t set up on this Streusel server. Set <code>ANTHROPIC_API_KEY</code> in the
              server environment, then restart Streusel. The key stays on the server.
            </>
          ) : (
            'Couldn’t check whether AI is set up on the Streusel server.'
          )}
        </Alert>
        <Button size="sm" variant="outline" onClick={retry}>
          {status === 'not_configured' ? 'Check again' : 'Try again'}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          Your messages and complete current file go through your Streusel server to Anthropic.
          Streusel saves none of it.
        </span>
        <Button
          size="sm"
          variant="ghost"
          onClick={clear}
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
          <div className="space-y-2 text-sm text-muted-foreground">
            <p>{INTRO}</p>
            <p>
              Try “How can I increase tension before the drop?” or “Explain how this bassline
              relates to the chords.” The tutor uses this track’s material, explains what to listen
              for, and may offer editable examples to play here. It never edits your file or gives a
              ready-made replacement.
            </p>
          </div>
        ) : (
          <ol aria-label="Conversation" role="log" aria-live="polite" className="space-y-3">
            {messages.map((message) => (
              <li
                key={message.id}
                className={cn(
                  'rounded-md px-3 py-2 text-sm break-words',
                  message.role === 'user'
                    ? 'ml-6 bg-muted whitespace-pre-wrap'
                    : 'mr-6 border border-border',
                )}
              >
                <span className="sr-only">{message.role === 'user' ? 'You: ' : 'AI tutor: '}</span>
                {message.activity && message.activity.length > 0 && (
                  <ul
                    aria-label="Lookups"
                    className="mb-1 space-y-0.5 text-xs text-muted-foreground"
                  >
                    {message.activity.map((activity) => (
                      <li
                        key={activity.id}
                        data-status={activity.status}
                        className={cn(activity.status === 'failed' && 'text-destructive')}
                      >
                        {activity.label}
                        {activity.status === 'running' && '…'}
                      </li>
                    ))}
                  </ul>
                )}
                {message.text ? (
                  message.role === 'assistant' ? (
                    <ChatText text={message.text} />
                  ) : (
                    message.text
                  )
                ) : message.streaming ? (
                  <span className="text-muted-foreground">Thinking…</span>
                ) : null}
                {message.examples?.map((example) => {
                  const activeExample = player.audition?.key === example.id;
                  return (
                    <TeachingExampleCard
                      key={example.id}
                      example={example}
                      code={example.code}
                      active={activeExample && player.audition?.mode !== 'starting'}
                      starting={activeExample && player.audition?.mode === 'starting'}
                      loop={loops.has(example.id)}
                      disabled={player.status.kind === 'loading'}
                      error={
                        player.auditionError?.key === example.id
                          ? player.auditionError.message
                          : undefined
                      }
                      onCodeChange={(code) => chat.updateExample(message.id, example.id, code)}
                      onPlay={() => {
                        beforeExamplePlay();
                        player.playAudition({
                          key: example.id,
                          name: example.title,
                          code: example.code,
                          cycles: example.cycles,
                          loop: loops.has(example.id),
                        });
                      }}
                      onStop={player.stopAudition}
                      onLoopChange={(on) => setLoop(example.id, on)}
                    />
                  );
                })}
                {message.stopped && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Stopped. Your track is unchanged.
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
        {error && <Alert>{GENERATION_MESSAGES[error]}</Alert>}
        {examples.length > 0 && (
          <PlayerFrame
            frameRef={player.frameRef}
            title="Chat teaching example player"
            blocked={player.status.kind === 'audio_blocked'}
            spacing={player.status.kind === 'audio_blocked' ? 'my-2' : ''}
          />
        )}
      </div>

      <form onSubmit={send} className="shrink-0 space-y-2">
        <label htmlFor="chat-message" className="sr-only">
          Message
        </label>
        <textarea
          id="chat-message"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          rows={3}
          placeholder="Ask about the theory or how to apply an idea to this track…"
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
