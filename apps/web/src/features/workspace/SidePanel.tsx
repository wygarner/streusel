import { useState, type ReactNode, type RefObject } from 'react';
import type { AskForToken } from '../../api/operator-token';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import type { EditorHandle } from '../editor/CodeEditor';
import type { Tracks } from '../tracks/useTracks';
import { PatternsTab } from './tabs/PatternsTab';
import { SavedTracksTab } from './tabs/SavedTracksTab';

export const PANEL_TABS = ['chat', 'tracks', 'patterns', 'imports'] as const;
type Tab = (typeof PANEL_TABS)[number];
const LABELS: Record<Tab, string> = {
  chat: 'Chat',
  tracks: 'Tracks',
  patterns: 'Patterns',
  imports: 'Imports',
};

/**
 * Create's side panel (#46): Chat, Tracks, Patterns and Imports. Every tab stays mounted so it keeps
 * its state; only the active tab of a visible panel loads anything. The selected tab lasts while the
 * app is open and is not stored.
 */
export function SidePanel({
  tracks,
  ask,
  editor,
  visible,
  hasSelection,
  chat,
}: {
  tracks: Tracks;
  ask: AskForToken;
  editor: RefObject<EditorHandle | null>;
  /** The panel is on screen (Create is the page, and the panel isn't hidden). */
  visible: boolean;
  hasSelection: boolean;
  chat: ReactNode;
}) {
  const [tab, setTab] = useState<Tab>('chat');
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
          ask={ask}
          editor={editor}
          visible={shown('tracks')}
        />
      </TabsContent>
      <TabsContent value="patterns" active={tab === 'patterns'}>
        <PatternsTab
          tracks={tracks}
          ask={ask}
          editor={editor}
          visible={shown('patterns')}
          hasSelection={hasSelection}
        />
      </TabsContent>
      <TabsContent value="imports" active={tab === 'imports'}>
        <SavedTracksTab
          section="imports"
          tracks={tracks}
          ask={ask}
          editor={editor}
          visible={shown('imports')}
        />
      </TabsContent>
    </Tabs>
  );
}
