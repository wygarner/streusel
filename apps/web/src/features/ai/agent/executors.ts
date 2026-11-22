// The Create agent's tool executors in the app (#54, task brief A10, A11, A14, A15). All read-only:
// none of them can create, change, rename, delete or open anything, or send anything to the player.
// - Sounds: the preview-only player's catalogue (A10), never Create's player.
// - Saved files: the same GET requests the panel tabs make; filtering happens here, in the browser, and
//   read_saved only reads a name a list in this turn returned (A11). The agent's query never reaches the API.
// - Docs and songs: `@streusel/strudel-docs`, loaded on first use as its own chunk (A14). Songs are fetched
//   from the collection's pinned commit only (A15).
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
  type ToolExecutors,
} from '@streusel/prompts';
import { ApiError } from '../../../api/client';
import { getTrack, listPatterns, listTracks } from '../../../api/tracks';
import type { DocKind } from '@streusel/strudel-docs';
import type { CatalogGroup } from '../../../protocol/player';

export interface ExecutorDeps {
  /** The trusted catalogue (`useSoundCatalog().waitForCatalog`). */
  catalog: (signal?: AbortSignal) => Promise<readonly CatalogGroup[]>;
}

type Docs = typeof import('@streusel/strudel-docs');
let docs: Promise<Docs> | null = null;
/** The docs and songs package, loaded once, on the first docs or songs lookup (A14). */
export function loadDocs(): Promise<Docs> {
  docs ??= import('@streusel/strudel-docs').catch((e: unknown) => {
    docs = null;
    throw e;
  });
  return docs;
}

/** Resolves with `promise`, or rejects as soon as `signal` fires (the request itself can't be cancelled). */
function abortable<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}

/** An API failure as a tool failure category. Never a message or body. */
function apiFailure(e: unknown): never {
  if (e instanceof ApiError && e.code === 'not_found') throw new ToolError('not_found');
  if (e instanceof ToolError || (e instanceof DOMException && e.name === 'AbortError')) throw e;
  throw new ToolError('unavailable');
}

async function savedItems(section: SavedSection, signal?: AbortSignal): Promise<SavedItem[]> {
  try {
    if (section === 'patterns') {
      const patterns = await abortable(listPatterns(), signal);
      return patterns.map((p) => ({ name: p.name, preview: p.preview }));
    }
    return (await abortable(listTracks(section), signal)).map((t) => ({ name: t.name }));
  } catch (e) {
    return apiFailure(e);
  }
}

/** Executors for one agent turn. The listed-name rule (A11) is per turn. */
export function createExecutors({ catalog }: ExecutorDeps): ToolExecutors {
  const listed = new Map<SavedSection, Set<string>>();

  return {
    async search_sounds({ query }, { signal }) {
      return searchSoundCatalog(await abortable(catalog(signal), signal), query!);
    },
    async list_saved({ section, query }, { signal }) {
      const s = section as SavedSection;
      const all = await savedItems(s, signal);
      const shown = filterSaved(all, query);
      const names = listed.get(s) ?? new Set<string>();
      for (const item of shown.slice(0, TOOL_LIST_LIMIT)) names.add(item.name);
      listed.set(s, names);
      return formatSavedList(s, shown, query ? shown.length : all.length);
    },
    async read_saved({ section, name }, { signal }) {
      const s = section as SavedSection;
      // A11: only a name a list returned in this turn, so the model can't make the app probe paths.
      if (!listed.get(s)?.has(name!)) throw new ToolError('not_found');
      try {
        const track = await abortable(getTrack(s, name!), signal);
        return formatSavedFile(s, track.name, track.code);
      } catch (e) {
        return apiFailure(e);
      }
    },
    async search_docs({ query, kind }, { signal }) {
      const d = await abortable(loadDocs(), signal).catch(apiFailure);
      return formatDocHits(
        d.searchDocs(query!, {
          kind: kind as DocKind | undefined,
          limit: 10,
        }),
      );
    },
    async read_doc({ id }, { signal }) {
      const d = await abortable(loadDocs(), signal).catch(apiFailure);
      const doc = d.readDoc(id!);
      if (!doc) throw new ToolError('not_found');
      return formatDoc(doc);
    },
    async search_songs({ query }, { signal }) {
      const d = await abortable(loadDocs(), signal).catch(apiFailure);
      return formatSongHits(d.searchSongs(query!, Math.min(10, TOOL_LIST_LIMIT)));
    },
    async read_song({ path }, { signal }) {
      const d = await abortable(loadDocs(), signal).catch(apiFailure);
      const song = d.SONGS.find((s) => s.path === path);
      if (!song) throw new ToolError('not_found');
      try {
        return formatSong(song, d.songCredit(song), await d.fetchSong(path!, { signal }));
      } catch (e) {
        if (e instanceof d.SongError) throw new ToolError(e.kind);
        throw e;
      }
    },
  };
}
