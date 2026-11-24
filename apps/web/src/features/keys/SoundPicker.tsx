import { useId, useMemo, useState } from 'react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { PITCHED_GROUP_IDS, type CatalogGroup, type PitchedGroupId } from '../../protocol/player';
import { SOUND_GROUPS } from '../../sounds/sources';
import { filterCatalog } from '../sounds/filter';
import type { KeysSound } from './useKeys';

/** Only the pitched groups of the trusted catalog, available ones only. */
export function pitchedCatalog(catalog: readonly CatalogGroup[] | null): CatalogGroup[] {
  return (catalog ?? []).filter(
    (g) => g.status === 'ok' && (PITCHED_GROUP_IDS as readonly string[]).includes(g.id),
  );
}

const groupLabel = (id: string) => SOUND_GROUPS.find((g) => g.id === id)?.label ?? id;

/**
 * Picks the Keys sound (#100): a searchable list of the pitched sounds (synths, piano, General MIDI,
 * VCSL, wavetables). Drum machines and one-shot sample sets aren't listed.
 */
export function SoundPicker({
  catalog,
  active,
  loading,
  failed,
  disabled,
  onChoose,
}: {
  catalog: readonly CatalogGroup[] | null;
  active: KeysSound | null;
  loading: boolean;
  failed: KeysSound | null;
  disabled: boolean;
  onChoose(sound: KeysSound): void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const listId = useId();
  const groups = useMemo(() => filterCatalog(pitchedCatalog(catalog), query), [catalog, query]);

  return (
    <div className="relative">
      <Button
        size="sm"
        variant="outline"
        aria-expanded={open}
        aria-controls={listId}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="text-muted-foreground">Sound:</span>
        <span className="font-mono">{active?.name ?? '…'}</span>
        {loading && <span className="text-muted-foreground">(loading…)</span>}
      </Button>
      <p className="sr-only" role="status">
        {loading ? 'Loading the sound…' : ''}
      </p>
      {failed && (
        <p className="mt-1 text-xs text-destructive" role="alert">
          Couldn’t load {failed.name}.{active ? ` Still using ${active.name}.` : ''}
        </p>
      )}
      {open && (
        <div
          id={listId}
          className="absolute bottom-full left-0 z-30 mb-1 flex max-h-72 w-72 flex-col gap-2 rounded-md border border-border bg-card p-2 shadow-md"
        >
          <Input
            type="search"
            aria-label="Search pitched sounds"
            placeholder="Search sounds"
            value={query}
            autoFocus
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setOpen(false);
            }}
          />
          <div className="min-h-0 overflow-y-auto">
            {groups.length === 0 && <p className="p-1 text-sm">No sounds match.</p>}
            {groups.map((g) =>
              g.status === 'ok' ? (
                <section key={g.id} aria-label={groupLabel(g.id)}>
                  <h4 className="px-1 pt-1 text-xs font-semibold text-muted-foreground">
                    {groupLabel(g.id)}
                  </h4>
                  <ul>
                    {g.entries.map((e) => (
                      <li key={e.name}>
                        <button
                          type="button"
                          className="w-full rounded px-1 py-0.5 text-left font-mono text-sm hover:bg-muted focus:bg-muted focus:outline-none"
                          aria-current={
                            active?.group === g.id && active.name === e.name ? 'true' : undefined
                          }
                          onClick={() => {
                            onChoose({ group: g.id as PitchedGroupId, name: e.name });
                            setOpen(false);
                            setQuery('');
                          }}
                        >
                          {e.name}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null,
            )}
          </div>
        </div>
      )}
    </div>
  );
}
