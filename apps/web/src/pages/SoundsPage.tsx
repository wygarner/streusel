import { ChevronDown, ChevronRight } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { PlayerFrame } from '../features/player/PlayerFrame';
import { usePlayer, type PlayerStatus } from '../features/player/usePlayer';
import { filterCatalog } from '../features/sounds/filter';
import type { CatalogEntry, CatalogGroup, GroupId } from '../protocol/player';
import { SOUND_GROUPS } from '../sounds/sources';
import { PageHeading } from './PageHeading';

type PreviewState = 'idle' | 'loading' | 'playing' | 'failed';

const PREVIEW_STATE: Record<PlayerStatus['kind'], PreviewState> = {
  loading: 'idle',
  ready: 'idle',
  starting: 'loading',
  audio_blocked: 'loading',
  playing: 'playing',
  error: 'failed',
};

const LABELS = new Map(SOUND_GROUPS.map((g) => [g.id, g.label]));

/** The text to paste into a pattern: a bank is used as `.bank("Name")`, anything else by its name. */
export function copyText(entry: CatalogEntry): string {
  return entry.drums ? `.bank(${JSON.stringify(entry.name)})` : entry.name;
}

/**
 * Browse, search, preview and copy every sound the player has registered (product doc:
 * strudel-sound-parity). Previews run in this page's own sandboxed player, which only ever receives
 * `preview` and `stop`, never code. The page makes no API calls and stores nothing.
 */
