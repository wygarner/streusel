import type { ReferenceFunction } from '@streusel/strudel-docs';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { Alert } from '../../../components/ui/alert';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { loadDocs } from '../../docs/loadDocs';
import type { EditorHandle } from '../../editor/CodeEditor';
import { FunctionLink, renderDescription } from './renderDescription';

type Docs = Awaited<ReturnType<typeof loadDocs>>;
type View = { view: 'list' } | { view: 'detail'; name: string };
interface Entry {
  view: View;
  /** The panel's scroll position when the user left this view (restored by Back). */
  scrollTop: number;
}

/**
 * Reference (#88): browse, search and read Strudel's function reference at the player's pinned
 * version, and Copy or Insert examples. Content is bundled (no network beyond the app's own chunk) and
 * rendered as text: nothing here evaluates or plays code. State lives in memory only.
 */
/** A request from outside the tab (the editor's hover docs, #178) to open one function. */
export interface ReferenceRequest {
  name: string;
  /** Increases with each request, so asking for the same function twice opens it again. */
  seq: number;
}

export function ReferenceTab({
  editor,
  request,
}: {
  editor: RefObject<EditorHandle | null>;
  request?: ReferenceRequest | null;
}) {
  const [docs, setDocs] = useState<Docs | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');
  const [stack, setStack] = useState<Entry[]>([{ view: { view: 'list' }, scrollTop: 0 }]);
  const [notice, setNotice] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const restore = useRef<{ scrollTop: number; focus: string | null } | null>(null);
  const searchId = useId();

  const load = useCallback(() => {
    setFailed(false);
    loadDocs().then(setDocs, () => {
      console.warn('reference: load failed');
      setFailed(true);
    });
  }, []);
  useEffect(load, [load]);

  const scroller = () => root.current?.closest<HTMLElement>('[role="tabpanel"]') ?? null;
  const current = stack[stack.length - 1]!.view;

  const open = (name: string) => {
    const top = scroller()?.scrollTop ?? 0;
    setStack((s) => [
      ...s.slice(0, -1),
      { ...s[s.length - 1]!, scrollTop: top },
      { view: { view: 'detail', name }, scrollTop: 0 },
    ]);
    setNotice('');
    restore.current = { scrollTop: 0, focus: 'heading' };
  };

  // Open in Reference from a hover card: once the docs are loaded, push the function like a link in
  // the tab would, so Back returns to whatever the tab showed before.
  const handled = useRef(0);
  useEffect(() => {
    if (!docs || !request || request.seq === handled.current) return;
    handled.current = request.seq;
    const name = docs.resolveFunction(request.name);
    if (!name || (current.view === 'detail' && current.name === name)) return;
    open(name);
  });

  const back = () => {
    if (stack.length < 2) return;
    const leaving = current.view === 'detail' ? current.name : null;
    const previous = stack[stack.length - 2]!;
    setStack((s) => s.slice(0, -1));
    setNotice('');
    restore.current = {
      scrollTop: previous.scrollTop,
      focus: previous.view.view === 'list' && leaving ? `fn:${leaving}` : 'heading',
    };
  };

  // After a view change: put the scroll position back and move focus to the new view.
  useLayoutEffect(() => {
    const r = restore.current;
    if (!r) return;
    restore.current = null;
    const panel = scroller();
    if (panel) panel.scrollTop = r.scrollTop;
    const target =
      r.focus === 'heading'
        ? root.current?.querySelector<HTMLElement>('[data-reference-heading]')
        : root.current?.querySelector<HTMLElement>(`[data-fn="${CSS.escape(r.focus ?? '')}"]`);
    target?.focus({ preventScroll: true });
  }, [stack]);

  if (failed)
    return (
      <Alert>
        Couldn’t load the reference.{' '}
        <Button size="sm" variant="outline" onClick={load}>
          Try again
        </Button>
      </Alert>
    );
  if (!docs) return <p className="text-sm text-muted-foreground">Loading reference…</p>;

  return (
    <div ref={root} className="space-y-4">
      {current.view === 'list' ? (
        <FunctionList
          docs={docs}
          query={query}
          onQuery={setQuery}
          onOpen={open}
          searchId={searchId}
        />
      ) : (
        <FunctionDetail
          docs={docs}
          name={current.name}
          onOpen={open}
          onBack={back}
          notice={notice}
          onCopy={async (code) => {
            try {
              await navigator.clipboard.writeText(code);
              setNotice('Copied the example to the clipboard.');
            } catch {
              setNotice('Couldn’t copy. Select the example and copy it by hand.');
            }
          }}
          onInsert={(code) => {
            editor.current?.insert(code);
            setNotice('');
          }}
        />
      )}
    </div>
  );
}

