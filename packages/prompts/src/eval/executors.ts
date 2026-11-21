// The eval's tool executors (task brief A19): the real loop runs against fixture data. Sounds come
// from the fixture catalogue and saved files from `fixtures/library` (synthetic repo data). Docs use
// the real bundled snapshot. Songs are fetched live from the pinned commit, never stored. They use
// the same formatters and rules as the app's executors (the listed-name rule for read_saved, A11).
import { patternPreview } from '@streusel/shared';
import {
  fetchSong,
  readDoc,
  searchDocs,
  searchSongs,
  songCredit,
  SongError,
  SONGS,
  type DocKind,
} from '@streusel/strudel-docs';
import type { ToolExecutors } from '../agent.js';
import {
  filterSaved,
  formatDoc,
  formatDocHits,
  formatSavedFile,
  formatSavedList,
  formatSong,
  formatSongHits,
  searchSoundCatalog,
  TOOL_LIST_LIMIT,
  ToolError,
  type SavedItem,
  type SavedSection,
} from '../tools.js';
import type { EvalCatalog } from './catalog.js';
import { readLibraryFile, type AgentFixture } from './fixtures.js';

export function fixtureExecutors(
  fixture: Pick<AgentFixture, 'library'>,
  catalog: EvalCatalog,
): ToolExecutors {
  const listed = new Map<SavedSection, Set<string>>();
  const items = (section: SavedSection): SavedItem[] =>
    (fixture.library?.[section] ?? []).map((name) => ({
      name,
      ...(section === 'patterns'
        ? { preview: patternPreview(readLibraryFile(section, name)) }
        : {}),
    }));

  return {
    async search_sounds({ query }) {
      return searchSoundCatalog(catalog.groups, query!);
    },
    async list_saved({ section, query }) {
      const s = section as SavedSection;
      const all = items(s);
      const shown = filterSaved(all, query);
      const names = listed.get(s) ?? new Set<string>();
      for (const i of shown) names.add(i.name);
      listed.set(s, names);
      return formatSavedList(s, shown, query ? shown.length : all.length);
    },
    async read_saved({ section, name }) {
      const s = section as SavedSection;
      // A11: only a name a list returned in this turn, so the model can't probe arbitrary names.
      if (!listed.get(s)?.has(name!)) throw new ToolError('not_found');
      return formatSavedFile(s, name!, readLibraryFile(s, name!));
    },
    async search_docs({ query, kind }) {
      return formatDocHits(searchDocs(query!, { kind: kind as DocKind | undefined, limit: 10 }));
    },
    async read_doc({ id }) {
      const doc = readDoc(id!);
      if (!doc) throw new ToolError('not_found');
      return formatDoc(doc);
    },
    async search_songs({ query }) {
      return formatSongHits(searchSongs(query!, Math.min(10, TOOL_LIST_LIMIT)));
    },
    async read_song({ path }, { signal }) {
      const song = SONGS.find((s) => s.path === path);
      if (!song) throw new ToolError('not_found');
      try {
        return formatSong(song, songCredit(song), await fetchSong(path!, { signal }));
      } catch (e) {
        if (e instanceof SongError) throw new ToolError(e.kind);
        throw e;
      }
    },
  };
}
