import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ChatTurn, GenerationInput } from '../index.js';
import type { Constraints } from './checks.js';

interface FixtureBase {
  id: string;
  constraints: Constraints;
  /**
   * Known-good output: `--dry-run` scores this instead of calling the provider (and unit tests do).
   * For chat fixtures it is a whole model reply, with a <file> block when one is expected.
   */
  reference: string;
}

/** v1: one-shot new track or edit (`buildRequest`). */
export type GenerationFixture = GenerationInput & FixtureBase;

/** v2: a chat turn (`buildChatRequest`), optionally after earlier turns. */
export interface ChatFixture extends FixtureBase {
  mode: 'chat';
  turns?: ChatTurn[];
  message: string;
  currentCode: string;
  /** Check 6: whether the reply must change the file (a <file> block) or only answer. */
  expectFile: boolean;
}

export type Fixture = GenerationFixture | ChatFixture;

export const isChat = (f: Fixture): f is ChatFixture => f.mode === 'chat';

export const FIXTURE_DIR = join(import.meta.dirname, '..', '..', 'fixtures');

export function loadFixtures(dir = FIXTURE_DIR): Fixture[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Fixture);
}
