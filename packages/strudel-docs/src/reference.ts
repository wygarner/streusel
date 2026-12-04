// The function reference as Create's Reference tab shows it (#88): visible functions with a topic,
// ranked search that also matches part of a name, and name/synonym resolution for in-tab links.
// Browser-safe and network-free, like docs.ts.
import docsJson from './content/docs.json' with { type: 'json' };
import functionsJson from './content/functions.json' with { type: 'json' };
import { functionUrl, searchDocs, type StrudelFunction } from './docs.js';

export interface ReferenceFunction extends StrudelFunction {
  /** The strudel.cc page title the function is documented on, or `OTHER_TOPIC`. */
  topic: string;
  /** Where "View on strudel.cc" goes (the page, or the source at the pinned commit). */
  url: string;
}

export const OTHER_TOPIC = 'Other';
export const REFERENCE_SEARCH_LIMIT = 40;

const pageTitles = new Map(
  (docsJson.pages as { id: string; title: string }[]).map((p) => [p.id, p.title]),
);

/** Internal helpers (`_name`) and entries with nothing to show are hidden (product assumption). */
const visible = (f: StrudelFunction) =>
  !f.name.startsWith('_') && (f.description.trim() !== '' || f.examples.length > 0);

let cache: { list: ReferenceFunction[]; byName: Map<string, string> } | null = null;

function load() {
  if (cache) return cache;
  const list = (functionsJson.functions as StrudelFunction[])
    .filter(visible)
    .map((f) => ({
      ...f,
      topic: (f.page && pageTitles.get(f.page)) || OTHER_TOPIC,
      url: functionUrl(f),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  // Lower-cased name or synonym → function name. A real name wins over another function's synonym.
  const byName = new Map<string, string>();
  for (const f of list) for (const s of f.synonyms) byName.set(s.toLowerCase(), f.name);
  for (const f of list) byName.set(f.name.toLowerCase(), f.name);
  cache = { list, byName };
  return cache;
}

/** Every visible function, A–Z by name. */
export function listFunctions(): readonly ReferenceFunction[] {
  return load().list;
}

/** `.lpf`, `lpf()`, `LPF` → `lpf`. */
const normalize = (query: string) =>
  query
    .trim()
    .replace(/^\./, '')
    .replace(/\(\s*\)$/, '')
    .toLowerCase();

/** The function a name or synonym refers to (`cutoff` → `lpf`), or null. */
export function resolveFunction(name: string): string | null {
  return load().byName.get(normalize(name)) ?? null;
}

/**
 * The visible function a word in code refers to, for the editor's hover docs (#178). `synonym` is the
 * word as written when it is a synonym of the function (`cutoff` → `lpf`), otherwise null.
 */
export function lookupFunction(
  word: string,
): { fn: ReferenceFunction; synonym: string | null } | null {
  const name = resolveFunction(word);
  if (!name) return null;
  const fn = load().list.find((f) => f.name === name);
  if (!fn) return null;
  const written = word
    .trim()
    .replace(/^\./, '')
    .replace(/\(\s*\)$/, '');
  return { fn, synonym: written.toLowerCase() === fn.name.toLowerCase() ? null : written };
}

/**
 * Function names for a query, best first: an exact name or synonym, then names and synonyms that
 * contain the query, then keyword matches in the descriptions (BM25).
 */
export function searchFunctions(query: string, limit = REFERENCE_SEARCH_LIMIT): string[] {
  const q = normalize(query);
  if (!q) return [];
  const { list, byName } = load();
  const out = new Set<string>();
  const exact = byName.get(q);
  if (exact) out.add(exact);
  const contains = (s: string) => s.toLowerCase().includes(q);
  for (const f of list) if (contains(f.name)) out.add(f.name);
  for (const f of list) if (f.synonyms.some(contains)) out.add(f.name);
  for (const hit of searchDocs(query, { kind: 'function', limit: REFERENCE_SEARCH_LIMIT })) {
    const name = hit.id.slice('fn:'.length);
    if (byName.get(name.toLowerCase()) === name) out.add(name);
  }
  return [...out].slice(0, limit);
}
