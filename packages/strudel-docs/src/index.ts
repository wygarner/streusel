// @streusel/strudel-docs: Strudel's documentation, workshop and API reference (bundled, AGPL) and
// an index of eefano/strudel-songs-collection (songs fetched from the pinned commit, never bundled).
// Browser-safe: no Node APIs. The web app loads it lazily on the first docs or songs lookup (A14).
export * from './source.js';
export {
  DOC_SEARCH_LIMIT,
  DOCS_SOURCE,
  functionNames,
  functionUrl,
  readDoc,
  renderFunction,
  searchDocs,
  type Doc,
  type DocHit,
  type DocKind,
  type StrudelFunction,
} from './docs.js';
export {
  clearSongCache,
  fetchSong,
  MAX_SONG_BYTES,
  searchSongs,
  SONG_FETCH_TIMEOUT_MS,
  SONG_SEARCH_LIMIT,
  songCredit,
  SongError,
  songUrl,
  SONGS,
  type SongEntry,
  type SongFailure,
} from './songs.js';
export { SearchIndex, tokenize, type SearchDoc, type SearchField } from './search.js';
export {
  listFunctions,
  lookupFunction,
  OTHER_TOPIC,
  REFERENCE_SEARCH_LIMIT,
  resolveFunction,
  searchFunctions,
  type ReferenceFunction,
} from './reference.js';
