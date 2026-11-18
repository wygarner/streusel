import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { GenerationInput } from '../index.js';
import type { Constraints } from './checks.js';

export type Fixture = GenerationInput & {
  id: string;
  constraints: Constraints;
  /** Known-good output: `--dry-run` scores this instead of calling the provider (and unit tests do). */
  reference: string;
};

export const FIXTURE_DIR = join(import.meta.dirname, '..', '..', 'fixtures');

export function loadFixtures(dir = FIXTURE_DIR): Fixture[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Fixture);
}
