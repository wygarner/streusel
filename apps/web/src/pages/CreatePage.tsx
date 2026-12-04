import type { TrackClock } from '@streusel/pattern-gen';
import { BookOpenText, PanelRightClose, PanelRightOpen, Piano } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../components/ui/button';
import {
  ResizableGroup,
  ResizableHandle,
  ResizablePanel,
  type PanelImperativeHandle,
} from '../components/ui/resizable';
import { ChatTab } from '../features/ai/chat/ChatTab';
import { useChat } from '../features/ai/chat/useChat';
import type { EditorHandle } from '../features/editor/CodeEditor';
import { PatternPanel } from '../features/editor/PatternPanel';
import { KeysDrawer } from '../features/keys/KeysDrawer';
import {
  KEYS_HEIGHT_MAX,
  KEYS_HEIGHT_MIN,
  phoneKeysHeight,
  useKeysPrefs,
} from '../features/keys/useKeysPrefs';
import { PlayerFrame, VISUAL_HEIGHT } from '../features/player/PlayerFrame';
import { SoundCatalogProvider, useSoundCatalog } from '../features/sounds/useSoundCatalog';
import type { Tracks } from '../features/tracks/useTracks';
import { PanelSheet } from '../features/workspace/PanelSheet';
import { SidePanel, type SidePanelHandle } from '../features/workspace/SidePanel';
import { useHoverDocsPref } from '../features/workspace/useHoverDocsPref';
import { useIsDesktop } from '../features/workspace/useIsDesktop';
import { PANEL_MAX, usePanelPrefs } from '../features/workspace/usePanelPrefs';
import { useConfirm } from '../features/tracks/useConfirm';
import { cn } from '../lib/utils';
import { PageHeading } from './PageHeading';

const PANEL_ID = 'create-side-panel';
const KEYS_ID = 'create-keys-drawer';

function trackLabel(current: Tracks['current']): string {
  if (current.kind === 'library') return current.name;
  if (current.kind === 'import-copy') return `Copy of import “${current.importName}”`;
  return 'Unsaved track';
}

/**
 * Create's full-screen workspace (#46): the editor with its toolbar, and a resizable side panel with
 * Chat, Tracks, Patterns and Imports. At phone width the panel is a full-screen sheet. The shell keeps
 * this page mounted (hidden when inactive) and owns its state, so the editor, the current track, an AI
 * stream and the panel survive navigation.
 */
export function CreatePage({ active, tracks }: { active: boolean; tracks: Tracks }) {
  // The preview-only sound player lives here, so the Sounds tab and the agent share its catalogue (#54).
  return (
    <SoundCatalogProvider>
      {active && tracks.urlState !== 'idle' && <TrackUrlState tracks={tracks} />}
      <CreateWorkspace active={active && tracks.urlState === 'idle'} tracks={tracks} />
    </SoundCatalogProvider>
  );
}

function TrackUrlState({ tracks }: { tracks: Tracks }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [tracks.urlState]);
  const loading = tracks.urlState === 'loading';
  const title = loading
    ? 'Opening track…'
    : tracks.urlState === 'not-found'
      ? 'Track unavailable'
      : 'Couldn’t open track';
  return (
    <section className="mx-auto flex h-full max-w-lg flex-col justify-center gap-4 px-6 text-center">
      <h1 ref={heading} tabIndex={-1} data-page-heading="create" className="text-2xl font-bold">
        {title}
      </h1>
      <p className="text-sm text-muted-foreground" role={loading ? 'status' : 'alert'}>
        {loading
          ? 'Loading the saved track from this Streusel instance.'
          : tracks.urlState === 'not-found'
            ? 'This saved track was deleted, renamed, or is not available on this instance.'
            : 'The saved track could not be loaded. You can retry without exposing its name or code.'}
      </p>
      {!loading && (
        <div className="flex flex-wrap justify-center gap-2">
          {tracks.urlState === 'error' && (
            <Button variant="outline" onClick={tracks.retryUrl}>
              Retry
            </Button>
          )}
          <Button onClick={tracks.startNewFromUrl}>Start a new track</Button>
        </div>
      )}
    </section>
  );
}

