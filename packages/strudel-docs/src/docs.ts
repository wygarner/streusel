// The Strudel documentation, workshop and API reference, snapshotted from STRUDEL_COMMIT
// (scripts/snapshot.mjs). Browser-safe: no network and no Node APIs. The content is bundled, so a
// lookup contacts no host (product AC 10).
import docsJson from './content/docs.json' with { type: 'json' };
import functionsJson from './content/functions.json' with { type: 'json' };
import indexJson from './content/index.json' with { type: 'json' };
import { SearchIndex, type SerializedSearchIndex } from './search.js';
import { STRUDEL_COMMIT, STRUDEL_REPO, STRUDEL_SITE } from './source.js';

export type DocKind = 'guide' | 'workshop' | 'function';

export interface StrudelFunction {
  name: string;
  synonyms: string[];
  description: string;
  params: { name: string; type: string; description: string }[];
  examples: string[];
  package: string;
  /** Source file in the Strudel repo, at STRUDEL_COMMIT. */
  file: string;
  /** The strudel.cc page that documents it, when one embeds it. */
  page?: string;
  deprecated?: boolean;
}

interface Page {
  id: string;
  title: string;
  kind: 'guide' | 'workshop';
  url: string;
  sections: { heading: string; anchor: string; text: string }[];
}

export interface DocHit {
  /** Pass to `readDoc`: `learn/effects#orbits`, `learn/effects` (whole page) or `fn:lpf`. */
  id: string;
  kind: DocKind;
  title: string;
  /** The matching strudel.cc page, for the user to open in their own browser. */
  url: string;
  /** The first ~200 characters of the entry's text. */
  snippet: string;
}

export interface Doc extends Omit<DocHit, 'snippet'> {
  /** Markdown. Code blocks are Strudel examples. */
  text: string;
}

const pages = docsJson.pages as Page[];
const functions = functionsJson.functions as StrudelFunction[];

/**
 * strudel.cc documents functions inside guide pages (without anchors), so a function links to the
 * page that embeds it, or else to its source at the pinned commit.
 */
export const functionUrl = (f: StrudelFunction) =>
  f.page ? `${STRUDEL_SITE}/${f.page}/` : `${STRUDEL_REPO}/src/commit/${STRUDEL_COMMIT}/${f.file}`;

/** A function's reference as Markdown: signature, synonyms, description, parameters, examples. */
export function renderFunction(f: StrudelFunction): string {
  const lines = [`\`${f.name}(${f.params.map((p) => p.name).join(', ')})\``];
  if (f.synonyms.length) lines.push(`Synonyms: ${f.synonyms.map((s) => `\`${s}\``).join(', ')}`);
  if (f.deprecated) lines.push('Deprecated.');
  if (f.description) lines.push('', f.description);
  if (f.params.length) {
    lines.push('', 'Parameters:');
    for (const p of f.params)
      lines.push(
        `- \`${p.name}\`${p.type ? ` (${p.type})` : ''}${p.description ? `: ${p.description}` : ''}`,
      );
  }
  for (const ex of f.examples) lines.push('', '```js', ex, '```');
  return lines.join('\n');
}

let corpus: { docs: Map<string, Doc>; index: SearchIndex } | null = null;

function load() {
  if (corpus) return corpus;
  const docs = new Map<string, Doc>();
  for (const page of pages) {
    for (const s of page.sections) {
      const id = s.anchor ? `${page.id}#${s.anchor}` : page.id;
      const title = s.heading ? `${page.title}: ${s.heading}` : page.title;
      const url = s.anchor ? `${page.url}#${s.anchor}` : page.url;
      // The page id itself names the whole page (below), so its opening section is `<page>#top`.
      const key = s.anchor ? id : `${page.id}#top`;
      docs.set(key, { id: key, kind: page.kind, title, url, text: s.text });
    }
    docs.set(page.id, {
      id: page.id,
      kind: page.kind,
      title: page.title,
      url: page.url,
      text: page.sections
        .map((s) => (s.heading ? `## ${s.heading}\n\n${s.text}` : s.text))
        .join('\n\n'),
    });
  }
  for (const f of functions) {
    const id = `fn:${f.name}`;
    docs.set(id, {
      id,
      kind: 'function',
      title: f.name,
      url: functionUrl(f),
      text: renderFunction(f),
    });
  }
  corpus = {
    docs,
    index: new SearchIndex(indexJson as unknown as SerializedSearchIndex),
  };
  return corpus;
}

export const DOC_SEARCH_LIMIT = 40;

/** Searches sections of the guides and workshop, and the function reference. */
export function searchDocs(query: string, opts: { kind?: DocKind; limit?: number } = {}): DocHit[] {
  const { docs, index } = load();
  const limit = Math.min(opts.limit ?? 10, DOC_SEARCH_LIMIT);
  const hits: DocHit[] = [];
  // Over-fetch so a kind filter still fills the limit.
  for (const { id } of index.search(query, opts.kind ? limit * 8 : limit)) {
    const doc = docs.get(id)!;
    if (opts.kind && doc.kind !== opts.kind) continue;
    hits.push({
      id: doc.id,
      kind: doc.kind,
      title: doc.title,
      url: doc.url,
      snippet: snippet(doc.text),
    });
    if (hits.length === limit) break;
  }
  return hits;
}

/** A section, a whole page, or a function (`fn:<name>`, synonyms accepted); null when unknown. */
export function readDoc(id: string): Doc | null {
  const { docs } = load();
  const direct = docs.get(id);
  if (direct) return direct;
  if (id.startsWith('fn:')) {
    const name = id.slice(3);
    const f = functions.find((x) => x.synonyms.includes(name));
    return f ? (docs.get(`fn:${f.name}`) ?? null) : null;
  }
  return null;
}

/** Every function name and synonym in the reference (used by the songs index and tests). */
export function functionNames(): string[] {
  return functions.flatMap((f) => [f.name, ...f.synonyms]);
}

export const DOCS_SOURCE = docsJson.source;

function snippet(text: string): string {
  const flat = text
    .replace(/```[a-z]*\n?/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return flat.length > 200 ? `${flat.slice(0, 199)}…` : flat;
}
