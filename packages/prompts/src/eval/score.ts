import { parseChatReply } from '../index.js';
import { checkOutput, passed, type CheckResult } from './checks.js';
import { isChat, type Fixture } from './fixtures.js';

export interface Score {
  /** Checks 1–5 (and 8) on the code. null for a chat reply that rightly has no file. */
  check: CheckResult | null;
  /** Check 6, chat only: a <file> block is present exactly when expected. null for v1 fixtures. */
  file: boolean | null;
}

/**
 * Scores one output. v1 fixtures: `output` is the code. Chat fixtures: `output` is the whole reply;
 * the file block (if any) is scored as code (check 7).
 */
export async function scoreOutput(f: Fixture, output: string): Promise<Score> {
  if (!isChat(f)) return { check: await checkOutput(output, f.constraints), file: null };
  const reply = parseChatReply(output);
  const hasFile = reply.file?.complete === true;
  const file = hasFile === f.expectFile;
  if (!hasFile) return { check: null, file };
  return { check: await checkOutput(reply.file!.code, f.constraints), file };
}

export const scorePassed = (s: Score): boolean =>
  s.file !== false && (s.check ? passed(s.check) : s.file === true);
