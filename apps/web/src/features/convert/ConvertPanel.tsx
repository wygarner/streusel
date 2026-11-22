import { useRef, useState, type FormEvent } from 'react';
import { FETCH_MODELS_COMMAND } from '@streusel/shared';
import { Alert } from '../../components/ui/alert';
import { Button } from '../../components/ui/button';
import { Card, CardTitle } from '../../components/ui/card';
import { downloadCode } from '../../lib/download';
import { cn } from '../../lib/utils';
import { FAILURE_MESSAGES, STAGES } from './messages';
import type { ConversionAvailability, ConversionState } from './useConversion';

/**
 * Audio to Strudel, on Imports (#40). A finished conversion is saved to Imports automatically. If the
 * save fails, the code is still offered: open it in Create, download it, or retry the save.
 */
export function ConvertPanel({
  state,
  availability,
  onCheckAvailability,
  onStart,
  onReset,
  onRetrySave,
  onOpenSaved,
  onOpenUnsaved,
}: {
  state: ConversionState;
  availability: ConversionAvailability;
  onCheckAvailability: () => void;
  onStart: (file: Blob) => void;
  onReset: () => void;
  onRetrySave: () => void;
  /** Opens the just-saved import in Create (as a copy). */
  onOpenSaved: (name: string) => void;
  /** Opens code whose save failed in Create. */
  onOpenUnsaved: (source: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  // Only whether a file is chosen. The File itself (and its name) never enters React state.
  const [hasFile, setHasFile] = useState(false);
  const running = state.phase === 'running';
  const busy = running || state.phase === 'save_failed';
  const unavailable = availability !== 'ready';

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
          disabled={busy || unavailable}
          onChange={(e) => setHasFile((e.target.files?.length ?? 0) > 0)}
          className="min-w-0 flex-1 text-sm file:mr-3 file:rounded-md file:border file:border-border file:bg-muted file:px-3 file:py-1.5 file:text-sm"
        />
        <Button type="submit" disabled={!hasFile || busy || unavailable}>
          Convert
        </Button>
      </form>

      {availability === 'checking' && (
        <p className="mt-4 text-sm text-muted-foreground" role="status">
          Checking conversion setup…
        </p>
      )}
      {availability === 'disabled' && (
        <Alert className="mt-5">Conversion is turned off on this server right now.</Alert>
      )}
      {availability === 'not_set_up' && (
        <Alert className="mt-5 space-y-3">
          <p>Conversion needs a one-time model setup before it can accept audio.</p>
          <code className="block break-all text-xs">{FETCH_MODELS_COMMAND}</code>
          <Button size="sm" variant="outline" onClick={onCheckAvailability}>
            Check again
          </Button>
        </Alert>
      )}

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

      {state.phase === 'saved' && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm" role="status">
            {state.track ? (
              <>
                Saved to Imports as <strong className="break-words">{state.track.name}</strong>.
              </>
            ) : (
              'This conversion is already saved in Imports.'
            )}
          </p>
          <div className="flex gap-2">
            {state.track && (
              <Button size="sm" onClick={() => onOpenSaved(state.track!.name)}>
                Open in Create
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={onReset}>
              Convert another file
            </Button>
          </div>
        </div>
      )}

      {state.phase === 'save_failed' && (
        <Alert className="mt-5 space-y-3">
          <p>
            Your audio was converted, but it couldn’t be saved to Imports.{' '}
            {FAILURE_MESSAGES[state.code]} You can still open or download the pattern.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={onRetrySave}>
              Retry save
            </Button>
            <Button size="sm" variant="outline" onClick={() => onOpenUnsaved(state.source)}>
              Open in Create
            </Button>
            <Button size="sm" variant="outline" onClick={() => downloadCode(state.source)}>
              Download .js
            </Button>
            <Button size="sm" variant="ghost" onClick={onReset}>
              Discard
            </Button>
          </div>
        </Alert>
      )}
    </Card>
  );
}
