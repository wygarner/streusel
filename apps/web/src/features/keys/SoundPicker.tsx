import { useMemo, useRef, useState } from 'react';
import { Button } from '../../components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/dialog';
import { Input } from '../../components/ui/input';
import {
  isKeysSound,
  KeysSound as KeysSoundSchema,
  type CatalogGroup,
  type KeysSound,
} from '../../protocol/player';
import { SOUND_GROUPS } from '../../sounds/sources';
import { filterCatalog } from '../sounds/filter';
import { SoundGroupDisclosure, useSoundGroupDisclosure } from '../sounds/SoundGroupDisclosure';

/** Eligible entries only, in the product catalog order; the pair schema is the sole allowlist. */
export function keysCatalog(catalog: readonly CatalogGroup[] | null): CatalogGroup[] {
  return SOUND_GROUPS.flatMap(({ id }) => {
    const group = catalog?.find((candidate) => candidate.id === id);
    if (!group || group.status !== 'ok') return [];
    const entries = group.entries.filter((entry) => isKeysSound({ group: id, name: entry.name }));
    return entries.length > 0 ? [{ ...group, entries }] : [];
  });
}

const groupLabel = (id: string) => SOUND_GROUPS.find((g) => g.id === id)?.label ?? id;

/**
 * Picks the Keys sound (#100, #113): a modal with collapsible groups of eligible pitched sounds.
 * `jvbass` is the sole curated Dirt entry; drum machines and other one-shot sets aren't listed.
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
  const trigger = useRef<HTMLButtonElement>(null);
  const eligible = useMemo(() => keysCatalog(catalog), [catalog]);
  const groups = useMemo(() => filterCatalog(eligible, query), [eligible, query]);
  const searching = query.trim().length > 0;
  const disclosure = useSoundGroupDisclosure(eligible[0]?.id, searching);
  const choose = (sound: KeysSound) => {
    onChoose(sound);
    setOpen(false);
  };

  return (
    <div>
      <Button
        ref={trigger}
        size="sm"
        variant="outline"
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen(true)}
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
      {/* A modal (#107), so the drawer's scroll area can't clip the list. Escape closes it and focus
          returns to the Sound button. */}
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            setQuery('');
            disclosure.resetSearch();
          }
        }}
      >
        <DialogContent
          className="flex max-h-[min(36rem,calc(100dvh-2rem))] flex-col gap-3 p-4"
          // Radix returns focus only to its own Trigger: send it back to the Sound button.
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            trigger.current?.focus();
          }}
        >
          <DialogTitle className="text-base font-semibold">Choose a sound</DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            Pitched sounds only, including the curated Dirt instrument jvbass.
          </DialogDescription>
          <Input
            type="search"
            aria-label="Search pitched sounds"
            placeholder="Search sounds"
            value={query}
            autoFocus
            onChange={(e) => {
              setQuery(e.target.value);
              disclosure.resetSearch();
            }}
          />
          <div className="min-h-0 flex-1 overflow-y-auto" aria-label="Sounds" role="region">
            {groups.length === 0 && (
              <div className="flex items-center gap-3 p-1">
                <p className="text-sm">No sounds match.</p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setQuery('');
                    disclosure.resetSearch();
                  }}
                >
                  Clear search
                </Button>
              </div>
            )}
            {groups.map((g) =>
              g.status === 'ok' ? (
                <SoundGroupDisclosure
                  key={g.id}
                  label={groupLabel(g.id)}
                  count={g.entries.length}
                  open={disclosure.isOpen(g.id)}
                  onToggle={() => disclosure.toggle(g.id)}
                  headingLevel={3}
                >
                  <ul className="pl-6">
                    {g.entries.map((e) => {
                      const current = active?.group === g.id && active.name === e.name;
                      return (
                        <li key={e.name}>
                          <button
                            type="button"
                            className="w-full rounded px-2 py-1 text-left font-mono text-sm hover:bg-muted focus:bg-muted focus:outline-none aria-[current=true]:font-semibold"
                            aria-current={current ? 'true' : undefined}
                            onClick={() =>
                              choose(KeysSoundSchema.parse({ group: g.id, name: e.name }))
                            }
                          >
                            {e.name}
                            {current && <span className="sr-only"> (in use)</span>}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </SoundGroupDisclosure>
              ) : null,
            )}
          </div>
          <div className="flex justify-end">
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
