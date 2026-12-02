import { SearchQuery } from '@codemirror/search';
import {
  ArrowDown,
  ArrowUp,
  CaseSensitive,
  ChevronDown,
  ChevronRight,
  Regex,
  Replace,
  ReplaceAll,
  WholeWord,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '../../lib/utils';

/** Matches of the current query (#187). `current` is null when the selection isn't on a match. */
export interface MatchCount {
  total: number;
  current: number | null;
  /** True when counting stopped at the limit and there are more matches. */
  capped: boolean;
}

export interface FindWidgetProps {
  query: SearchQuery;
  /** Null when the query is empty or invalid. */
  count: MatchCount | null;
  readOnly: boolean;
  /** Bumped when the widget should open its replace row and focus it (Mod-Alt-F). */
  replaceRequest: number;
  mod: string;
  onQuery(query: SearchQuery): void;
  onNext(): void;
  onPrevious(): void;
  onReplace(): void;
  onReplaceAll(): void;
  onClose(): void;
  /** Runs the editor's search-panel key bindings (Escape, Mod-F, F3, Mod-G). True when one ran. */
  onScopeKey(event: globalThis.KeyboardEvent): boolean;
}

export function countText(query: SearchQuery, count: MatchCount | null): string {
  if (!count || query.search === '') return '';
  if (count.total === 0) return 'No results';
  return `${count.current ?? '?'} of ${count.total}${count.capped ? '+' : ''}`;
}

function withQuery(query: SearchQuery, change: Partial<SearchQuery>): SearchQuery {
  return new SearchQuery({
    search: query.search,
    caseSensitive: query.caseSensitive,
    literal: query.literal,
    regexp: query.regexp,
    wholeWord: query.wholeWord,
    replace: query.replace,
    ...change,
  });
}

function IconButton({
  icon: Icon,
  label,
  shortcut,
  pressed,
  disabled,
  onClick,
  className,
}: {
  icon: LucideIcon;
  label: string;
  shortcut?: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick(): void;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={shortcut ? `${label} (${shortcut})` : label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'inline-flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40',
        pressed && 'bg-primary/20 text-foreground ring-1 ring-primary/60 hover:bg-primary/25',
        className,
      )}
    >
      <Icon className="size-4" aria-hidden />
    </button>
  );
}

function Field({
  children,
  invalid,
  disabled,
}: {
  children: ReactNode;
  invalid?: boolean;
  disabled?: boolean;
}) {
  return (
    <div
      className={cn(
        'flex h-7 min-w-0 flex-1 items-center gap-0.5 rounded border border-border bg-background pr-0.5 focus-within:border-ring',
        invalid && 'border-destructive focus-within:border-destructive',
        disabled && 'opacity-50',
      )}
    >
      {children}
    </div>
  );
}

const inputClass =
  'h-full min-w-0 flex-1 bg-transparent px-1.5 text-[13px] text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed';

/**
 * Find and replace laid out like VS Code's find widget (#187), styled with the app's tokens. Rendered
 * by `find-widget.ts` inside CodeMirror's search panel; CodeMirror owns the query and the commands.
 */