function FunctionList({
  docs,
  query,
  onQuery,
  onOpen,
  searchId,
}: {
  docs: Docs;
  query: string;
  onQuery: (q: string) => void;
  onOpen: (name: string) => void;
  searchId: string;
}) {
  const all = docs.listFunctions();
  const byName = useMemo(() => new Map(all.map((f) => [f.name, f])), [all]);
  const groups = useMemo(() => {
    const map = new Map<string, ReferenceFunction[]>();
    for (const f of all) map.set(f.topic, [...(map.get(f.topic) ?? []), f]);
    return [...map.entries()].sort(([a], [b]) =>
      a === docs.OTHER_TOPIC ? 1 : b === docs.OTHER_TOPIC ? -1 : a.localeCompare(b),
    );
  }, [all, docs]);
  const hits = query.trim() ? docs.searchFunctions(query).map((n) => byName.get(n)!) : null;

  return (
    <>
      <div className="space-y-1">
        <label htmlFor={searchId} className="sr-only">
          Search functions
        </label>
        <Input
          id={searchId}
          type="search"
          placeholder="Search functions"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
        <p className="text-xs text-muted-foreground">
          Strudel {docs.STRUDEL_VERSION} function reference, the version the player runs.
        </p>
      </div>
      {hits === null ? (
        groups.map(([topic, fns]) => (
          <section key={topic} aria-labelledby={`${searchId}-${slug(topic)}`} className="space-y-1">
            <h3
              id={`${searchId}-${slug(topic)}`}
              className="text-xs font-semibold tracking-wide text-muted-foreground uppercase"
            >
              {topic}
            </h3>
            <FunctionItems fns={fns} onOpen={onOpen} />
          </section>
        ))
      ) : hits.length ? (
        <FunctionItems fns={hits} onOpen={onOpen} label="Search results" />
      ) : (
        <div className="space-y-2 text-sm">
          <p>No functions match.</p>
          <Button size="sm" variant="outline" onClick={() => onQuery('')}>
            Clear search
          </Button>
        </div>
      )}
    </>
  );
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');

function FunctionItems({
  fns,
  onOpen,
  label,
}: {
  fns: ReferenceFunction[];
  onOpen: (name: string) => void;
  label?: string;
}) {
  return (
    <ul className="space-y-0.5" aria-label={label}>
      {fns.map((f) => (
        <li key={f.name}>
          <button
            type="button"
            data-fn={`fn:${f.name}`}
            onClick={() => onOpen(f.name)}
            className="w-full rounded px-2 py-1 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <span className="font-mono text-sm">{f.name}</span>
            {summary(f) && (
              <span className="block truncate text-xs text-muted-foreground">{summary(f)}</span>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The description's first sentence-ish line, as plain text. */
const summary = (f: ReferenceFunction) =>
  f.description
    .split('\n')[0]!
    .replace(/[`*]/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .trim();

function FunctionDetail({
  docs,
  name,
  onOpen,
  onBack,
  onCopy,
  onInsert,
  notice,
}: {
  docs: Docs;
  name: string;
  onOpen: (name: string) => void;
  onBack: () => void;
  onCopy: (code: string) => void;
  onInsert: (code: string) => void;
  notice: string;
}) {
  const f = docs.listFunctions().find((x) => x.name === name);
  if (!f) return null;
  const resolve = docs.resolveFunction;
  return (
    <article className="space-y-4 text-sm">
      <Button size="sm" variant="ghost" onClick={onBack} className="-ml-2">
        <ArrowLeft className="size-4" aria-hidden />
        Back
      </Button>
      <header className="space-y-1">
        <h3
          data-reference-heading
          tabIndex={-1}
          className="font-mono text-lg font-semibold focus:outline-none"
        >
          {f.name}
        </h3>
        {f.synonyms.length > 0 && (
          <p className="text-muted-foreground">
            Also:{' '}
            {f.synonyms.map((s, i) => {
              const other = resolve(s);
              return (
                <span key={s}>
                  {i > 0 && ', '}
                  {other && other !== f.name ? (
                    <FunctionLink name={other} label={s} onOpen={onOpen} />
                  ) : (
                    <code className="font-mono">{s}</code>
                  )}
                </span>
              );
            })}
          </p>
        )}
      </header>
      {f.description && (
        <div className="space-y-2">
          {renderDescription(f.description, { resolve, self: f.name, onOpen })}
        </div>
      )}
      {f.params.length > 0 && (
        <section className="space-y-1">
          <h4 className="font-semibold">Parameters</h4>
          <ul className="space-y-1">
            {f.params.map((p) => (
              <li key={p.name}>
                <code className="font-mono">{p.name}</code>
                {p.type && <span className="text-muted-foreground"> ({p.type})</span>}
                {p.description && <span>: {p.description}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {f.examples.length > 0 && (
        <section className="space-y-2">
          <h4 className="font-semibold">Examples</h4>
          <p className="min-h-5 text-muted-foreground" role="status">
            {notice}
          </p>
          {f.examples.map((ex, i) => (
            <figure key={i} className="space-y-1">
              <pre className="overflow-x-auto rounded bg-muted p-2 font-mono text-xs whitespace-pre">
                {ex}
              </pre>
              <figcaption className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onCopy(ex)}
                  aria-label={`Copy example ${i + 1}`}
                >
                  Copy
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onInsert(ex)}
                  aria-label={`Insert example ${i + 1}`}
                >
                  Insert
                </Button>
              </figcaption>
            </figure>
          ))}
        </section>
      )}
      <p className="text-muted-foreground">
        From <code className="font-mono">{f.package}</code> ·{' '}
        <a
          href={f.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-primary underline underline-offset-2"
        >
          View on strudel.cc
          <ExternalLink className="size-3" aria-hidden />
        </a>
      </p>
    </article>
  );
}