export function SoundsPage({ active }: { active: boolean }) {
  const { frameRef, status, catalog, previewing, preview, stop } = usePlayer();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<ReadonlySet<GroupId>>(() => new Set([SOUND_GROUPS[0]!.id]));
  // While searching, every group with matches starts open; this holds the ones closed during it.
  const [closedInSearch, setClosedInSearch] = useState<ReadonlySet<GroupId>>(() => new Set());
  const [notice, setNotice] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const searchId = useId();

  // Stop only on leaving (active → inactive), so no sound plays without its controls on screen.
  const wasActive = useRef(active);
  useEffect(() => {
    if (wasActive.current && !active) stop();
    wasActive.current = active;
  }, [active, stop]);

  const searching = query.trim().length > 0;
  const groups = useMemo(() => {
    if (!catalog) return null;
    const ordered = SOUND_GROUPS.flatMap((g) => catalog.find((c) => c.id === g.id) ?? []);
    return filterCatalog(ordered, query);
  }, [catalog, query]);

  const isOpen = (id: GroupId) => (searching ? !closedInSearch.has(id) : open.has(id));
  const toggle = (id: GroupId) => {
    const flip = (set: ReadonlySet<GroupId>) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    };
    if (searching) setClosedInSearch(flip);
    else setOpen(flip);
  };

  const ready = status.kind !== 'loading';
  const stateOf = (group: GroupId, entry: CatalogEntry): PreviewState =>
    previewing?.group === group && previewing.name === entry.name
      ? PREVIEW_STATE[status.kind]
      : 'idle';

  // Announce a failed preview once, in the shared status region.
  useEffect(() => {
    if (status.kind === 'error' && previewing) setNotice(`Couldn’t play ${previewing.name}.`);
  }, [status, previewing]);

  const onPreview = (group: GroupId, entry: CatalogEntry) => {
    const state = stateOf(group, entry);
    if (state === 'loading' || state === 'playing') stop();
    else preview(group, entry.name);
  };

  const onCopy = async (entry: CatalogEntry) => {
    const text = copyText(entry);
    try {
      await navigator.clipboard.writeText(text);
      setNotice(`Copied ${text} to the clipboard.`);
    } catch {
      setNotice(`Couldn’t copy. Select ${text} and copy it by hand.`);
    }
  };

  const clear = () => {
    setQuery('');
    setClosedInSearch(new Set());
    searchRef.current?.focus();
  };

  return (
    <div hidden={!active} className="space-y-6">
      <PageHeading route="sounds" title="Sounds">
        Every sound the player can use. Preview one, then copy its name into a pattern.{' '}
        <a className="underline" href="#credits">
          Credits
        </a>
      </PageHeading>

      <Card aria-label="Sound list" className="space-y-4">
        <div className="sticky top-0 z-10 -mx-5 -mt-5 space-y-2 rounded-t-lg bg-card px-5 pt-5 pb-2">
          <label htmlFor={searchId} className="text-sm font-medium">
            Search sounds
          </label>
          <Input
            id={searchId}
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setClosedInSearch(new Set());
            }}
            autoComplete="off"
            spellCheck={false}
          />
          <p className="min-h-5 text-sm text-muted-foreground" role="status">
            {notice}
          </p>
        </div>

        {groups === null ? (
          <p className="text-sm text-muted-foreground">Loading sounds…</p>
        ) : groups.length === 0 ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm">No sounds match.</p>
            <Button variant="outline" size="sm" onClick={clear}>
              Clear search
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {groups.map((group) => (
              <SoundGroup
                key={group.id}
                group={group}
                open={isOpen(group.id)}
                onToggle={() => toggle(group.id)}
                ready={ready}
                stateOf={stateOf}
                onPreview={onPreview}
                onCopy={(entry) => void onCopy(entry)}
              />
            ))}
          </div>
        )}

        <PlayerFrame
          frameRef={frameRef}
          title="Sound preview player"
          blocked={status.kind === 'audio_blocked'}
        />
      </Card>

      <Card aria-labelledby="credits">
        <h2 id="credits" tabIndex={-1} className="mb-3 text-lg font-semibold">
          Credits
        </h2>
        <p className="mb-3 text-sm text-muted-foreground">
          Your browser loads each collection from its authors’ own repository, pinned to one
          revision. Streusel doesn’t host or copy any of these sounds.
        </p>
        <ul className="space-y-2 text-sm">
          {SOUND_GROUPS.map(({ id, label, credit }) => (
            <li key={id}>
              <span className="font-medium">{label}:</span>{' '}
              <a className="underline break-all" href={credit.repoUrl} rel="noreferrer">
                {credit.name}
              </a>
              {', '}
              {credit.license === 'none declared' ? 'no license declared' : credit.license}
              {credit.attribution && `, by ${credit.attribution}`}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function SoundGroup({
  group,
  open,
  onToggle,
  ready,
  stateOf,
  onPreview,
  onCopy,
}: {
  group: CatalogGroup;
  open: boolean;
  onToggle: () => void;
  ready: boolean;
  stateOf: (group: GroupId, entry: CatalogEntry) => PreviewState;
  onPreview: (group: GroupId, entry: CatalogEntry) => void;
  onCopy: (entry: CatalogEntry) => void;
}) {
  const listId = useId();
  const label = LABELS.get(group.id) ?? group.id;
  const Chevron = open ? ChevronDown : ChevronRight;
  if (group.status !== 'ok') {
    return (
      <div className="py-2">
        <h2 className="flex items-center gap-2 py-2 pl-6 font-semibold">
          <span>{label}</span>
          <span className="text-sm font-normal text-muted-foreground">Unavailable right now</span>
        </h2>
      </div>
    );
  }
  return (
    <div className="py-2">
      <h2>
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-md py-2 text-left font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-expanded={open}
          aria-controls={listId}
          onClick={onToggle}
        >
          <Chevron className="size-4 shrink-0" aria-hidden />
          <span>{label}</span>
          <span className="text-sm font-normal text-muted-foreground">{group.entries.length}</span>
        </button>
      </h2>
      <div id={listId} hidden={!open}>
        <ul className="pl-6">
          {group.entries.map((entry) => {
            const state = stateOf(group.id, entry);
            return (
              <li key={entry.name} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
                <span className="min-w-0 font-mono text-sm break-all">
                  {entry.name}
                  {entry.variants && entry.variants > 1 && (
                    <span className="text-muted-foreground"> · {entry.variants}</span>
                  )}
                </span>
                {entry.drums && (
                  <span className="min-w-0 font-mono text-xs text-muted-foreground break-words">
                    {entry.drums.join(' ')}
                  </span>
                )}
                {state === 'failed' && (
                  <span className="text-sm text-destructive">Couldn’t play this sound</span>
                )}
                <span className="ml-auto flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!ready}
                    aria-label={
                      state === 'playing' ? `Stop ${entry.name}` : `Preview ${entry.name}`
                    }
                    onClick={() => onPreview(group.id, entry)}
                  >
                    {state === 'loading' ? 'Loading…' : state === 'playing' ? 'Stop' : 'Preview'}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Copy ${entry.name}`}
                    onClick={() => onCopy(entry)}
                  >
                    Copy
                  </Button>
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
