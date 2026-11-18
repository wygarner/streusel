import { useEffect, useRef, useState } from 'react';
import { Alert } from '../../components/ui/alert';
import { Button } from '../../components/ui/button';
import { Card, CardTitle } from '../../components/ui/card';
import { cn } from '../../lib/utils';
import { usePlayer } from '../player/usePlayer';
import { CodeEditor } from './CodeEditor';

export const DOWNLOAD_NAME = 'streusel-pattern.js';

/** The editor, export (copy / download only: no share links) and the sandboxed player. */
export function PatternPanel({
  code,
  onCodeChange,
  active = true,
  children,
}: {
  code: string;
  onCodeChange: (code: string) => void;
  /**
   * False while the user is on another page. The panel stays mounted (the player keeps its samples),
   * but playback stops when the user leaves, so no audio plays without controls on screen.
   */
  active?: boolean;
  /** Extra controls above the editor (AI generation, #8). */
  children?: React.ReactNode;
}) {
  const { frameRef, status, play, stop } = usePlayer();
  const [notice, setNotice] = useState<string | null>(null);
  const empty = code.trim().length === 0;

  // Stop only on leaving (active → inactive), not on mount: a page loaded elsewhere has nothing playing.
  const wasActive = useRef(active);
  useEffect(() => {
    if (wasActive.current && !active) stop();
    wasActive.current = active;
  }, [active, stop]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setNotice('Copied to the clipboard.');
    } catch {
      setNotice('Couldn’t copy. Select the code and copy it by hand.');
    }
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = DOWNLOAD_NAME;
    a.click();
    URL.revokeObjectURL(url);
  };

  const statusText: Record<typeof status.kind, string> = {
    loading: 'Loading the player…',
    ready: 'Ready',
    starting: 'Starting…',
    playing: 'Playing',
    audio_blocked: 'Your browser needs a click inside the player to start audio.',
    error: 'The pattern has an error.',
  };

  return (
    <Card aria-labelledby="pattern-title">
      <CardTitle id="pattern-title">Pattern</CardTitle>
      {children}
      <CodeEditor value={code} onChange={onCodeChange} label="Strudel pattern code" />

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          onClick={() => play(code)}
          disabled={empty || status.kind === 'loading' || status.kind === 'starting'}
        >
          {status.kind === 'playing' ? 'Update' : 'Play'}
        </Button>
        <Button variant="outline" onClick={stop} disabled={status.kind === 'loading'}>
          Stop
        </Button>
        <span className="mx-1 h-6 w-px bg-border" aria-hidden />
        <Button variant="outline" onClick={() => void copy()} disabled={empty}>
          Copy
        </Button>
        <Button variant="outline" onClick={download} disabled={empty}>
          Download .js
        </Button>
        <span className="ml-auto text-sm text-muted-foreground" role="status">
          {notice ?? statusText[status.kind]}
        </span>
      </div>

      {status.kind === 'error' && (
        <Alert className="mt-3 font-mono text-xs whitespace-pre-wrap">{status.message}</Alert>
      )}

      {/*
        The player: opaque origin (no allow-same-origin), so pattern code can't reach this page,
        its storage or its keys. Hidden unless the browser needs a click inside it to start audio.
      */}
      <iframe
        ref={frameRef}
        src="/player.html"
        title="Pattern player"
        sandbox="allow-scripts"
        allow="autoplay"
        className={cn(
          'mt-3 w-full rounded-md border-0',
          status.kind === 'audio_blocked' ? 'h-12' : 'pointer-events-none h-0',
        )}
      />
    </Card>
  );
}
