import { afterEach, describe, expect, it, vi } from 'vitest';
import songsJson from './content/songs-index.json' with { type: 'json' };
import {
  clearSongCache,
  fetchSong,
  MAX_SONG_BYTES,
  searchSongs,
  songCredit,
  SongError,
  songUrl,
  SONGS,
} from './songs.js';
import { SONGS_BASE, SONGS_SHA } from './source.js';

afterEach(() => clearSongCache());

describe('songs index (metadata only, never song code)', () => {
  it('pins the collection to a full commit', () => {
    expect(SONGS_SHA).toMatch(/^[0-9a-f]{40}$/);
    expect(SONGS_BASE).toBe(
      `https://raw.githubusercontent.com/eefano/strudel-songs-collection/${SONGS_SHA}/`,
    );
  });

  it('has only the allowed fields, each short and free of code', () => {
    const code = /[{};]|=>|\b(setcps|setcpm|samples|stack|note|sound|s|n)\s*\(/;
    expect(SONGS.length).toBeGreaterThan(50);
    for (const entry of songsJson) {
      expect(Object.keys(entry).sort()).toEqual([
        'bytes',
        'credits',
        'functions',
        'kind',
        'path',
        'title',
      ]);
      expect(['song', 'technique']).toContain(entry.kind);
      expect(entry.path).toMatch(/^(functions\/)?[A-Za-z0-9_.-]+\.js$/);
      for (const field of [entry.title, ...entry.credits]) {
        expect(field.length, entry.path).toBeLessThanOrEqual(200);
        expect(field, entry.path).not.toMatch(/\n/);
        expect(field, entry.path).not.toMatch(code);
      }
      for (const name of entry.functions) expect(name).toMatch(/^[A-Za-z_$][\w$]*$/);
      expect(entry.bytes).toBeLessThanOrEqual(MAX_SONG_BYTES);
    }
  });

  it('credits a song from its header, or the collection author', () => {
    const blackbird = SONGS.find((s) => s.path === 'blackbird.js')!;
    expect(songCredit(blackbird)).toContain('Paul McCartney');
    const noHeader = SONGS.find((s) => s.credits.length === 0)!;
    expect(songCredit(noHeader)).toBe('by eefano');
  });
});

describe('searchSongs', () => {
  it('finds songs by title, credit and technique', () => {
    expect(searchSongs('blackbird')[0]!.path).toBe('blackbird.js');
    expect(searchSongs('Depeche Mode')[0]!.path).toBe('enjoythesilence.js');
    expect(searchSongs('markov').map((s) => s.path)).toContain('functions/markovchain.js');
    expect(searchSongs('voicing', 3)).toHaveLength(3);
  });
});

describe('songUrl', () => {
  it('builds the pinned URL for an indexed path only', () => {
    expect(songUrl('blackbird.js')).toBe(`${SONGS_BASE}blackbird.js`);
    expect(songUrl('functions/markovchain.js')).toBe(`${SONGS_BASE}functions/markovchain.js`);
  });

  it.each([
    'README.md',
    '../blackbird.js',
    'functions/../blackbird.js',
    'functions%2Fmarkovchain.js',
    '/blackbird.js',
    'https://example.com/blackbird.js',
    '',
  ])('rejects %j', (path) => {
    expect(songUrl(path)).toBeNull();
  });
});

describe('fetchSong', () => {
  const ok = (body: string, headers: Record<string, string> = {}) =>
    new Response(body, { status: 200, headers });

  it('fetches the pinned URL without credentials, redirects or a referrer, and caches it', async () => {
    const fetchImpl = vi.fn(async () => ok('setcps(1)\n'));
    expect(await fetchSong('blackbird.js', { fetchImpl })).toBe('setcps(1)\n');
    expect(await fetchSong('blackbird.js', { fetchImpl })).toBe('setcps(1)\n');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${SONGS_BASE}blackbird.js`);
    expect(init).toMatchObject({
      credentials: 'omit',
      redirect: 'error',
      cache: 'force-cache',
      referrerPolicy: 'no-referrer',
    });
  });

  it('rejects a path not in the index without any request', async () => {
    const fetchImpl = vi.fn();
    await expect(fetchSong('../secret.js', { fetchImpl })).rejects.toMatchObject({
      kind: 'not_found',
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('maps failures to categories only', async () => {
    const cases: [() => Promise<Response>, string][] = [
      [async () => new Response('', { status: 404 }), 'not_found'],
      [async () => new Response('', { status: 503 }), 'unavailable'],
      [
        async () => {
          throw new TypeError('network');
        },
        'unavailable',
      ],
      [async () => ok('x', { 'content-length': String(MAX_SONG_BYTES + 1) }), 'too_large'],
      [async () => ok('x'.repeat(MAX_SONG_BYTES + 1)), 'too_large'],
      [
        async () =>
          new Response(
            new ReadableStream({
              start(controller) {
                controller.error(new Error('body failed'));
              },
            }),
          ),
        'unavailable',
      ],
    ];
    for (const [impl, kind] of cases) {
      clearSongCache();
      const error = await fetchSong('blackbird.js', { fetchImpl: vi.fn(impl) }).catch((e) => e);
      expect(error).toBeInstanceOf(SongError);
      expect(error.kind).toBe(kind);
      expect(error.message).toBe(kind);
    }
  });

  it("propagates the caller's own abort (Stop), not a category", async () => {
    const controller = new AbortController();
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      controller.abort();
      init?.signal?.throwIfAborted();
      return ok('never');
    });
    const error = await fetchSong('blackbird.js', {
      signal: controller.signal,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    }).catch((e) => e);
    expect(error).not.toBeInstanceOf(SongError);
    expect((error as Error).name).toBe('AbortError');
  });
});
