import { ChevronDown, ChevronRight } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import type { CatalogEntry, CatalogGroup, GroupId } from '../../protocol/player';
import { SOUND_GROUPS } from '../../sounds/sources';
import type { PlayerStatus, usePlayer } from '../player/usePlayer';
import { filterCatalog } from './filter';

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

type Player = Pick<
  ReturnType<typeof usePlayer>,
  'status' | 'catalog' | 'previewing' | 'preview' | 'stop'
>;

/**
 * Search, browse, preview and copy every sound a preview-only player registered: the Sounds page and
 * Create's Sounds tab (#46). Optional Insert puts the copy text at the editor's cursor. Names render as
 * text; previews ask the player for a fixed phrase and never send code.
 */
export function SoundBrowser({
  player,
  onInsert,
  onPreviewStart,
  headingLevel = 2,
  sticky = true,
}: {
  player: Player;
  /** Shown as an Insert button per sound (Create's Sounds tab). Returns the text actually inserted. */
  onInsert?: (entry: CatalogEntry) => string | null | undefined;
  /** Called before a preview starts, so other playback can stop (one sound at a time). */
  onPreviewStart?: () => void;
  headingLevel?: 2 | 3;
  /** Keep the search box at the top while scrolling the page. */
  sticky?: boolean;
}) {
  const { status, catalog, previewing, preview, stop } = player;
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<ReadonlySet<GroupId>>(() => new Set([SOUND_GROUPS[0]!.id]));
  // While searching, every group with matches starts open; this holds the ones closed during it.
  const [closedInSearch, setClosedInSearch] = useState<ReadonlySet<GroupId>>(() => new Set());
  const [notice, setNotice] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const searchId = useId();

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
    else {
      onPreviewStart?.();
      preview(group, entry.name);
    }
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

  const insert = onInsert
    ? (entry: CatalogEntry) => {
        const inserted = onInsert(entry);
        if (inserted) setNotice(`Inserted ${inserted}.`);
      }
    : undefined;

  const clear = () => {
    setQuery('');
    setClosedInSearch(new Set());
    searchRef.current?.focus();
  };

  return (
    <div className="space-y-4">
      <div
        className={
          sticky
            ? 'sticky top-0 z-10 -mx-5 -mt-5 space-y-2 rounded-t-lg bg-card px-5 pt-5 pb-2'
            : 'space-y-2'
        }
      >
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
              onInsert={insert}
              headingLevel={headingLevel}
            />
          ))}
        </div>
      )}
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
  onInsert,
  headingLevel,
}: {
  group: CatalogGroup;
  open: boolean;
  onToggle: () => void;
  ready: boolean;
  stateOf: (group: GroupId, entry: CatalogEntry) => PreviewState;
  onPreview: (group: GroupId, entry: CatalogEntry) => void;
  onCopy: (entry: CatalogEntry) => void;
  onInsert?: (entry: CatalogEntry) => void;
  headingLevel: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const listId = useId();
  const label = LABELS.get(group.id) ?? group.id;
  const Chevron = open ? ChevronDown : ChevronRight;
  if (group.status !== 'ok') {
    return (
      <div className="py-2">
        <Heading className="flex items-center gap-2 py-2 pl-6 font-semibold">
          <span>{label}</span>
          <span className="text-sm font-normal text-muted-foreground">Unavailable right now</span>
        </Heading>
      </div>
    );
  }
  return (
    <div className="py-2">
      <Heading>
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
      </Heading>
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
                  {onInsert && (
                    <Button
                      size="sm"
                      aria-label={`Insert ${entry.name}`}
                      onClick={() => onInsert(entry)}
                    >
                      Insert
                    </Button>
                  )}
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
