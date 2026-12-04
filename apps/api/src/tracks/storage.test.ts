import { chmod, stat, symlink, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAX_TRACKS_PER_SECTION, PATTERN_PREVIEW_MAX, type TrackName } from '@streusel/shared';
import { tempStorageDir } from '../test-helpers.js';
import { FsTrackStorage, TrackStorageError } from './storage.js';

async function setup() {
  const root = await tempStorageDir();
  const storage = new FsTrackStorage(root);
  await storage.ensureReady();
  return { root, storage };
}

describe('FsTrackStorage', () => {
  it('creates, reads, overwrites and lists newest first', async () => {
    const { storage } = await setup();
    await storage.create('library', 'First', 's("bd")');
    await new Promise((resolve) => setTimeout(resolve, 5));
    await storage.create('library', 'Second', 's("sd")');
    expect((await storage.list('library')).map((track) => track.name)).toEqual(['Second', 'First']);
    await storage.overwrite('library', 'First', 's("hh")');
    expect((await storage.read('library', 'First')).code).toBe('s("hh")');
  });

  it('enforces case-insensitive no-clobber create and rename', async () => {
    const { storage } = await setup();
    await storage.create('library', 'Loop', 'one');
    await expect(storage.create('library', 'loop', 'two')).rejects.toMatchObject({
      code: 'name_taken',
    });
    expect((await storage.read('library', 'Loop')).code).toBe('one');
    await storage.create('library', 'Other', 'three');
    await expect(storage.rename('library', 'Other', 'LOOP')).rejects.toMatchObject({
      code: 'name_taken',
    });
  });

  it('renames and deletes regular files', async () => {
    const { storage } = await setup();
    await storage.create('imports', 'Import', 'note("c3")');
    expect((await storage.rename('imports', 'Import', 'Renamed')).name).toBe('Renamed');
    await expect(storage.read('imports', 'Import')).rejects.toMatchObject({ code: 'not_found' });
    await storage.delete('imports', 'Renamed');
    await expect(storage.read('imports', 'Renamed')).rejects.toMatchObject({ code: 'not_found' });
  });

  it('adds a suffix for generated import-name collisions', async () => {
    const { storage } = await setup();
    await storage.create('imports', 'Import 2026-11-19 10.00', 'one');
    const created = await storage.create('imports', 'Import 2026-11-19 10.00', 'two', {
      uniqueName: true,
    });
    expect(created.name).toBe('Import 2026-11-19 10.00 (2)');
  });

  it('does not list or read symlinks and invalid hand-dropped files', async () => {
    const { root, storage } = await setup();
    await writeFile(join(root, 'outside.js'), 'secret');
    await symlink(join(root, 'outside.js'), join(root, 'library', 'Linked.js'));
    await writeFile(join(root, 'library', 'bad:name.js'), 'bad');
    expect(await storage.list('library')).toEqual([]);
    await expect(storage.read('library', 'Linked')).rejects.toMatchObject({ code: 'not_found' });
  });

  it('rejects traversal before accessing a file', async () => {
    const { storage } = await setup();
    await expect(storage.read('library', '../outside' as TrackName)).rejects.toThrow();
  });

  it('removes stale temp files but keeps recent ones', async () => {
    const { root, storage } = await setup();
    const stale = join(root, 'library', '.stale.tmp');
    const recent = join(root, 'imports', '.recent.tmp');
    await writeFile(stale, 'old');
    await writeFile(recent, 'new');
    const now = Date.now();
    await utimes(stale, new Date(now - 2 * 60 * 60 * 1000), new Date(now - 2 * 60 * 60 * 1000));
    expect(await storage.cleanTemp(now)).toBe(1);
    expect(await storage.cleanTemp(now)).toBe(0);
  });

  it('enforces the per-section track limit', async () => {
    const { root, storage } = await setup();
    await Promise.all(
      Array.from({ length: MAX_TRACKS_PER_SECTION }, (_, index) =>
        writeFile(join(root, 'library', `Track ${index}.js`), ''),
      ),
    );
    await expect(storage.create('library', 'One more', '')).rejects.toMatchObject({
      code: 'tracks_full',
    });
  });

  it('reports filesystem failures without exposing paths', async () => {
    const storage = new FsTrackStorage('/dev/null/not-a-directory');
    await expect(storage.ensureReady()).rejects.toEqual(
      expect.objectContaining<Partial<TrackStorageError>>({
        code: 'tracks_unavailable',
        errCode: expect.any(String),
      }),
    );
  });

  it('creates the patterns folder and keeps patterns apart from tracks', async () => {
    const { root, storage } = await setup();
    expect((await stat(join(root, 'patterns'))).isDirectory()).toBe(true);
    await storage.create('patterns', 'Groove', 's("bd*4")');
    await storage.create('library', 'Song', 's("sd")');
    expect((await storage.list('library')).map((t) => t.name)).toEqual(['Song']);
    expect((await storage.list('patterns')).map((t) => t.name)).toEqual(['Groove']);
    await expect(storage.create('patterns', 'groove', 'x')).rejects.toMatchObject({
      code: 'name_taken',
    });
  });

  it('lists patterns with a preview of the first non-blank lines, newest first', async () => {
    const { storage } = await setup();
    await storage.create('patterns', 'Old', '\n\ns("bd")\n\n.gain(0.5)\n.room(1)\n');
    await new Promise((resolve) => setTimeout(resolve, 5));
    await storage.create('patterns', 'Big', `${'x'.repeat(300 * 1024)}\n`);
    const { tracks, unreadable } = await storage.listPatterns();
    expect(unreadable).toBe(0);
    expect(tracks.map((t) => [t.section, t.name])).toEqual([
      ['patterns', 'Big'],
      ['patterns', 'Old'],
    ]);
    expect(tracks[1]!.preview).toBe('s("bd")\n.gain(0.5)');
    expect(tracks[0]!.preview).toHaveLength(PATTERN_PREVIEW_MAX);
  });

  it.skipIf(process.getuid?.() === 0)(
    'leaves out and counts a pattern whose preview cannot be read',
    async () => {
      const { root, storage } = await setup();
      await storage.create('patterns', 'Fine', 's("bd")');
      await storage.create('patterns', 'Locked', 's("sd")');
      await chmod(join(root, 'patterns', 'Locked.js'), 0o000);
      const { tracks, unreadable } = await storage.listPatterns();
      expect(tracks.map((t) => t.name)).toEqual(['Fine']);
      expect(unreadable).toBe(1);
    },
  );
});
