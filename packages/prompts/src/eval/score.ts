import type { AiToolName } from '@streusel/shared';
import { applyEdits, parseChatReply } from '../index.js';
import type { EvalCatalog } from './catalog.js';
import { checkOutput, passed, type CheckOptions, type CheckResult } from './checks.js';
import { DEFAULT_FORBID, isAgent, isConversation, type Fixture } from './fixtures.js';

export interface Score {
  /** Checks 1–5, 8 and 10–14 on the code. null for a chat reply that rightly has no file. */
  check: CheckResult | null;
  /** Check 6, chat and agent only: a <file> block, or edits that apply to the fixture's file, is present exactly when expected. null for v1. */
  file: boolean | null;
  /**
   * Check 9, agent fixtures only: every expected tool was called. null when the fixture expects none,
   * or when no tools ran (the dry run scores a reference reply).
   */
  tools: boolean | null;
  /** Check 9: expected tools that weren't called. */
  missingTools: string[];
  /** Check 20, v6 fixtures with `targeted`: the change came as edits, not a whole file. */
  targeted: boolean | null;
}

export interface ScoreContext {
  /**
   * The prompt version scored. Checks 15–18 (the code standard, #68) apply from v4; labels (check 15)
   * and check 19 (a coloured, labelled piano roll, #84) from v5.
   */
  version?: string;
  /** The tools the turn called (live v3 runs). Omitted for the dry run and for v1/v2. */
  toolsCalled?: readonly AiToolName[];
  /** The fixture catalogue, for check 12 on agent fixtures. */
  catalog?: EvalCatalog;
}

function agentOptions(f: Fixture, ctx: ScoreContext): CheckOptions {
  if (!isAgent(f)) return {};
  return {
    ...(f.expectCredit ? { credit: new RegExp(f.expectCredit) } : {}),
    forbid: (f.forbid ?? DEFAULT_FORBID).map((p) => new RegExp(p)),
    ...(ctx.catalog ? { catalog: ctx.catalog } : {}),
  };
}

/** The prompt versions that are asked to follow the Streusel code standard (#68). */
export const STANDARD_VERSIONS: readonly string[] = ['v4', 'v5', 'v6'];
/** The prompt versions whose piano rolls are coloured and labelled (#84). */
export const LABEL_VERSIONS: readonly string[] = ['v5', 'v6'];
/** The prompt versions that change an existing file with targeted edits (#171). */
export const EDIT_VERSIONS: readonly string[] = ['v6'];

function standardOption(f: Fixture, ctx: ScoreContext): CheckOptions {
  if (!isConversation(f) || !f.standard || !STANDARD_VERSIONS.includes(ctx.version ?? ''))
    return {};
  return {
    standard: {
      mode: f.standard,
      ...(f.controls ? { controls: true } : {}),
      ...(f.pianoroll === 'asked' ? { pianoroll: true } : {}),
      ...(LABEL_VERSIONS.includes(ctx.version ?? '') ? { labels: true } : {}),
      original: f.currentCode,
    },
  };
}

/**
 * Scores one output. v1 fixtures: `output` is the code. Chat and agent fixtures: `output` is the
 * whole reply; the file block (if any) is scored as code (check 7).
 */
export async function scoreOutput(
  f: Fixture,
  output: string,
  ctx: ScoreContext = {},
): Promise<Score> {
  let tools: boolean | null = null;
  let missingTools: string[] = [];
  if (isAgent(f) && f.expectTools?.length && ctx.toolsCalled) {
    missingTools = f.expectTools.filter((t) => !ctx.toolsCalled!.includes(t));
    tools = missingTools.length === 0;
  }
  if (!isConversation(f))
    return {
      check: await checkOutput(output, f.constraints),
      file: null,
      tools,
      missingTools,
      targeted: null,
    };
  const reply = parseChatReply(output);
  let code = reply.file?.complete ? reply.file.code : null;
  if (reply.edits?.complete) {
    const result = applyEdits(f.currentCode, reply.edits.list);
    if (result.ok) code = result.code;
  }
  const file = (code !== null) === f.expectFile;
  const targeted =
    f.targeted && EDIT_VERSIONS.includes(ctx.version ?? '') ? reply.edits !== undefined : null;
  if (code === null) return { check: null, file, tools, missingTools, targeted };
  const check = await checkOutput(code, f.constraints, {
    ...agentOptions(f, ctx),
    ...standardOption(f, ctx),
  });
  return { check, file, tools, missingTools, targeted };
}

export const scorePassed = (s: Score): boolean =>
  s.file !== false &&
  s.tools !== false &&
  s.targeted !== false &&
  (s.check ? passed(s.check) : s.file === true);
