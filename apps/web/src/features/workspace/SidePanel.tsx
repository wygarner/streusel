import { useEffect, useState, type MutableRefObject, type ReactNode, type RefObject } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import type { EditorHandle } from '../editor/CodeEditor';
import type { Tracks } from '../tracks/useTracks';
import { PatternsTab } from './tabs/PatternsTab';
import { SavedTracksTab } from './tabs/SavedTracksTab';
import { ReferenceTab } from './tabs/ReferenceTab';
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
}) {
  const [tab, setTab] = useState<Tab>('chat');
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
      <TabsList aria-label="Side panel">
        {PANEL_TABS.map((t) => (
          <TabsTrigger key={t} value={t}>
            {LABELS[t]}
          </TabsTrigger>
        ))}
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
        {(referenceOpened || tab === 'reference') && <ReferenceTab editor={editor} />}
      </TabsContent>
    </Tabs>
  );
}
