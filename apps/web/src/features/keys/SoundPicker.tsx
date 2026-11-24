import { useMemo, useRef, useState } from 'react';
import { Button } from '../../components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/dialog';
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
 * Picks the Keys sound (#100): a modal with a searchable list of the pitched sounds (synths, piano,
 * General MIDI, VCSL, wavetables). Drum machines and one-shot sample sets aren't listed.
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
  const groups = useMemo(() => filterCatalog(pitchedCatalog(catalog), query), [catalog, query]);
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
          if (!next) setQuery('');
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
            Pitched sounds only: synths, piano, General MIDI, VCSL and wavetables.
          </DialogDescription>
          <Input
            type="search"
            aria-label="Search pitched sounds"
            placeholder="Search sounds"
            value={query}
            autoFocus
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="min-h-0 flex-1 overflow-y-auto" aria-label="Sounds" role="region">
            {groups.length === 0 && <p className="p-1 text-sm">No sounds match.</p>}
            {groups.map((g) =>
              g.status === 'ok' ? (
                <section key={g.id} aria-label={groupLabel(g.id)}>
                  <h3 className="px-1 pt-2 text-xs font-semibold text-muted-foreground">
                    {groupLabel(g.id)}
                  </h3>
                  <ul>
                    {g.entries.map((e) => {
                      const current = active?.group === g.id && active.name === e.name;
                      return (
                        <li key={e.name}>
                          <button
                            type="button"
                            className="w-full rounded px-2 py-1 text-left font-mono text-sm hover:bg-muted focus:bg-muted focus:outline-none aria-[current=true]:font-semibold"
                            aria-current={current ? 'true' : undefined}
                            onClick={() => choose({ group: g.id as PitchedGroupId, name: e.name })}
                          >
                            {e.name}
                            {current && <span className="sr-only"> (in use)</span>}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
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
