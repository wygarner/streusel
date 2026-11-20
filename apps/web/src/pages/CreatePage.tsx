import { AiPanel } from '../features/ai/AiPanel';
import { PatternPanel } from '../features/editor/PatternPanel';
import type { Tracks } from '../features/tracks/useTracks';
import { Button } from '../components/ui/button';
import { PageHeading } from './PageHeading';

function trackLabel(current: Tracks['current']): string {
  if (current.kind === 'library') return current.name;
  if (current.kind === 'import-copy') return `Copy of import “${current.importName}”`;
  return 'Unsaved track';
}

/**
 * The editor, the sandboxed player, Write with AI, and the current track's Save and New (#40).
 * Audio conversion lives on Imports. The shell keeps this page mounted (hidden when inactive) and owns
 * its state, so editor text and an AI stream survive navigation.
 */
export function CreatePage({ active, tracks }: { active: boolean; tracks: Tracks }) {
  const { code, setCode, current, dirty, status } = tracks;
  return (
    <div hidden={!active} className="space-y-6">
      <PageHeading route="create" title="Create">
        Write Strudel patterns by hand or with AI.
      </PageHeading>
      <p className="text-sm" aria-live="polite">
        <span className="text-muted-foreground">Track: </span>
        <strong className="break-words">{trackLabel(current)}</strong>
        {current.kind === 'import-copy' && (
          <span className="text-muted-foreground">
            {' '}
            · Saving creates a new Library track; the import stays unchanged.
          </span>
        )}
        {dirty && current.kind !== 'import-copy' && (
          <span className="text-muted-foreground"> · Unsaved changes</span>
        )}
      </p>
      {status && (
        <p
          className={status.error ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}
          role={status.error ? 'alert' : 'status'}
        >
          {status.text}
        </p>
      )}
      <PatternPanel
        code={code}
        onCodeChange={setCode}
        active={active}
        trackActions={
          <>
            <Button variant="outline" onClick={() => void tracks.save()} disabled={!code.trim()}>
              Save
            </Button>
            <Button variant="outline" onClick={() => void tracks.newTrack()}>
              New
            </Button>
          </>
        }
      >
        <AiPanel code={code} onCode={setCode} />
      </PatternPanel>
    </div>
  );
}
