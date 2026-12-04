import type { ReferenceFunction } from '@streusel/strudel-docs';
import { BookOpenText, ExternalLink } from 'lucide-react';
import { renderDescription } from '../workspace/tabs/renderDescription';

/**
 * The editor's hover docs card (#178): one function's reference entry, read-only. Same content and
 * styling as the Reference tab's detail, in the spec's order, with only the first example and no
 * Copy, Insert or in-card navigation (mentions render as plain code).
 */
export function HoverCard({
  fn,
  synonym,
  onOpenReference,
}: {
  fn: ReferenceFunction;
  /** The hovered word when it is a synonym of `fn`. */
  synonym: string | null;
  onOpenReference: (name: string) => void;
}) {
  const example = fn.examples[0];
  return (
    <div className="space-y-3 text-sm">
      <header className="space-y-1">
        <p className="font-mono text-base font-semibold">{fn.name}</p>
        {synonym && (
          <p className="text-muted-foreground">
            <code className="font-mono">{synonym}</code> is a synonym of{' '}
            <strong className="font-mono">{fn.name}</strong>
          </p>
        )}
        {fn.synonyms.length > 0 && (
          <p className="text-muted-foreground">
            Also:{' '}
            {fn.synonyms.map((s, i) => (
              <span key={s}>
                {i > 0 && ', '}
                <code className="font-mono">{s}</code>
              </span>
            ))}
          </p>
        )}
      </header>
      {fn.params.length > 0 && (
        <section className="space-y-1">
          <h4 className="font-semibold">Parameters</h4>
          <ul className="space-y-1">
            {fn.params.map((p) => (
              <li key={p.name}>
                <code className="font-mono">{p.name}</code>
                {p.type && <span className="text-muted-foreground"> ({p.type})</span>}
                {p.description && <span>: {p.description}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {fn.description && (
        <div className="space-y-2">
          {renderDescription(fn.description, {
            resolve: () => null,
            self: fn.name,
            onOpen: () => {},
          })}
        </div>
      )}
      {example && (
        <section className="space-y-1">
          <h4 className="font-semibold">Example</h4>
          <pre className="overflow-x-auto rounded bg-muted p-2 font-mono text-xs whitespace-pre">
            {example}
          </pre>
        </section>
      )}
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          onClick={() => onOpenReference(fn.name)}
          className="inline-flex items-center gap-1 text-primary underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <BookOpenText className="size-3" aria-hidden />
          Open in Reference
        </button>
        <a
          href={fn.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-primary underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          View on strudel.cc
          <ExternalLink className="size-3" aria-hidden />
        </a>
      </p>
    </div>
  );
}
