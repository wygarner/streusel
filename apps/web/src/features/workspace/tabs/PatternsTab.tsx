import { useState, type RefObject } from 'react';
import { ApiError } from '../../../api/client';
import { withOperatorToken, type AskForToken } from '../../../api/operator-token';
import { getTrack } from '../../../api/tracks';
import { Button } from '../../../components/ui/button';
import type { EditorHandle } from '../../editor/CodeEditor';
import { logTrackFailure, trackErrorMessage } from '../../tracks/messages';
import type { Tracks } from '../../tracks/useTracks';
import { usePatternList } from '../../tracks/useTrackList';
import { BrowseList } from './BrowseList';

/**
 * Patterns (#46): the user's saved snippets. The preview is the pattern's first lines as text; Insert
 * fetches the full code and puts it at the cursor. Patterns are write-once: Rename and Delete only.
 */
export function PatternsTab({
  tracks,
  ask,
  editor,
  visible,
  hasSelection,
}: {
  tracks: Tracks;
  ask: AskForToken;
  editor: RefObject<EditorHandle | null>;
  visible: boolean;
  hasSelection: boolean;
}) {
  const list = usePatternList(tracks.savedVersion, ask, visible);
  const [error, setError] = useState<string | null>(null);

  const report = (action: string, e: unknown) => {
    const code = e instanceof ApiError ? e.code : 'network';
    logTrackFailure(action, code);
    setError(trackErrorMessage(code));
  };

  const insert = async (name: string) => {
    setError(null);
    try {
      const pattern = await withOperatorToken(() => getTrack('patterns', name), ask);
      editor.current?.insert(pattern.code);
    } catch (e) {
      report('insert', e);
    }
  };

  const remove = async (name: string) => {
    setError(null);
    const failed = await tracks.remove('patterns', name);
    if (failed) setError(trackErrorMessage(failed));
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <Button
          size="sm"
          variant="outline"
          disabled={!hasSelection}
          aria-describedby="save-selection-hint"
          onClick={() => tracks.savePattern(editor.current?.getSelection() ?? '')}
        >
          Save selection as pattern
        </Button>
        <p id="save-selection-hint" className="text-xs text-muted-foreground">
          {hasSelection
            ? 'Saves exactly the selected code.'
            : 'Select code in the editor to save it as a pattern.'}
        </p>
      </div>
      <BrowseList
        label="Patterns"
        state={list.state}
        onReload={list.reload}
        error={error}
        renderMeta={(p) =>
          p.preview ? (
            <pre className="mt-1 overflow-hidden rounded bg-muted px-2 py-1 font-mono text-xs whitespace-pre-wrap break-all text-muted-foreground">
              {p.preview}
            </pre>
          ) : null
        }
        renderActions={(p) => (
          <>
            <Button size="sm" aria-label={`Insert ${p.name}`} onClick={() => void insert(p.name)}>
              Insert
            </Button>
            <Button
              size="sm"
              variant="outline"
              aria-label={`Rename ${p.name}`}
              onClick={() => tracks.rename('patterns', p.name)}
            >
              Rename
            </Button>
            <Button
              size="sm"
              variant="outline"
              aria-label={`Delete ${p.name}`}
              onClick={() => void remove(p.name)}
            >
              Delete
            </Button>
          </>
        )}
        empty={
          <p>
            No patterns yet. Select some code you want to reuse, such as a drum groove, and save it
            as a pattern.
          </p>
        }
      />
    </div>
  );
}
