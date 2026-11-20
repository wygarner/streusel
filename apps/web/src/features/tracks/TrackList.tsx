import type { TrackSection } from '@streusel/shared';
import { useState, type ReactNode } from 'react';
import type { ClientErrorCode } from '../../api/client';
import { Alert } from '../../components/ui/alert';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { trackErrorMessage } from './messages';
import type { TrackListState } from './useTrackList';

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
const absolute = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** "2 minutes ago", "yesterday"…; older than a week shows the date. */
export function savedAgo(iso: string, now = Date.now()): string {
  const seconds = Math.round((Date.parse(iso) - now) / 1000);
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ['second', 60],
    ['minute', 60],
    ['hour', 24],
    ['day', 7],
  ];
  let value = seconds;
  for (const [unit, size] of steps) {
    if (Math.abs(value) < size) return relative.format(unit === 'second' ? 0 : value, unit);
    value = Math.round(value / size);
  }
  return absolute.format(new Date(iso));
}

type Action = (section: TrackSection, name: string) => Promise<ClientErrorCode | null> | void;

/**
 * A section's saved tracks: name (as text), last saved, Open, Rename and Delete. It never runs,
 * plays or previews code: a track's code only reaches the sandboxed player after Open and Play.
 */
export function TrackList({
  section,
  state,
  onReload,
  onOpen,
  onRename,
  onDelete,
  isNew,
  empty,
}: {
  section: TrackSection;
  state: TrackListState;
  onReload: () => void;
  onOpen: Action;
  onRename: Action;
  onDelete: Action;
  isNew?: (name: string) => boolean;
  empty: ReactNode;
}) {
  const [error, setError] = useState<ClientErrorCode | null>(null);

  const run = async (action: Action, name: string) => {
    setError(null);
    const result = await action(section, name);
    if (result) setError(result);
  };

  if (state.status === 'loading') {
    return (
      <p className="text-sm text-muted-foreground" role="status">
        Loading saved tracks…
      </p>
    );
  }
  if (state.status === 'error') {
    return (
      <Alert className="flex flex-wrap items-center justify-between gap-3">
        <span>{trackErrorMessage(state.code)}</span>
        <Button size="sm" variant="outline" onClick={onReload}>
          Retry
        </Button>
      </Alert>
    );
  }
  if (state.tracks.length === 0) return <>{empty}</>;

  return (
    <div className="space-y-3">
      {error && <Alert>{trackErrorMessage(error)}</Alert>}
      <Card className="p-0">
        <ul aria-label={section === 'library' ? 'Library tracks' : 'Imported tracks'}>
          {state.tracks.map((track) => (
            <li
              key={track.name}
              className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-4 py-3 last:border-b-0"
            >
              <div className="min-w-0 flex-1">
                <p className="font-medium break-words">
                  {track.name}
                  {isNew?.(track.name) && (
                    <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                      New
                    </span>
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  Saved{' '}
                  <time dateTime={track.savedAt} title={absolute.format(new Date(track.savedAt))}>
                    {savedAgo(track.savedAt)}
                  </time>
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  aria-label={`Open ${track.name}`}
                  onClick={() => void run(onOpen, track.name)}
                >
                  Open
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={`Rename ${track.name}`}
                  onClick={() => void run(onRename, track.name)}
                >
                  Rename
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={`Delete ${track.name}`}
                  onClick={() => void run(onDelete, track.name)}
                >
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
