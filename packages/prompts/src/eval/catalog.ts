// The eval's sound catalogue (check 12 and the `search_sounds` fixture executor): a fixed subset of
// the player's catalogue, in the player protocol's `CatalogGroup` shape, committed as repo data.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SoundCatalogGroup } from '../tools.js';

export interface EvalCatalog {
  groups: SoundCatalogGroup[];
  /** Sounds playable without a bank. */
  sounds: Set<string>;
  /** Bank → the drums it has. */
  banks: Map<string, Set<string>>;
}

export const CATALOG_FILE = join(import.meta.dirname, '..', '..', 'fixtures', 'catalog.json');

export function toCatalog(groups: SoundCatalogGroup[]): EvalCatalog {
  const sounds = new Set<string>();
  const banks = new Map<string, Set<string>>();
  for (const group of groups) {
    if (group.status !== 'ok') continue;
    for (const entry of group.entries) {
      if (entry.drums) banks.set(entry.name, new Set(entry.drums));
      else sounds.add(entry.name);
    }
  }
  return { groups, sounds, banks };
}

export function loadCatalog(file = CATALOG_FILE): EvalCatalog {
  return toCatalog(
    (JSON.parse(readFileSync(file, 'utf8')) as { groups: SoundCatalogGroup[] }).groups,
  );
}

/** Whether the player has this sound (on this bank, when one is set). */
export function catalogHas(catalog: EvalCatalog, s: string, bank?: string): boolean {
  return bank ? catalog.banks.get(bank)?.has(s) === true : catalog.sounds.has(s);
}
