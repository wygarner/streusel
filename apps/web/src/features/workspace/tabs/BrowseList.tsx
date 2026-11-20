import type { TrackSummary } from '@streusel/shared';
import { useId, useState, type ReactNode } from 'react';
import { Alert } from '../../../components/ui/alert';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { trackErrorMessage } from '../../tracks/messages';
import { savedAgo } from '../../tracks/TrackList';
import type { ListState } from '../../tracks/useTrackList';

/** Case-insensitive match on any part of a name (Tracks, Imports and Patterns tabs). */
export function matchesSearch(name: string, query: string): boolean {
  const q = query.trim().toLocaleLowerCase();
  return q === '' || name.toLocaleLowerCase().includes(q);
}

/**
 * A searchable saved list inside the side panel. Names and previews render as text only: nothing here
 * evaluates, plays or previews code (product doc § Inserting and opening).
 */
export function BrowseList<T extends TrackSummary>({
  label,
  state,
  onReload,
  renderMeta,
  renderActions,
  empty,
  footer,
  error,
}: {
  /** The list's accessible name, e.g. "Library tracks". */
  label: string;
  state: ListState<T>;
  onReload: () => void;
  renderMeta?: (item: T) => ReactNode;
  renderActions: (item: T) => ReactNode;
  empty: ReactNode;
  footer?: ReactNode;
  /** An action's failure, shown above the list. */
  error?: string | null;
}) {
  const [query, setQuery] = useState('');
  const searchId = useId();

  let body: ReactNode;
  if (state.status === 'loading') {
    body = (
      <p className="text-sm text-muted-foreground" role="status">
        Loading…
      </p>
    );
  } else if (state.status === 'error') {
    body = (
      <Alert className="flex flex-wrap items-center justify-between gap-2">
        <span>{trackErrorMessage(state.code)}</span>
        <Button size="sm" variant="outline" onClick={onReload}>
          Retry
        </Button>
      </Alert>
    );
  } else if (state.tracks.length === 0) {
    body = <div className="text-sm text-muted-foreground">{empty}</div>;
  } else {
    const shown = state.tracks.filter((t) => matchesSearch(t.name, query));
    body =
      shown.length === 0 ? (
        <p className="text-sm text-muted-foreground" role="status">
          Nothing matches “{query.trim()}”.{' '}
          <button type="button" className="underline" onClick={() => setQuery('')}>
            Clear search
          </button>
        </p>
      ) : (
        <ul aria-label={label} className="divide-y divide-border">
          {shown.map((item) => (
            <li key={item.name} className="space-y-2 py-3">
              <div>
                <p className="text-sm font-medium break-words">{item.name}</p>
                <p className="text-xs text-muted-foreground">
                  Saved <time dateTime={item.savedAt}>{savedAgo(item.savedAt)}</time>
                </p>
                {renderMeta?.(item)}
              </div>
              <div className="flex flex-wrap gap-2">{renderActions(item)}</div>
            </li>
          ))}
        </ul>
      );
  }

  return (
    <div className="space-y-3">
      <label htmlFor={searchId} className="sr-only">
        Search {label}
      </label>
      <Input
        id={searchId}
        type="search"
        placeholder="Search by name"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {error && <Alert>{error}</Alert>}
      {body}
      {footer}
    </div>
  );
}