function CreateWorkspace({ active, tracks }: { active: boolean; tracks: Tracks }) {
  const { code, setCode, current, dirty, status } = tracks;
  const editor = useRef<EditorHandle>(null);
  const [hasSelection, setHasSelection] = useState(false);
  const desktop = useIsDesktop();
  const prefs = usePanelPrefs();
  const panel = useRef<PanelImperativeHandle>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const panelShown = desktop ? prefs.open : sheetOpen;
  const panelDocked = desktop && prefs.open;

  // Keep the library's panel in step with the remembered visibility (the toggle sets the preference).
  // At phone width it stays mounted but collapsed and empty: the panel is a sheet there.
  useEffect(() => {
    const p = panel.current;
    if (!p) return;
    if (panelDocked && p.isCollapsed()) p.resize(`${prefs.size}%`);
    if (!panelDocked && !p.isCollapsed()) p.collapse();
    // The width comes from the panel itself; only showing it re-applies the stored one.
  }, [panelDocked]);

  // The playing track's visual is shown over this slot at the bottom of the side panel (#128).
  const [visual, setVisual] = useState(false);
  const [visualSlot, setVisualSlot] = useState<HTMLElement | null>(null);

  const toggleRef = useRef<HTMLButtonElement>(null);
  const closeSheet = useCallback(() => setSheetOpen(false), []);
  const togglePanel = () => (desktop ? prefs.setOpen(!prefs.open) : setSheetOpen((o) => !o));

  // The chat lives here, on a page that is never unmounted, so it survives navigation (C16). It is
  // cleared whenever a different document is loaded (Open, New): the editor resets its state first
  // (a child effect), so a reply that was streaming can't write into the newly loaded track.
  const codeRef = useRef(code);
  codeRef.current = code;
  const getCode = useCallback(() => codeRef.current, []);
  const sounds = useSoundCatalog();
  const { waitForCatalog, markNeeded } = sounds;
  // Create's track, panel previews and teaching examples own separate opaque-origin players. These
  // refs coordinate them so a user action starts only one source at a time.
  const stopCreateRef = useRef<(() => void) | null>(null);
  const stopSoundsRef = useRef<(() => void) | null>(null);
  const stopExamplesRef = useRef<(() => void) | null>(null);
  const stopTrackAndExamples = useCallback(() => {
    stopCreateRef.current?.();
    stopExamplesRef.current?.();
  }, []);
  const beforeExamplePlay = useCallback(() => {
    stopCreateRef.current?.();
    stopSoundsRef.current?.();
  }, []);
  // The Keys drawer (#100) plays through the preview-only sound player, so opening it mounts that.
  const keysPrefs = useKeysPrefs();
  const [keysPendingClip, setKeysPendingClip] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirm();
  /** Closes the drawer, asking first about a clip not inserted or saved. Resolves whether it closed. */
  const closeKeys = async () => {
    if (keysPendingClip) {
      const ok = await confirm({
        title: 'Close Keys and discard the clip?',
        description:
          'The clip hasn’t been inserted into the file or saved as a pattern, so it will be lost.',
        confirmLabel: 'Discard and close',
        destructive: true,
      });
      if (!ok) return false;
    }
    keysPrefs.setOpen(false);
    return true;
  };
  const toggleKeys = () => (keysPrefs.open ? void closeKeys() : keysPrefs.setOpen(true));
  useEffect(() => {
    if (keysPrefs.open) markNeeded();
  }, [keysPrefs.open, markNeeded]);
  const conversation = useChat({ getCode, catalog: waitForCatalog });
  const clearChat = conversation.clear;
  const firstLoad = useRef(tracks.loadId);
  useEffect(() => {
    if (tracks.loadId !== firstLoad.current) clearChat();
  }, [tracks.loadId, clearChat]);

  const chat = (
    <ChatTab
      chat={conversation}
      active={active}
      beforeExamplePlay={beforeExamplePlay}
      stopRef={stopExamplesRef}
    />
  );
  // Where Create's playing track is, for Keys' clip alignment (#119).
  const createClockRef = useRef<(() => TrackClock | null) | null>(null);
  const trackClock = useCallback(() => createClockRef.current?.() ?? null, []);
  // Editor hover docs (#178): the toolbar toggle, and Open in Reference from a card.
  const hoverDocs = useHoverDocsPref();
  const sidePanelRef = useRef<SidePanelHandle>(null);
  const openReference = (name: string) => {
    if (desktop) prefs.setOpen(true);
    else setSheetOpen(true);
    sidePanelRef.current?.showReference(name);
  };
  const sidePanel = (
    <SidePanel
      ref={sidePanelRef}
      tracks={tracks}
      editor={editor}
      visible={active && panelShown}
      hasSelection={hasSelection}
      chat={chat}
      stopCreate={stopTrackAndExamples}
      stopSounds={stopSoundsRef}
    />
  );

  const editorPane = (
    <PatternPanel
      code={code}
      onCodeChange={setCode}
      active={active}
      editorRef={editor}
      resetKey={tracks.loadId}
      onSelectionChange={setHasSelection}
      onPlay={() => {
        stopSoundsRef.current?.();
        stopExamplesRef.current?.();
      }}
      stopRef={stopCreateRef}
      clockRef={createClockRef}
      onVisualChange={setVisual}
      visualSlot={visualSlot}
      hoverDocs={hoverDocs.on}
      onOpenReference={openReference}
      drawer={{
        id: KEYS_ID,
        label: 'Keys drawer',
        open: keysPrefs.open,
        layout: desktop ? 'desktop' : 'phone',
        // At phone width the drawer is a bottom sheet over most of the editor (not stored).
        height: desktop ? keysPrefs.height : phoneKeysHeight(window.innerHeight),
        minHeight: KEYS_HEIGHT_MIN,
        maxHeight: desktop ? KEYS_HEIGHT_MAX : Math.round(window.innerHeight * 0.8),
        onOpenChange: (open) => (open ? keysPrefs.setOpen(true) : closeKeys()),
        onHeightChange: desktop ? keysPrefs.setHeight : () => undefined,
        content: (
          <div id={KEYS_ID} className="h-full min-h-0">
            <KeysDrawer
              player={sounds.player}
              settings={keysPrefs.settings}
              update={keysPrefs.update}
              active={active && keysPrefs.open}
              code={code}
              insert={(text) => editor.current?.insert(text)}
              stopCreate={stopTrackAndExamples}
              savePattern={tracks.savePattern}
              trackClock={trackClock}
              onPendingClip={setKeysPendingClip}
            />
          </div>
        ),
      }}
      below={
        // Create's preview-only sound player (Sounds tab, Keys, the agent's sound search). It lives
        // here, under the editor, so its "Click to start audio" bar is reachable whichever panel tab
        // is open or whether the panel is shown. It mounts the first time it's needed.
        sounds.needed && (
          <div className="shrink-0">
            <PlayerFrame
              frameRef={sounds.player.frameRef}
              title="Panel sound player"
              blocked={sounds.player.status.kind === 'audio_blocked'}
              spacing={sounds.player.status.kind === 'audio_blocked' ? 'my-2 px-3' : ''}
            />
          </div>
        )
      }
      leading={
        <p className="mr-2 min-w-0 text-sm" aria-live="polite">
          <span className="sr-only">Track: </span>
          <strong className="break-words">{trackLabel(current)}</strong>
          {dirty && current.kind !== 'import-copy' && (
            <span className="text-muted-foreground"> · Unsaved changes</span>
          )}
          {current.kind === 'import-copy' && (
            <span className="text-muted-foreground"> · Save creates a new Library track</span>
          )}
        </p>
      }
      trackActions={
        <>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void tracks.save()}
            disabled={!code.trim()}
          >
            Save
          </Button>
          <Button size="sm" variant="outline" onClick={() => void tracks.newTrack()}>
            New
          </Button>
        </>
      }
      trailing={
        <>
          <Button
            size="sm"
            variant="outline"
            disabled={!hasSelection}
            aria-describedby="save-as-pattern-hint"
            onClick={() => tracks.savePattern(editor.current?.getSelection() ?? '')}
          >
            Save as pattern
          </Button>
          <span id="save-as-pattern-hint" className="sr-only">
            {hasSelection
              ? 'Saves the selected code to Patterns.'
              : 'Select code in the editor first.'}
          </span>
          <Button
            size="sm"
            variant="ghost"
            className={cn('size-8 px-0', hoverDocs.on && 'bg-muted')}
            aria-label="Hover docs"
            aria-pressed={hoverDocs.on}
            title={hoverDocs.on ? 'Hover docs: on' : 'Hover docs: off'}
            onClick={() => hoverDocs.setOn(!hoverDocs.on)}
          >
            <BookOpenText className="size-5" aria-hidden />
          </Button>
          <Button
            size="sm"
            variant={keysPrefs.open ? 'default' : 'outline'}
            aria-expanded={keysPrefs.open}
            aria-controls={KEYS_ID}
            onClick={toggleKeys}
          >
            <Piano className="size-4" aria-hidden />
            Keys
          </Button>
          <Button
            ref={toggleRef}
            size="sm"
            variant="ghost"
            className="size-8 px-0"
            aria-label="Side panel"
            aria-expanded={panelShown}
            aria-controls={PANEL_ID}
            onClick={togglePanel}
          >
            {panelShown ? (
              <PanelRightClose className="size-5" aria-hidden />
            ) : (
              <PanelRightOpen className="size-5" aria-hidden />
            )}
          </Button>
        </>
      }
    />
  );

  return (
    <div hidden={!active} className="flex h-full min-h-0 flex-col">
      <PageHeading route="create" title="Create" srOnly>
        Write Strudel patterns by hand or with AI.
      </PageHeading>
      {confirmDialog}
      {status && (
        <p
          className={
            status.error
              ? 'shrink-0 border-b border-border px-3 py-1.5 text-sm text-destructive'
              : 'shrink-0 border-b border-border px-3 py-1.5 text-sm text-muted-foreground'
          }
          role={status.error ? 'alert' : 'status'}
        >
          {status.text}
        </p>
      )}
      {/* One layout at every width: remounting the editor pane would reload the player, stopping the
          track (#128). The `false` placeholders keep the panels where they are. */}
      <ResizableGroup
        className="min-h-0 flex-1"
        defaultLayout={{
          editor: 100 - (panelDocked ? prefs.size : 0),
          panel: panelDocked ? prefs.size : 0,
        }}
        onLayoutChanged={(layout, meta) => {
          const size = layout.panel ?? 0;
          if (!desktop || !meta.isUserInteraction) return;
          if (size > 0) prefs.setSize(size);
          if (size > 0 !== prefs.open) prefs.setOpen(size > 0);
        }}
      >
        <ResizablePanel id="editor" minSize="50">
          {editorPane}
        </ResizablePanel>
        {desktop && <ResizableHandle aria-label="Resize side panel" />}
        <ResizablePanel
          id="panel"
          panelRef={panel}
          collapsible
          collapsedSize={0}
          minSize={280}
          maxSize={String(PANEL_MAX)}
          className={desktop ? 'border-l border-border' : undefined}
        >
          {desktop && (
            <aside id={PANEL_ID} aria-label="Side panel" className="flex h-full min-h-0 flex-col">
              <div className="min-h-0 flex-1">{sidePanel}</div>
              {visual && panelDocked && (
                <div
                  ref={setVisualSlot}
                  data-testid="visual-slot"
                  aria-hidden
                  className={cn('shrink-0', VISUAL_HEIGHT)}
                />
              )}
            </aside>
          )}
        </ResizablePanel>
      </ResizableGroup>
      {!desktop && (
        <PanelSheet
          id={PANEL_ID}
          open={sheetOpen}
          onClose={closeSheet}
          returnFocus={() => toggleRef.current}
        >
          {sidePanel}
        </PanelSheet>
      )}
    </div>
  );
}
