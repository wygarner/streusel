import { describe, expect, it, vi } from 'vitest';

const fsSpies = vi.hoisted(() => ({ readFile: vi.fn() }));

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  fsSpies.readFile.mockImplementation(actual.readFile);
  return { ...actual, readFile: fsSpies.readFile };
});

const { tempStorageDir } = await import('../test-helpers.js');
const { FsTrackStorage } = await import('./storage.js');

describe('FsTrackStorage pattern previews', () => {
  it('never reads a whole file to build the list', async () => {
    const storage = new FsTrackStorage(await tempStorageDir());
    await storage.ensureReady();
    await storage.create('patterns', 'Big', `s("bd")\n${'x'.repeat(200 * 1024)}`);
    fsSpies.readFile.mockClear();
    const { tracks } = await storage.listPatterns();
    expect(tracks[0]!.preview.startsWith('s("bd")')).toBe(true);
    expect(fsSpies.readFile).not.toHaveBeenCalled();
  });
});
