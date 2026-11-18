import { useRef, useState, type FormEvent } from 'react';
import { Alert } from '../../components/ui/alert';
import { Button } from '../../components/ui/button';
import { Card, CardTitle } from '../../components/ui/card';
import { cn } from '../../lib/utils';
import { FAILURE_MESSAGES, STAGES } from './messages';
import type { ConversionState } from './useConversion';

export function ConvertPanel({
  state,
  onStart,
  onReset,
}: {
  state: ConversionState;
  onStart: (file: Blob) => void;
  onReset: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  // Only whether a file is chosen. The File itself (and its name) never enters React state.
  const [hasFile, setHasFile] = useState(false);
  const running = state.phase === 'running';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const file = input.current?.files?.[0];
    if (!file || running) return;
    if (input.current) input.current.value = '';
    setHasFile(false);
    onStart(file);
  };

  return (
    <Card aria-labelledby="convert-title">
      <CardTitle id="convert-title">Convert audio</CardTitle>
      <p className="mb-4 text-sm text-muted-foreground">
        Use a track you have the rights to. It’s deleted from the server as soon as conversion
        finishes.
      </p>
      <form onSubmit={submit} className="flex flex-wrap items-center gap-3">
        <label className="sr-only" htmlFor="audio-file">
          Audio file
        </label>
        <input
          ref={input}
          id="audio-file"
          type="file"
          accept="audio/*,.wav,.mp3,.flac,.ogg"
          disabled={running}
          onChange={(e) => setHasFile((e.target.files?.length ?? 0) > 0)}
          className="min-w-0 flex-1 text-sm file:mr-3 file:rounded-md file:border file:border-border file:bg-muted file:px-3 file:py-1.5 file:text-sm"
        />
        <Button type="submit" disabled={!hasFile || running}>
          Convert
        </Button>
      </form>

      {state.phase === 'running' && (
        <ol className="mt-5 space-y-1.5 text-sm" aria-label="Conversion progress">
          {STAGES.map(({ stage, label }, i) => {
            const current = STAGES.findIndex((s) => s.stage === state.stage);
            const status = i < current ? 'done' : i === current ? 'current' : 'todo';
            return (
              <li
                key={stage}
                aria-current={status === 'current' ? 'step' : undefined}
                className={cn(
                  'flex items-center gap-2',
                  status === 'todo' && 'text-muted-foreground',
                  status === 'current' && 'font-medium',
                )}
              >
                <span aria-hidden className="w-4 text-center">
                  {status === 'done' ? '✓' : status === 'current' ? '…' : '·'}
                </span>
                {label}
              </li>
            );
          })}
          {state.reconnecting && (
            <li className="pt-1 text-muted-foreground" role="status">
              Lost contact with the server. Reconnecting…
            </li>
          )}
        </ol>
      )}

      {state.phase === 'failed' && (
        <Alert className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <span>{FAILURE_MESSAGES[state.code]}</span>
          <Button size="sm" variant="outline" onClick={onReset}>
            Convert another file
          </Button>
        </Alert>
      )}

      {state.phase === 'ready' && (
        <p className="mt-5 text-sm" role="status">
          Done. Your pattern is in the editor below.
        </p>
      )}
    </Card>
  );
}
