import {
  BookOpen,
  FileAudio,
  Library,
  ListMusic,
  MessageSquare,
  Puzzle,
  type LucideIcon,
} from 'lucide-react';
import {
  useEffect,
  useImperativeHandle,
  useState,
  type MutableRefObject,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import type { EditorHandle } from '../editor/CodeEditor';
import type { Tracks } from '../tracks/useTracks';
import { PatternsTab } from './tabs/PatternsTab';
import { SavedTracksTab } from './tabs/SavedTracksTab';
import { ReferenceTab, type ReferenceRequest } from './tabs/ReferenceTab';
import { SoundsTab } from './tabs/SoundsTab';
import { useSoundCatalog } from '../sounds/useSoundCatalog';

export const PANEL_TABS = ['chat', 'tracks', 'patterns', 'imports', 'sounds', 'reference'] as const;
type Tab = (typeof PANEL_TABS)[number];
const LABELS: Record<Tab, string> = {
  chat: 'Chat',
  tracks: 'Tracks',
  patterns: 'Patterns',
  imports: 'Imports',
  sounds: 'Sounds',
  reference: 'Reference',
};
/** Shown instead of the labels when the panel is too narrow for all six (#91); Tracks, Imports and
 * Sounds match the side navigation's icons. */
const ICONS: Record<Tab, LucideIcon> = {
  chat: MessageSquare,
  tracks: Library,
  patterns: Puzzle,
  imports: FileAudio,
  sounds: ListMusic,
  reference: BookOpen,
};

export interface SidePanelHandle {
  /** Selects the Reference tab and opens `name` there (Open in Reference, #178). */
  showReference(name: string): void;
}

/**
 * Create's side panel (#46): Chat, Tracks, Patterns, Imports, Sounds and Reference (#88). Every tab stays mounted so it keeps
 * its state; only the active tab of a visible panel loads anything. The selected tab lasts while the
 * app is open and is not stored.
 */
export function SidePanel({
  tracks,
  editor,
  visible,
  hasSelection,
  chat,
  stopCreate,
  stopSounds,
  ref,
}: {
  tracks: Tracks;
  editor: RefObject<EditorHandle | null>;
  /** The panel is on screen (Create is the page, and the panel isn't hidden). */
  visible: boolean;
  hasSelection: boolean;
  chat: ReactNode;
  /** Stops Create's playback (a sound preview is starting). */
  stopCreate: () => void;
  /** Filled with the Sounds tab player's stop, so Play can stop a preview. */
  stopSounds: MutableRefObject<(() => void) | null>;
  ref?: Ref<SidePanelHandle>;
}) {
  const [tab, setTab] = useState<Tab>('chat');
  const [referenceRequest, setReferenceRequest] = useState<ReferenceRequest | null>(null);
  useImperativeHandle(
    ref,
    () => ({
      showReference(name) {
        setTab('reference');
        setReferenceRequest((r) => ({ name, seq: (r?.seq ?? 0) + 1 }));
      },
    }),
    [],
  );
  // The Sounds tab's preview player loads only once the tab is first opened, or once the agent first
  // searches the sounds (its catalog is the only trusted one, #54 A10).
  const sounds = useSoundCatalog();
  const { markNeeded } = sounds;
  useEffect(() => {
    if (tab === 'sounds') markNeeded();
  }, [tab, markNeeded]);
  const soundsOpened = sounds.needed || tab === 'sounds';
  // The Reference tab loads its bundled docs chunk only once it is first opened (#88 AC 2).
  const [referenceOpened, setReferenceOpened] = useState(false);
  useEffect(() => {
    if (tab === 'reference') setReferenceOpened(true);
  }, [tab]);
  const shown = (t: Tab) => visible && tab === t;

  return (
    <Tabs
      value={tab}
      onValueChange={(v) => setTab(v as Tab)}
      className="flex h-full min-h-0 flex-col bg-card"
    >
      {/* All six tabs always fit (#91): they share the width, with labels when the panel is wide
          enough and icons (label as the accessible name and tooltip) when it isn't. */}
      <TabsList aria-label="Side panel" className="@container/tabs gap-0 px-1">
        {PANEL_TABS.map((t) => {
          const Icon = ICONS[t];
          return (
            <TabsTrigger
              key={t}
              value={t}
              title={LABELS[t]}
              className="flex min-w-0 flex-auto items-center justify-center px-1"
            >
              <Icon className="size-4 shrink-0 @min-[25rem]/tabs:hidden" aria-hidden />
              <span className="sr-only @min-[25rem]/tabs:not-sr-only">{LABELS[t]}</span>
            </TabsTrigger>
          );
        })}
      </TabsList>
      <TabsContent value="chat" active={tab === 'chat'}>
        {chat}
      </TabsContent>
      <TabsContent value="tracks" active={tab === 'tracks'}>
        <SavedTracksTab
          section="library"
          tracks={tracks}
          editor={editor}
          visible={shown('tracks')}
        />
      </TabsContent>
      <TabsContent value="patterns" active={tab === 'patterns'}>
        <PatternsTab
          tracks={tracks}
          editor={editor}
          visible={shown('patterns')}
          hasSelection={hasSelection}
        />
      </TabsContent>
      <TabsContent value="imports" active={tab === 'imports'}>
        <SavedTracksTab
          section="imports"
          tracks={tracks}
          editor={editor}
          visible={shown('imports')}
        />
      </TabsContent>
      <TabsContent value="sounds" active={tab === 'sounds'}>
        {soundsOpened && (
          <SoundsTab
            visible={shown('sounds')}
            onInsert={(entry) => editor.current?.insertSound(entry)}
            onPreviewStart={stopCreate}
            stopRef={stopSounds}
          />
        )}
      </TabsContent>
      <TabsContent value="reference" active={tab === 'reference'}>
        {(referenceOpened || tab === 'reference') && (
          <ReferenceTab editor={editor} request={referenceRequest} />
        )}
      </TabsContent>
    </Tabs>
  );
}
