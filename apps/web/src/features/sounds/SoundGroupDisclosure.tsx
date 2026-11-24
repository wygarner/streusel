import { ChevronDown, ChevronRight } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { GroupId } from '../../protocol/player';

/** Shared non-search and search-time expansion state for Sounds and the Keys picker. */
export function useSoundGroupDisclosure(initialOpen: GroupId | undefined, searching: boolean) {
  const [open, setOpen] = useState<ReadonlySet<GroupId>>(() => new Set());
  const [closedInSearch, setClosedInSearch] = useState<ReadonlySet<GroupId>>(() => new Set());
  const initialized = useRef(false);

  useEffect(() => {
    if (initialized.current || !initialOpen) return;
    initialized.current = true;
    setOpen(new Set([initialOpen]));
  }, [initialOpen]);

  const flip = (set: ReadonlySet<GroupId>, id: GroupId) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  };
  const isOpen = (id: GroupId) => (searching ? !closedInSearch.has(id) : open.has(id));
  const toggle = (id: GroupId) => {
    if (searching) setClosedInSearch((current) => flip(current, id));
    else setOpen((current) => flip(current, id));
  };
  const resetSearch = () => setClosedInSearch(new Set());

  return { isOpen, toggle, resetSearch };
}

/** The shared accessible group shell; each surface supplies its own entry actions. */
export function SoundGroupDisclosure({
  label,
  count,
  open,
  onToggle,
  headingLevel,
  children,
}: {
  label: string;
  count: number;
  open: boolean;
  onToggle(): void;
  headingLevel: 2 | 3;
  children: ReactNode;
}) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const listId = useId();
  const Chevron = open ? ChevronDown : ChevronRight;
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
          <span className="text-sm font-normal text-muted-foreground" aria-hidden="true">
            {count}
          </span>
        </button>
      </Heading>
      <div id={listId} hidden={!open}>
        {children}
      </div>
    </div>
  );
}
