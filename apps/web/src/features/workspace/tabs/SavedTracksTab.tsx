import { useState, type RefObject } from 'react';
import { ApiError } from '../../../api/client';
import { withOperatorToken, type AskForToken } from '../../../api/operator-token';
import { getTrack } from '../../../api/tracks';
import { Button } from '../../../components/ui/button';
import { followLink, ROUTE_PATHS } from '../../../lib/router';
import type { EditorHandle } from '../../editor/CodeEditor';
import { logTrackFailure, trackErrorMessage } from '../../tracks/messages';
import type { Tracks } from '../../tracks/useTracks';
import { useTrackList } from '../../tracks/useTrackList';
import { BrowseList } from './BrowseList';

/**
 * The Tracks (Library) and Imports tabs: Insert puts a saved track's code at the cursor as one undo
 * step; Open does what Open does on the Library and Imports pages (an import opens as a copy).
 */
export function SavedTracksTab({
  section,
  tracks,
  ask,
  editor,
  visible,
}: {
  section: 'library' | 'imports';
  tracks: Tracks;
  ask: AskForToken;
  editor: RefObject<EditorHandle | null>;
  /** Only a visible tab loads its list (C17). */
  visible: boolean;
}) {
  const list = useTrackList(section, tracks.savedVersion, ask, visible);
  const [error, setError] = useState<string | null>(null);
  const { current } = tracks;
  const isOpen = (name: string) =>
    section === 'library'
      ? current.kind === 'library' && current.name === name
      : current.kind === 'import-copy' && current.importName === name;

  const insert = async (name: string) => {
    setError(null);
    try {
      const track = await withOperatorToken(() => getTrack(section, name), ask);
      editor.current?.insert(track.code);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : 'network';
      logTrackFailure('insert', code);
      setError(trackErrorMessage(code));
    }
  };

  const open = async (name: string) => {
    setError(null);
    const failed = await tracks.open(section, name);
    if (failed) setError(trackErrorMessage(failed));
  };

  const page = section === 'library' ? ROUTE_PATHS.library : ROUTE_PATHS.imports;
  const pageLink = (text: string) => (
    <a href={page} onClick={(e) => followLink(e, page)} className="text-sm underline">
      {text}
    </a>
  );

  return (
    <BrowseList
      label={section === 'library' ? 'Library tracks' : 'Imported tracks'}
      state={list.state}
      onReload={list.reload}
      error={error}
      renderMeta={(t) =>
        isOpen(t.name) ? <p className="text-xs font-medium">Open in the editor</p> : null
      }
      renderActions={(t) => (
        <>
          <Button size="sm" aria-label={`Insert ${t.name}`} onClick={() => void insert(t.name)}>
            Insert
          </Button>
          <Button
            size="sm"
            variant="outline"
            aria-label={`Open ${t.name}`}
            onClick={() => void open(t.name)}
          >
            Open
          </Button>
        </>
      )}
      empty={
        section === 'library' ? (
          <p>No saved tracks yet. Use Save in the toolbar to keep this one.</p>
        ) : (
          <p>No imports yet. Converted audio is saved to Imports automatically.</p>
        )
      }
      footer={
        <p className="pt-1">
          {section === 'library'
            ? pageLink('Manage in Library')
            : pageLink('Convert audio on Imports')}
        </p>
      }
    />
  );
}
