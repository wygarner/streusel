import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { REQUIRED_SEPARATION_MODEL } from '@streusel/shared';
import { describe, expect, it } from 'vitest';
import { tempStorageDir } from '../test-helpers.js';
import { createConversionReadiness } from './readiness.js';

describe('conversion model readiness (#76)', () => {
  it('rejects missing, malformed and mismatched manifests, then notices a valid one', async () => {
    const dir = await tempStorageDir();
    const state = createConversionReadiness(dir);
    expect(await state()).toBe('not_set_up');

    await writeFile(join(dir, 'manifest.json'), '{bad');
    expect(await state()).toBe('not_set_up');

    await writeFile(
      join(dir, 'manifest.json'),
      JSON.stringify({ name: REQUIRED_SEPARATION_MODEL.name, files: [{ path: 'x', sha256: 'y' }] }),
    );
    expect(await state()).toBe('not_set_up');

    await new Promise((resolve) => setTimeout(resolve, 5));
    await writeFile(
      join(dir, 'manifest.json'),
      JSON.stringify({
        name: REQUIRED_SEPARATION_MODEL.name,
        files: REQUIRED_SEPARATION_MODEL.files.map(({ path, sha256 }) => ({ path, sha256 })),
      }),
    );
    expect(await state()).toBe('ready');
    expect(await state()).toBe('ready');
  });
});
