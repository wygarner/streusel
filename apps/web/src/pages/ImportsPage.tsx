import { FileAudio } from 'lucide-react';
import { ConvertPanel } from '../features/convert/ConvertPanel';
import type { useConversion } from '../features/convert/useConversion';
import { TrackList } from '../features/tracks/TrackList';
import type { Tracks } from '../features/tracks/useTracks';
import { useTrackList } from '../features/tracks/useTrackList';
import { EmptyState } from './EmptyState';
import { PageHeading } from './PageHeading';

/**
 * Audio conversion, and the tracks it saved (#40). Shows no jobs, filenames or upload history:
 * Streusel keeps none (architecture.md § No audio retention). Imports are read-only: Open loads a copy.
 */
export function ImportsPage({
  tracks,
  conversion,
}: {
  tracks: Tracks;
  conversion: ReturnType<typeof useConversion>;
}) {
  const list = useTrackList('imports', tracks.savedVersion);
  return (
    <div className="space-y-6">
      <PageHeading route="imports" title="Imports">
        Tracks you convert from audio. Each conversion is saved here automatically.
      </PageHeading>
      <ConvertPanel
        state={conversion.state}
        availability={conversion.availability}
        onCheckAvailability={() => void conversion.checkAvailability()}
        onStart={(file) => void conversion.start(file)}
        onReset={conversion.reset}
        onRetrySave={() => void conversion.retrySave()}
        onOpenSaved={(name) => void tracks.open('imports', name)}
        onOpenUnsaved={(source) => void tracks.openUnsaved(source)}
      />
      <TrackList
        section="imports"
        state={list.state}
        onReload={list.reload}
        onOpen={tracks.open}
        onRename={tracks.rename}
        onDelete={tracks.remove}
        isNew={(name) => tracks.newImports.has(name)}
        empty={
          <EmptyState icon={FileAudio} title="Nothing saved yet">
            <p>Convert an audio file above. The result is saved here as a track.</p>
            <p>Your uploaded audio is deleted as soon as its conversion finishes.</p>
          </EmptyState>
        }
      />
    </div>
  );
}
