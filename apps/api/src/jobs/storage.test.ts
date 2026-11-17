import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { listUploads, tempStorageDir } from '../test-helpers.js';
import { FsUploadStorage } from './storage.js';

const ID = '3f1c1b3e-8a1e-4c55-9d43-1b2f5d6e7a8b';

describe('FsUploadStorage', () => {
  it('writes, counts bytes, and deletes', async () => {
    const dir = await tempStorageDir();
    const storage = new FsUploadStorage(dir);
    const { key, bytes } = await storage.writeUpload(
      ID,
      Readable.from([Buffer.alloc(10), Buffer.alloc(5)]),
    );
    expect({ key, bytes }).toEqual({ key: `uploads/${ID}`, bytes: 15 });
    expect(await listUploads(dir)).toEqual([ID]);
    await storage.delete(key);
    expect(await listUploads(dir)).toEqual([]);
  });

  it('leaves no partial file when the source fails', async () => {
    const dir = await tempStorageDir();
    const storage = new FsUploadStorage(dir);
    const failing = Readable.from(
      (async function* () {
        yield Buffer.alloc(10);
        throw new Error('client went away');
      })(),
    );
    await expect(storage.writeUpload(ID, failing)).rejects.toThrow('client went away');
    expect(await listUploads(dir)).toEqual([]);
  });

  it('refuses keys outside uploads/', async () => {
    const storage = new FsUploadStorage(await tempStorageDir());
    await expect(storage.delete('../../etc/passwd')).rejects.toThrow('Invalid storage key');
  });
});
