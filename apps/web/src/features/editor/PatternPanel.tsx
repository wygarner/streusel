import {
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
  type Ref,
} from 'react';
import { Alert } from '../../components/ui/alert';
import { Button } from '../../components/ui/button';
import { downloadCode } from '../../lib/download';
import { PlayerFrame } from '../player/PlayerFrame';
import { usePlayer } from '../player/usePlayer';
import { CodeEditor, type EditorHandle } from './CodeEditor';

export { DOWNLOAD_NAME } from '../../lib/download';

/**
 * Create's editor pane (#46): one toolbar with every Create control, the editor filling the rest, and
 * the sandboxed player below it. The player is hidden unless audio needs a click or the playing code
 * draws a Strudel visual, which it draws inside its own frame (#68). Export is copy and download only.
 */
export function PatternPanel({
  code,
  onCodeChange,
  active = true,
  trackActions,
  leading,
  trailing,
  editorRef,
  resetKey,
  onSelectionChange,
  onPlay,
  stopRef,
}: {
  code: string;
  onCodeChange: (code: string) => void;
  /**
   * False while the user is on another page. The pane stays mounted (the player keeps its samples),
   * but playback stops when the user leaves, so no audio plays without controls on screen.
   */
  active?: boolean;
  /** Track actions (Save, New) shown before Copy and Download (saved tracks, #40). */
  trackActions?: ReactNode;
  /** Shown first in the toolbar: the current track's name and state. */
  leading?: ReactNode;
  /** Shown last in the toolbar: Save as pattern and the side-panel toggle. */
  trailing?: ReactNode;
  editorRef?: Ref<EditorHandle>;
  resetKey?: number;
  onSelectionChange?: (hasSelection: boolean) => void;
  /** Called before Play, so other playback (a sound preview) can stop: one sound at a time. */
  onPlay?: () => void;
  /** Filled with this player's stop, so a sound preview can stop it. */
  stopRef?: MutableRefObject<(() => void) | null>;
}) {
  const { frameRef, status, play, stop, visual, sliders, setSlider, subscribeHighlights } =
    usePlayer();
  const [notice, setNotice] = useState<string | null>(null);
  const empty = code.trim().length === 0;
  useEffect(() => {
    if (stopRef) stopRef.current = stop;
  }, [stopRef, stop]);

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

  const statusText: Record<typeof status.kind, string> = {
    loading: 'Loading the player…',
    ready: 'Ready',
    starting: 'Starting…',
    playing: 'Playing',
    audio_blocked: 'Your browser needs a click inside the player to start audio.',
    error: 'The pattern has an error.',
  };

  return (
    <section aria-label="Editor" className="flex h-full min-h-0 min-w-0 flex-col">
      <div
        role="toolbar"
        aria-label="Track"
        className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-3 py-2"
      >
        {leading}
        <Button
          size="sm"
          onClick={() => {
            onPlay?.();
            play(code);
          }}
          disabled={empty || status.kind === 'loading' || status.kind === 'starting'}
        >
          {status.kind === 'playing' ? 'Update' : 'Play'}
        </Button>
        <Button size="sm" variant="outline" onClick={stop} disabled={status.kind === 'loading'}>
          Stop
        </Button>
        <span className="mx-1 h-6 w-px bg-border" aria-hidden />
        {trackActions}
        <Button size="sm" variant="outline" onClick={() => void copy()} disabled={empty}>
          Copy
        </Button>
        <Button size="sm" variant="outline" onClick={() => downloadCode(code)} disabled={empty}>
          Download .js
        </Button>
        {trailing}
        <span className="ml-auto text-sm text-muted-foreground" role="status">
          {notice ?? statusText[status.kind]}
        </span>
      </div>

      {status.kind === 'error' && (
        <Alert className="m-3 mb-0 shrink-0 font-mono text-xs whitespace-pre-wrap">
          {status.message}
        </Alert>
      )}
      <CodeEditor
        ref={editorRef}
        value={code}
        onChange={(next) => {
          setNotice(null);
          onCodeChange(next);
        }}
        label="Strudel pattern code"
        resetKey={resetKey}
        onSelectionChange={onSelectionChange}
        className="min-h-0 flex-1 overflow-hidden"
        sliders={sliders}
        onSlider={setSlider}
        highlights={subscribeHighlights}
      />

      <div className="shrink-0">
        <PlayerFrame
          frameRef={frameRef}
          title="Pattern player"
          blocked={status.kind === 'audio_blocked'}
          visual={visual}
          spacing={status.kind === 'audio_blocked' ? 'my-2 px-3' : ''}
        />
      </div>
    </section>
  );
}