export function FindWidget(props: FindWidgetProps) {
  const { query, count, readOnly, replaceRequest, mod } = props;
  const [replaceOpen, setReplaceOpen] = useState(false);
  // Local text so typing never waits on the editor round trip; synced when the query changes outside.
  const [search, setSearch] = useState(query.search);
  const [replace, setReplace] = useState(query.replace);
  useEffect(() => setSearch(query.search), [query.search]);
  useEffect(() => setReplace(query.replace), [query.replace]);

  const replaceField = useRef<HTMLInputElement>(null);
  const handled = useRef(0);
  const focusReplace = useRef(false);
  useEffect(() => {
    if (replaceRequest === handled.current) return;
    handled.current = replaceRequest;
    focusReplace.current = true;
    setReplaceOpen(true);
  }, [replaceRequest]);
  // The shortcut focuses the replace field; the chevron leaves focus where it is.
  useEffect(() => {
    if (!replaceOpen || !focusReplace.current) return;
    focusReplace.current = false;
    replaceField.current?.focus();
  }, [replaceOpen, replaceRequest]);

  const invalid = query.regexp && query.search !== '' && !query.valid;
  const text = countText(query, count);
  const hasMatches = !!count && count.total > 0;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (props.onScopeKey(e.nativeEvent)) {
      e.preventDefault();
      return;
    }
    if (e.key !== 'Enter') return;
    const target = e.target as HTMLElement;
    if (target.dataset.field === 'find') {
      e.preventDefault();
      if (e.shiftKey) props.onPrevious();
      else props.onNext();
    } else if (target.dataset.field === 'replace') {
      e.preventDefault();
      props.onReplace();
    }
  };

  return (
    <div
      role="search"
      aria-label="Find and replace"
      onKeyDown={onKeyDown}
      className="flex max-w-full items-stretch gap-0.5 rounded-md border border-border bg-card p-1 text-foreground shadow-lg"
    >
      <IconButton
        icon={replaceOpen ? ChevronDown : ChevronRight}
        label={replaceOpen ? 'Hide replace' : 'Show replace'}
        shortcut={`${mod}+Alt+F`}
        onClick={() => setReplaceOpen((open) => !open)}
        className="h-auto"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-w-0 items-center gap-1">
          <Field invalid={invalid}>
            <input
              main-field="true"
              data-field="find"
              aria-label="Find"
              aria-invalid={invalid || undefined}
              placeholder="Find"
              spellCheck={false}
              className={inputClass}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                props.onQuery(withQuery(query, { search: e.target.value }));
              }}
            />
            <IconButton
              icon={CaseSensitive}
              label="Match case"
              pressed={query.caseSensitive}
              onClick={() =>
                props.onQuery(withQuery(query, { caseSensitive: !query.caseSensitive }))
              }
            />
            <IconButton
              icon={WholeWord}
              label="Match whole word"
              pressed={query.wholeWord}
              onClick={() => props.onQuery(withQuery(query, { wholeWord: !query.wholeWord }))}
            />
            <IconButton
              icon={Regex}
              label="Use regular expression"
              pressed={query.regexp}
              onClick={() => props.onQuery(withQuery(query, { regexp: !query.regexp }))}
            />
          </Field>
          <span
            role="status"
            aria-live="polite"
            className={cn(
              'w-[4.75rem] shrink-0 truncate px-1 text-xs tabular-nums text-muted-foreground',
              text === 'No results' && 'text-destructive',
            )}
          >
            {text}
          </span>
          <IconButton
            icon={ArrowUp}
            label="Previous match"
            shortcut="Shift+Enter"
            disabled={!hasMatches}
            onClick={props.onPrevious}
          />
          <IconButton
            icon={ArrowDown}
            label="Next match"
            shortcut="Enter"
            disabled={!hasMatches}
            onClick={props.onNext}
          />
          <IconButton icon={X} label="Close" shortcut="Escape" onClick={props.onClose} />
        </div>
        {replaceOpen && (
          <div className="flex min-w-0 items-center gap-1">
            <Field disabled={readOnly}>
              <input
                ref={replaceField}
                data-field="replace"
                aria-label="Replace"
                placeholder="Replace"
                spellCheck={false}
                disabled={readOnly}
                className={inputClass}
                value={replace}
                onChange={(e) => {
                  setReplace(e.target.value);
                  props.onQuery(withQuery(query, { replace: e.target.value }));
                }}
              />
            </Field>
            <IconButton
              icon={Replace}
              label="Replace"
              shortcut="Enter"
              disabled={readOnly || !hasMatches}
              onClick={props.onReplace}
            />
            <IconButton
              icon={ReplaceAll}
              label="Replace all"
              disabled={readOnly || !hasMatches}
              onClick={props.onReplaceAll}
            />
            {/* Makes the replace field as wide as the find field, as in VS Code. */}
            <span className="w-[6.5rem] shrink-0" aria-hidden />
          </div>
        )}
      </div>
    </div>
  );
}
