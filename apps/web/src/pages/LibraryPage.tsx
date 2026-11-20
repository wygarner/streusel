import { Library } from 'lucide-react';
import type { AskForToken } from '../api/operator-token';
import { TrackList } from '../features/tracks/TrackList';
import type { Tracks } from '../features/tracks/useTracks';
import { useTrackList } from '../features/tracks/useTrackList';
import { EmptyState } from './EmptyState';
import { PageHeading } from './PageHeading';

/** Tracks saved from Create (#40). Lists never run code: Open loads it into Create's editor. */
export function LibraryPage({ tracks, ask }: { tracks: Tracks; ask: AskForToken }) {
  const list = useTrackList('library', tracks.savedVersion, ask);
  return (
    <div className="space-y-6">
      <PageHeading route="library" title="Library">
        Tracks you write by hand or with AI.
      </PageHeading>
      <TrackList
        section="library"
        state={list.state}
        onReload={list.reload}
        onOpen={tracks.open}
        onRename={tracks.rename}
        onDelete={tracks.remove}
        empty={
          <EmptyState icon={Library} title="Nothing saved yet" action="Go to Create">
            <p>Tracks you save in Create appear here.</p>
          </EmptyState>
        }
      />
    </div>
  );
}
