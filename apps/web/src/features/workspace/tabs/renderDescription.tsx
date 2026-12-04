import type { ReactNode } from 'react';

/**
 * Renders a Strudel JSDoc description (light Markdown) as React nodes, for the Reference tab (#88).
 * Never HTML: every piece of text is a React text node, so nothing in the content can run script or
 * load anything. Supported: paragraphs, `- ` lists, `**bold**`, `*em*` and `` `code` ``. Links
 * (`[text](url)`, `{@link x}`) show their text only. A code span naming a function becomes a link
 * that opens it in the tab.
 */
export function renderDescription(
  text: string,
  opts: {
    /** The function a code span names (`cutoff` → `lpf`), or null. */
    resolve: (name: string) => string | null;
    /** The function being shown: a span naming it isn't linked. */
    self: string;
    onOpen: (name: string) => void;
  },
): ReactNode[] {
  const blocks = text
    .replace(/\r\n/g, '\n')
    .trim()
    .split(/\n\s*\n/);
  return blocks.map((block, i) => {
    const lines = block.split('\n');
    const items = lines.filter((l) => /^\s*[-*]\s+/.test(l));
    if (items.length && items.length === lines.filter((l) => l.trim()).length)
      return (
        <ul key={i} className="list-disc space-y-1 pl-5">
          {items.map((l, j) => (
            <li key={j}>{inline(l.replace(/^\s*[-*]\s+/, ''), opts)}</li>
          ))}
        </ul>
      );
    return <p key={i}>{inline(lines.join(' '), opts)}</p>;
  });
}

const TOKEN =
  /`([^`]+)`|\*\*([^*]+)\*\*|\*([^*\s][^*]*)\*|\[([^\]]+)\]\([^)]*\)?|\{@link\s+([^}|\s]+)[^}]*\}/g;

function inline(
  text: string,
  opts: { resolve: (name: string) => string | null; self: string; onOpen: (name: string) => void },
): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let key = 0;
  for (const m of text.matchAll(TOKEN)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const [, code, bold, em, linkText, jsdocLink] = m;
    if (code !== undefined) {
      const target = opts.resolve(code.replace(/\(.*\)$/, ''));
      out.push(
        target && target !== opts.self ? (
          <FunctionLink key={key++} name={target} label={code} onOpen={opts.onOpen} />
        ) : (
          <code key={key++} className="rounded bg-muted px-1 font-mono text-[0.85em]">
            {code}
          </code>
        ),
      );
    } else if (bold !== undefined) out.push(<strong key={key++}>{bold}</strong>);
    else if (em !== undefined) out.push(<em key={key++}>{em}</em>);
    else if (linkText !== undefined) out.push(linkText);
    else if (jsdocLink !== undefined) {
      const target = opts.resolve(jsdocLink);
      out.push(
        target && target !== opts.self ? (
          <FunctionLink key={key++} name={target} label={jsdocLink} onOpen={opts.onOpen} />
        ) : (
          jsdocLink
        ),
      );
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function FunctionLink({
  name,
  label,
  onOpen,
}: {
  name: string;
  label?: string;
  onOpen: (name: string) => void;
}) {
  return (
    <button
      type="button"
      className="rounded font-mono text-[0.85em] text-primary underline underline-offset-2 hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      onClick={() => onOpen(name)}
      aria-label={label && label !== name ? `${label} (open ${name})` : `Open ${name}`}
    >
      {label ?? name}
    </button>
  );
}
