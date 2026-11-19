import type { CatalogGroup } from '../../protocol/player';

/**
 * Filters the catalog by a search query: a case-insensitive substring of an entry's name (a bank's
 * name for drum machines). An empty query returns the catalog unchanged. While searching, groups with
 * no matching entries are left out, including unavailable ones.
 */
export function filterCatalog(catalog: readonly CatalogGroup[], query: string): CatalogGroup[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...catalog];
  const result: CatalogGroup[] = [];
  for (const group of catalog) {
    if (group.status !== 'ok') continue;
    const entries = group.entries.filter((entry) => entry.name.toLowerCase().includes(needle));
    if (entries.length > 0) result.push({ ...group, entries });
  }
  return result;
}
