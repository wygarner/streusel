// eefano/strudel-songs-collection (task brief A15). The collection declares no license, so Streusel
// commits only an index of it (path, title, credits, functions used, size) and fetches a song's code
// from the author's repository at SONGS_SHA when the agent reads it. The code is cached in this
// module's memory only: never in storage, never on Streusel's server.
//
// Browser-safe: uses the global fetch. The only URL it can request is SONGS_BASE + an indexed path.
import songsJson from './content/songs-index.json' with { type: 'json' };
import { SearchIndex } from './search.js';
import { SONGS_AUTHOR, SONGS_BASE } from './source.js';

export interface SongEntry {
  /** Path in the repository, e.g. `blackbird.js` or `functions/markovchain.js`. */
  path: string;
  /** `song`: a whole piece. `technique`: a reusable helper from the collection's functions/ folder. */
  kind: 'song' | 'technique';
  title: string;
  /** Credit lines from the file's header, e.g. `song by Paul McCartney (Beatles)`. May be empty. */
  credits: string[];
  /** Strudel functions the file calls (from the bundled reference), for search by technique. */
  functions: string[];
  bytes: number;
}

export type SongFailure = 'not_found' | 'unavailable' | 'too_large';

export class SongError extends Error {
  override name = 'SongError';
  constructor(readonly kind: SongFailure) {
    super(kind);
  }
}

/** A song at most this size is fetched; the largest in the collection is well under it. */
export const MAX_SONG_BYTES = 256 * 1024;
export const SONG_FETCH_TIMEOUT_MS = 10_000;
export const SONG_SEARCH_LIMIT = 40;

export const SONGS: readonly SongEntry[] = songsJson as SongEntry[];
const byPath = new Map(SONGS.map((s) => [s.path, s]));

/** The credit to show when a song is adapted: its header lines, or the collection's author. */
export function songCredit(song: SongEntry): string {
  return song.credits.length ? song.credits.join('; ') : `by ${SONGS_AUTHOR}`;
}

/**
 * The fixed URL for an indexed path, or null. Anything not in the index (other files, `..`,
 * encoded separators, absolute URLs) is rejected before any request is built.
 */
export function songUrl(path: string): string | null {
  if (!byPath.has(path)) return null;
  return SONGS_BASE + path.split('/').map(encodeURIComponent).join('/');
}

let index: SearchIndex | null = null;

/** Searches titles, credits, paths and the functions each song uses. */
export function searchSongs(query: string, limit = 10): SongEntry[] {
  index ??= new SearchIndex(
    SONGS.map((s) => ({
      id: s.path,
      fields: [
        { text: s.title, weight: 3 },
        { text: s.credits.join(' '), weight: 2 },
        { text: s.path.replace(/[/.-]/g, ' '), weight: 1 },
        { text: s.functions.join(' '), weight: 1 },
      ],
    })),
  );
  return index
    .search(query, Math.min(limit, SONG_SEARCH_LIMIT))
    .map(({ id }) => byPath.get(id)!)
    .filter(Boolean);
}

const cache = new Map<string, string>();

/**
 * Fetches one indexed song from the pinned commit. No credentials, no redirects, a 10 s timeout and
 * a 256 KiB cap. Failures throw `SongError` with a category only (never a URL or response body).
 */
export async function fetchSong(
  path: string,
  { signal, fetchImpl = fetch }: { signal?: AbortSignal; fetchImpl?: typeof fetch } = {},
): Promise<string> {
  const url = songUrl(path);
  if (!url) throw new SongError('not_found');
  const hit = cache.get(path);
  if (hit !== undefined) return hit;
  const timeout = AbortSignal.timeout(SONG_FETCH_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetchImpl(url, {
      credentials: 'omit',
      redirect: 'error',
      cache: 'force-cache',
      referrerPolicy: 'no-referrer',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (e) {
    // The caller's own abort propagates unchanged, so Stop stays Stop.
    if (signal?.aborted) throw e;
    throw new SongError('unavailable');
  }
  if (!response.ok) throw new SongError(response.status === 404 ? 'not_found' : 'unavailable');
  const declared = Number(response.headers.get('content-length') ?? '0');
  if (declared > MAX_SONG_BYTES) throw new SongError('too_large');
  let text: string;
  try {
    text = await readCapped(response);
  } catch (e) {
    if (signal?.aborted) throw e;
    if (e instanceof SongError) throw e;
    throw new SongError('unavailable');
  }
  cache.set(path, text);
  return text;
}

async function readCapped(response: Response): Promise<string> {
  if (!response.body) {
    const text = await response.text();
    if (new TextEncoder().encode(text).length > MAX_SONG_BYTES) throw new SongError('too_large');
    return text;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_SONG_BYTES) {
      await reader.cancel();
      throw new SongError('too_large');
    }
    chunks.push(value);
  }
  const all = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    all.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

/** Test hook: forget fetched songs. */
export function clearSongCache(): void {
  cache.clear();
}
