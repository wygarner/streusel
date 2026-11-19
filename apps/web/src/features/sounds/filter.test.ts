import { describe, expect, it } from 'vitest';
import type { CatalogGroup } from '../../protocol/player';
import { filterCatalog } from './filter';

const CATALOG: CatalogGroup[] = [
  { id: 'synths', status: 'ok', entries: [{ name: 'sawtooth' }, { name: 'square' }] },
  {
    id: 'drum-machines',
    status: 'ok',
    entries: [
      { name: 'RolandTR808', drums: ['bd', 'sd', 'hh'] },
      { name: 'RolandTR909', drums: ['bd', 'sd'] },
      { name: 'bd' },
    ],
  },
  { id: 'vcsl', status: 'unavailable' },
  { id: 'gm', status: 'ok', entries: [{ name: 'gm_acoustic_bass' }, { name: 'gm_epiano1' }] },
];

const names = (groups: CatalogGroup[]) =>
  groups.map((g) => [g.id, g.status === 'ok' ? g.entries.map((e) => e.name) : g.status]);

describe('filterCatalog', () => {
  it('returns everything, unavailable groups included, for an empty or blank query', () => {
    expect(filterCatalog(CATALOG, '')).toEqual(CATALOG);
    expect(filterCatalog(CATALOG, '   ')).toEqual(CATALOG);
  });

  it('matches part of a name, ignoring case', () => {
    expect(names(filterCatalog(CATALOG, 'BASS'))).toEqual([['gm', ['gm_acoustic_bass']]]);
    expect(names(filterCatalog(CATALOG, 'sQu'))).toEqual([['synths', ['square']]]);
  });

  it('matches a bank by its name', () => {
    expect(names(filterCatalog(CATALOG, '808'))).toEqual([['drum-machines', ['RolandTR808']]]);
    expect(names(filterCatalog(CATALOG, 'roland'))).toEqual([
      ['drum-machines', ['RolandTR808', 'RolandTR909']],
    ]);
  });

  it('hides groups with no matches, and unavailable groups, while searching', () => {
    const result = filterCatalog(CATALOG, 'a');
    expect(result.map((g) => g.id)).toEqual(['synths', 'drum-machines', 'gm']);
  });

  it('returns nothing when no name matches', () => {
    expect(filterCatalog(CATALOG, 'zzz-no-such-sound')).toEqual([]);
  });

  it('does not change the input', () => {
    const before = JSON.stringify(CATALOG);
    filterCatalog(CATALOG, 'bass');
    expect(JSON.stringify(CATALOG)).toBe(before);
  });
});
