import type { TrackClock } from '@streusel/pattern-gen';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
  type Ref,
} from 'react';
import { Alert } from '../../components/ui/alert';
import { Button } from '../../components/ui/button';
import {
  ResizableGroup,
  ResizableHandle,
  ResizablePanel,
  type PanelImperativeHandle,
} from '../../components/ui/resizable';
import { downloadCode } from '../../lib/download';
import { PlayerFrame } from '../player/PlayerFrame';
import { barOf, sectionAt, type SongMap } from '../player/songMap';
import { useDockRect } from '../player/useDockRect';
import { usePlayer } from '../player/usePlayer';
import { CodeEditor, type EditorHandle } from './CodeEditor';
import { muteLanes, sameLength } from './playlist-mute';
import { useIsDesktop } from '../workspace/useIsDesktop';

export { DOWNLOAD_NAME } from '../../lib/download';

/**
 * Create's editor pane (#46): one toolbar with every Create control, the editor filling the rest, and
 * the sandboxed player below it. The player is hidden unless audio needs a click or the playing code
 * draws a Strudel visual, which it draws inside its own frame (#68): shown over the side panel's slot
 * when there is one (#128), else below the editor. Export is copy and download only.
 */
export function PatternPanel({
  code,
  onCodeChange,
  active = true,
  trackActions,
  leading,
  trailing,
  editorRef,
  onMarksChange,
  resetKey,
  onSelectionChange,
  onPlay,
  stopRef,
  clockRef,
  drawer,
  below,
  playDisabledReason,
  onVisualChange,
  visualSlot = null,
  hoverDocs,
  onOpenReference,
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
  /** The AI change marks still in the file (#180), for the chat's change chips. */
  onMarksChange?: (ids: readonly number[]) => void;
  resetKey?: number;
  onSelectionChange?: (hasSelection: boolean) => void;
  /** Called before Play, so other playback (a sound preview) can stop: one sound at a time. */
  onPlay?: () => void;
  /** Filled with this player's stop, so a sound preview can stop it. */
  stopRef?: MutableRefObject<(() => void) | null>;
  /** Set to a getter for where the playing track is (#119): Keys aligns clips to its bar line. */
  clockRef?: MutableRefObject<(() => TrackClock | null) | null>;
  /**
   * A drawer under the editor (Keys, #100), resizable by dragging or the keyboard. The editor and the
   * drawer always share one resizable group, so opening the drawer never remounts the editor.
   */
  drawer?: {
    id: string;
    label: string;
    open: boolean;
    /** Changes when `height` means something else (phone or desktop): an open drawer then takes it. */
    layout: string;
    height: number;
    minHeight: number;
    maxHeight: number;
    /** Dragged open or shut. Closing may be refused (resolve false): the drawer then reopens. */
    onOpenChange(open: boolean): void | Promise<boolean>;
    onHeightChange(height: number): void;
    content: ReactNode;
  };
  /** Shown under the editor (and drawer), above this player: e.g. another player's frame. */
  below?: ReactNode;
  /** Pointer hover docs in the editor (#178); the keyboard shortcut works either way. */
  hoverDocs?: boolean;
  /** Opens a function in the Reference tab, from a hover docs card (#178). */
  onOpenReference?: (name: string) => void;
  /** When set, Play is disabled and this says why (e.g. while Keys records, #100). */
  playDisabledReason?: string;
  /** Told whether a visual is showing (it isn't while the frame asks for a click to start audio). */
  onVisualChange?: (showing: boolean) => void;
  /** The element to show the visual over (#128). Null: below the editor and drawer. */
  visualSlot?: HTMLElement | null;
}) {
  const {
    frameRef,
    status,
    play,
    pause,
    seek,
    setLoop,
    position,
    mode,
    held,
    stop,
    visual,
    sliders,
    setSlider,
    subscribeHighlights,
    trackClock,
    audition,
    auditionError,
    playAudition,
    pauseAudition,
    setAuditionLoop,
    stopAudition,
  } = usePlayer();
  // The lane card's Loop (#219): off at first, kept while Create is open, never stored.
  const [auditionLoop, setAuditionLoopState] = useState(false);
  const showingVisual = visual && status.kind !== 'audio_blocked';
  useLayoutEffect(() => onVisualChange?.(showingVisual), [showingVisual, onVisualChange]);
  const dock = useDockRect(visualSlot);
  const [notice, setNotice] = useState<string | null>(null);
  const drawerPanel = useRef<PanelImperativeHandle>(null);
  const drawerOpen = drawer?.open ?? false;
  const drawerHeight = drawer?.height ?? 0;
  // Keep the drawer's panel in step with its open state (the toolbar toggle sets it).
  useEffect(() => {
    const p = drawerPanel.current;
    if (!p) return;
    if (drawerOpen && p.isCollapsed()) p.resize(drawerHeight);
    if (!drawerOpen && !p.isCollapsed()) p.collapse();
    // Height changes come from the panel itself; only opening re-applies the stored height.
  }, [drawerOpen]);
  const drawerLayout = drawer?.layout;
  useEffect(() => {
    // Two frames on, when the group has measured its new size: the panel turns pixels into a share of it.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const p = drawerPanel.current;
        if (p && drawerOpen && !p.isCollapsed()) p.resize(drawerHeight);
      });
    });
    return () => cancelAnimationFrame(frame);
    // Only a layout change re-applies the height, not opening (above) or the user's own resizing.
  }, [drawerLayout]);
  const empty = code.trim().length === 0;
  useEffect(() => {
    if (stopRef) stopRef.current = stop;
  }, [stopRef, stop]);
  useEffect(() => {
    if (clockRef) clockRef.current = trackClock;
  }, [clockRef, trackClock]);

  // Stop only on leaving (active → inactive), not on mount: a page loaded elsewhere has nothing playing.
  const wasActive = useRef(active);
  useEffect(() => {
    if (wasActive.current && !active) stop();
    wasActive.current = active;
  }, [active, stop]);

  // Lanes muted in the playlist (session only): they play as rests. Play, Resume and Update send the
  // muted code, mapped back to the document so highlights and sliders still line up.
  const [mutes, setMutes] = useState<readonly string[]>([]);
  const playTrack = useCallback(
    (text: string) => {
      const muted = muteLanes(text, mutes);
      play(muted, muted === text ? undefined : { doc: text, toDoc: sameLength(text) });
    },
    [mutes, play],
  );
  // Muting while the track plays applies at once, as Update does.
  const lastMutes = useRef(mutes);
  useEffect(() => {
    if (lastMutes.current === mutes) return;
    lastMutes.current = mutes;
    if (mode !== 'playing') return;
    onPlay?.();
    playTrack(code);
    // Only a change of mutes re-sends the code; edits wait for Update as before.
  }, [mutes]);

  // The playlist section's sections and bars (#173, #221): seeking and looping happen in its header.
  const [songMap, setSongMap] = useState<SongMap | null>(null);
  // A song map that shrinks past a held position moves it to bar 1.
  const mapBars = songMap?.bars ?? null;
  const lastMapBars = useRef(mapBars);
  useEffect(() => {
    const before = lastMapBars.current;
    lastMapBars.current = mapBars;
    if (mapBars === null || mapBars === before || mode === 'playing') return;
    const bar = before === null ? barOf(held) : barOf(held) % before;
    if (bar >= mapBars) seek(0);
  }, [mapBars, mode, held, seek]);
  // Looping is the user's choice; the range is whichever section the track is in.
  const [looping, setLooping] = useState(false);
  const loopFor = useCallback((map: SongMap | null, bar: number) => {
    const s = map ? sectionAt(map, bar) : undefined;
    return s ? { start: s.start, end: s.start + s.bars } : null;
  }, []);
  const seekBar = (bar: number) => seek(bar, looping ? loopFor(songMap, bar) : null);
  /** Loops the section the track is in. Past the map's last bar, it first returns to the first pass. */
  const loopHere = useCallback(
    (map: SongMap) => {
      const at = barOf(position().cycle);
      const range = loopFor(map, at % map.bars);
      if (at < map.bars) setLoop(range);
      else seek(at % map.bars, range);
    },
    [loopFor, position, seek, setLoop],
  );
  const toggleLoop = () => {
    if (looping || !songMap) setLoop(null);
    else loopHere(songMap);
    setLooping(!looping);
  };
  // The sections changed under the loop (an edit while not playing, or Update). After the effect above.
  const loopingRef = useRef(looping);
  loopingRef.current = looping;
  useEffect(() => {
    if (!loopingRef.current) return;
    if (songMap) loopHere(songMap);
    else setLoop(null);
  }, [songMap, loopHere, setLoop]);
  // Open and New end a pause, a loop and a chosen start; a playing track plays on.
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const loaded = useRef(resetKey);
  useEffect(() => {
    if (loaded.current === resetKey) return;
    loaded.current = resetKey;
    setLooping(false);
    loopingRef.current = false;
    setLoop(null);
    if (modeRef.current === 'paused') stop();
    else if (modeRef.current === 'stopped') seek(0);
  }, [resetKey, stop, seek, setLoop]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setNotice('Copied to the clipboard.');
    } catch {
      setNotice('Couldn’t copy. Select the code and copy it by hand.');
    }
  };

  const statusText: Record<Exclude<typeof status.kind, 'audition'>, string> = {
    loading: 'Loading the player…',
    ready: 'Ready',
    starting: 'Starting…',
    playing: 'Playing',
    paused: 'Paused',
    audio_blocked: 'Your browser needs a click inside the player to start audio.',
    error: 'The pattern has an error.',
  };
  const statusLine =
    status.kind === 'audition'
      ? `${status.paused ? 'Paused' : 'Playing'} clip ${status.name}`
      : statusText[status.kind];
  // Where Create's Play is disabled, so is the lane card's (#219), with the same reason.
  const auditionDisabled =
    status.kind === 'loading' ? 'The player is loading.' : (playDisabledReason ?? null);

  const desktop = useIsDesktop();
  const editor = (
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
      hoverDocs={hoverDocs}
      onOpenReference={onOpenReference}
      onMarksChange={onMarksChange}
      minimap={desktop}
      onPlaylistMap={setSongMap}
      onMutesChange={setMutes}
      transport={{
        position,
        moving: mode === 'playing',
        looping,
        seek: seekBar,
        toggleLoop,
        revision: `${resetKey ?? 0}:${mode}:${held}`,
      }}
      audition={{
        state: audition,
        error: auditionError,
        loop: auditionLoop,
        disabled: auditionDisabled,
        play: (req) => {
          onPlay?.();
          playAudition({ ...req, loop: auditionLoop });
        },
        pause: pauseAudition,
        stop: stopAudition,
        setLoop: (on) => {
          setAuditionLoopState(on);
          setAuditionLoop(on);
        },
      }}
    />
  );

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
            playTrack(code);
          }}
          disabled={
            empty || status.kind === 'loading' || status.kind === 'starting' || !!playDisabledReason
          }
          title={playDisabledReason}
        >
          {mode === 'paused'
            ? 'Resume'
            : mode === 'playing' || status.kind === 'playing'
              ? 'Update'
              : 'Play'}
        </Button>
        {mode === 'playing' && (
          <Button size="sm" variant="outline" onClick={pause}>
            Pause
          </Button>
        )}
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
          {notice ?? statusLine}
        </span>
      </div>

      {status.kind === 'error' && (
        <Alert className="m-3 mb-0 shrink-0 font-mono text-xs whitespace-pre-wrap">
          {status.message}
        </Alert>
      )}
      {drawer ? (
        <ResizableGroup
          orientation="vertical"
          className="min-h-0 flex-1"
          onLayoutChanged={(_layout, meta) => {
            const p = drawerPanel.current;
            if (!meta.isUserInteraction || !p) return;
            const px = p.isCollapsed() ? 0 : p.getSize().inPixels;
            if (px > 0) drawer.onHeightChange(px);
            if (px > 0 !== drawer.open) {
              const answer = drawer.onOpenChange(px > 0);
              if (answer)
                void answer.then((closed) => {
                  if (!closed) p.resize(drawer.height);
                });
            }
          }}
        >
          <ResizablePanel id="code" minSize={96}>
            <div className="flex h-full min-h-0 flex-col">{editor}</div>
          </ResizablePanel>
          {/* Only while open; the `false` placeholder keeps both panels where they are (no remount). */}
          {drawer.open && (
            <ResizableHandle aria-label={`Resize ${drawer.label}`} className="h-1.5 w-full" />
          )}
          <ResizablePanel
            id={drawer.id}
            panelRef={drawerPanel}
            collapsible
            collapsedSize={0}
            defaultSize={drawer.open ? drawer.height : 0}
            minSize={drawer.minHeight}
            maxSize={drawer.maxHeight}
            className="border-t border-border"
          >
            {drawer.open && drawer.content}
          </ResizablePanel>
        </ResizableGroup>
      ) : (
        editor
      )}
      {below}

      <div className="shrink-0">
        <PlayerFrame
          frameRef={frameRef}
          title="Pattern player"
          blocked={status.kind === 'audio_blocked'}
          visual={visual}
          dock={dock}
          spacing={status.kind === 'audio_blocked' ? 'my-2 px-3' : ''}
        />
      </div>
    </section>
  );
}
