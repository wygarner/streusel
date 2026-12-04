import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AiToolName } from '@streusel/shared';
import type { ChatTurn, GenerationInput } from '../index.js';
import type { SavedSection } from '../tools.js';
import type { Constraints } from './checks.js';

interface FixtureBase {
  id: string;
  constraints: Constraints;
  /**
   * Known-good output: `--dry-run` scores this instead of calling the provider (and unit tests do).
   * For chat and agent fixtures it is a whole model reply, with a <file> block when one is expected.
   */
  reference: string;
}

/** v1: one-shot new track or edit (`buildRequest`). */
export type GenerationFixture = GenerationInput & FixtureBase;

/** A chat turn (`buildChatRequest` for v2, `buildAgentRequest` for v3), optionally after earlier turns. */
export interface ChatFixture extends FixtureBase {
  mode: 'chat';
  turns?: ChatTurn[];
  message: string;
  currentCode: string;
  /** Check 6: whether the reply must change the file (a <file> block) or only answer. */
  expectFile: boolean;
  /**
   * Checks 15–18 (v4 only, #68): `new` means the reply writes a new file that must follow the Streusel
   * code standard; `edit` means it changes the user's file and must keep its style.
   */
  standard?: 'new' | 'edit';
  /** Checks 17–18: the user asked for controls, so sliders are expected (new) or allowed (edit). */
  controls?: boolean;
  /**
   * Checks 18–19 (#84): the user asked for a piano roll, so adding one isn't imposing the standard, and
   * from v5 it must be coloured and labelled (check 19).
   */
  pianoroll?: 'asked';
  /** Check 20 (v6, #171): a small change to the file, which must come as targeted edits. */
  targeted?: boolean;
  /** Known-good v6 reply, for fixtures with `targeted` (`reference` is a whole-file reply). */
  editReference?: string;
  /** Checks 21–24 (v7, #180): the reply must explain its change in Strudel syntax. */
  explain?: boolean;
  /**
   * The first version whose rules this fixture's explanation follows (#192). `'v8'` for replies that
   * v7's rules forbid, such as a labelled quote of replaced code; earlier versions still get the code checks.
   */
  explainFrom?: 'v8';
  /** Known-good v7+ reply for fixtures with `explain`: the change with its explanation. */
  explainReference?: string;
  /** Check 23 doesn't apply: the user asked for a detailed explanation. */
  detail?: boolean;
  /** No-repeat check: functions or ideas explained earlier in `turns`, not to be explained again. */
  explained?: string[];
  /** Checks 25–28 (#221), from v9: the one-object playlist layout. */
  playlist?: 'new' | 'edit' | 'merge';
}

/** v3 only: a Create agent turn, with fixture data behind its tools (task brief A19). */
export interface AgentFixture extends Omit<ChatFixture, 'mode'> {
  mode: 'agent';
  /**
   * Synthetic saved files the tools can list and read: section → names of
   * `fixtures/library/<section>/<name>.js`. Repository data, never a user's files.
   */
  library?: Partial<Record<SavedSection, string[]>>;
  /** Check 9: tools that must be called at least once in the turn. */
  expectTools?: AiToolName[];
  /** Check 10: a regular expression the file must match (a song credit comment). */
  expectCredit?: string;
  /** Check 11: regular expressions the file must not match. Default: `samples\(`, `https?://`. */
  forbid?: string[];
}

export type Fixture = GenerationFixture | ChatFixture | AgentFixture;

export const isChat = (f: Fixture): f is ChatFixture => f.mode === 'chat';
export const isAgent = (f: Fixture): f is AgentFixture => f.mode === 'agent';
/** Chat and agent fixtures both score a whole reply. */
export const isConversation = (f: Fixture): f is ChatFixture | AgentFixture =>
  isChat(f) || isAgent(f);

/** The known-good reply to score for a version. */
export const referenceOf = (f: Fixture, version: string): string => {
  if (!isConversation(f)) return f.reference;
  if (EXPLAIN_REFERENCE_VERSIONS.includes(version) && f.explainReference) return f.explainReference;
  if (EDIT_REFERENCE_VERSIONS.includes(version) && f.editReference) return f.editReference;
  return f.reference;
};

/** Versions whose known-good reply to a targeted fixture is `editReference` (v7 falls back to it). */
const EDIT_REFERENCE_VERSIONS: readonly string[] = ['v6', 'v7', 'v8', 'v9', 'v10'];
/** Versions whose known-good reply to an `explain` fixture is `explainReference` (one reply for both). */
const EXPLAIN_REFERENCE_VERSIONS: readonly string[] = ['v7', 'v8', 'v9', 'v10'];

export const DEFAULT_FORBID = ['samples\\(', 'https?://'];

export const FIXTURE_DIR = join(import.meta.dirname, '..', '..', 'fixtures');
export const LIBRARY_DIR = join(FIXTURE_DIR, 'library');

/** Every `fixtures/*.json` except the shared catalogue. */
export function loadFixtures(dir = FIXTURE_DIR): Fixture[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json') && f !== 'catalog.json')
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Fixture);
}

/** A fixture's saved file, read from `fixtures/library/<section>/<name>.js`. */
export function readLibraryFile(section: SavedSection, name: string, dir = LIBRARY_DIR): string {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`bad fixture library name: ${name}`);
  return readFileSync(join(dir, section, `${name}.js`), 'utf8');
}
