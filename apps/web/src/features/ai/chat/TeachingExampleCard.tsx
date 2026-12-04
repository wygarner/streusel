import { Button } from '../../../components/ui/button';
import { ChatText } from './ChatText';
import type { ChatExample } from './useChat';

export function TeachingExampleCard({
  example,
  code,
  active,
  starting,
  loop,
  disabled,
  error,
  onCodeChange,
  onPlay,
  onStop,
  onLoopChange,
}: {
  example: ChatExample;
  code: string;
  active: boolean;
  starting: boolean;
  loop: boolean;
  disabled: boolean;
  error?: string;
  onCodeChange: (code: string) => void;
  onPlay: () => void;
  onStop: () => void;
  onLoopChange: (loop: boolean) => void;
}) {
  const codeId = `${example.id}-code`;
  return (
    <section
      className="mt-3 space-y-3 rounded-md border border-border bg-card p-3"
      aria-labelledby={`${example.id}-title`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 id={`${example.id}-title`} className="font-medium">
            {example.title}
          </h3>
          <p className="text-xs text-muted-foreground">
            Teaching example · {example.cycles} {example.cycles === 1 ? 'cycle' : 'cycles'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs">
            <input
              type="checkbox"
              checked={loop}
              onChange={(event) => onLoopChange(event.target.checked)}
              aria-label={`Loop ${example.title}`}
            />
            Loop
          </label>
          {active || starting ? (
            <Button type="button" size="sm" variant="outline" onClick={onStop}>
              Stop
            </Button>
          ) : (
            <Button type="button" size="sm" onClick={onPlay} disabled={disabled || !code.trim()}>
              Play
            </Button>
          )}
        </div>
      </div>

      <div>
        <label htmlFor={codeId} className="mb-1 block text-xs font-medium">
          Editable example
        </label>
        <textarea
          id={codeId}
          value={code}
          onChange={(event) => onCodeChange(event.target.value)}
          rows={Math.min(12, Math.max(4, code.split('\n').length))}
          spellCheck={false}
          className="w-full resize-y rounded-md border border-border bg-muted px-2 py-1.5 font-mono text-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        />
        <p className="mt-1 text-xs text-muted-foreground">
          Experiment here, then make your own change in the track when you understand the idea.
        </p>
      </div>

      <div className="space-y-2 text-sm">
        <div>
          <h4 className="text-xs font-medium text-muted-foreground">How it works</h4>
          <ChatText text={example.explanation} />
        </div>
        <div>
          <h4 className="text-xs font-medium text-muted-foreground">Listen for</h4>
          <ChatText text={example.listen} />
        </div>
        <div>
          <h4 className="text-xs font-medium text-muted-foreground">Try it yourself</h4>
          <ChatText text={example.practice} />
        </div>
      </div>

      {starting && (
        <p className="text-xs text-muted-foreground" role="status">
          Starting example…
        </p>
      )}
      {active && (
        <p className="text-xs text-muted-foreground" role="status">
          Playing {loop ? 'on loop' : 'once'}.
        </p>
      )}
      {error && (
        <p className="font-mono text-xs text-destructive" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
