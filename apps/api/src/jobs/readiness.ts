import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { REQUIRED_SEPARATION_MODEL, type ConversionStatusResponse } from '@streusel/shared';

type State = ConversionStatusResponse['state'];

function matchesRequiredModel(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const manifest = value as { name?: unknown; files?: unknown };
  if (manifest.name !== REQUIRED_SEPARATION_MODEL.name || !Array.isArray(manifest.files))
    return false;
  const files = manifest.files;
  return (
    files.length === REQUIRED_SEPARATION_MODEL.files.length &&
    REQUIRED_SEPARATION_MODEL.files.every((required, index) => {
      const actual = files[index] as { path?: unknown; sha256?: unknown } | undefined;
      return actual?.path === required.path && actual.sha256 === required.sha256;
    })
  );
}

/** Reads only the small manifest. The worker verifies checkpoint bytes before claiming a job. */
export function createConversionReadiness(modelsDir: string) {
  const manifestPath = join(modelsDir, 'manifest.json');
  let cachedMtime = -1;
  let cached: State = 'not_set_up';

  return async (): Promise<State> => {
    try {
      const info = await stat(manifestPath);
      if (info.mtimeMs === cachedMtime) return cached;
      const parsed: unknown = JSON.parse(await readFile(manifestPath, 'utf8'));
      cached = matchesRequiredModel(parsed) ? 'ready' : 'not_set_up';
      cachedMtime = info.mtimeMs;
      return cached;
    } catch {
      cachedMtime = -1;
      cached = 'not_set_up';
      return cached;
    }
  };
}
