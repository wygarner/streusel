import type { AiToolName } from '@streusel/shared';
import { applyEdits, parseChatReply, type EditChange } from '../index.js';
import type { EvalCatalog } from './catalog.js';
import { checkOutput, passed, type CheckOptions, type CheckResult } from './checks.js';
import { checkExplanation, explanationPassed, type ExplainResult } from './explain.js';
import { DEFAULT_FORBID, isAgent, isConversation, type Fixture } from './fixtures.js';
import { isClipLetter } from '@streusel/shared';
import { analyzePlaylist, playlistEditScope, standardClips, withEmptyLane } from './playlist.js';

export interface PlaylistScore {
  /** Check 25: exactly one playlist object. */
  one: boolean;
  /** Check 26: the four MARK headings occur exactly once and in order. */
  order: boolean;
  /** Check 27: rows, section, function clips, normal evaluation and empty-lane evaluation. */
  playable: boolean;
  /** Check 28: an arrangement edit changed only playlist rows, plus added clips. */
  targeted: boolean | null;
  /** Check 28's failing regions (fixed names such as `ENGINE`), for the report. */
  outside?: string[];
  /** Check 29 (v10, new and merged playlists): inline clips, standard letters, single-letter steps. */
  standard: boolean | null;
}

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
  /** Checks 21–24 (v7 fixtures with `explain`, #180). null when they don't apply or nothing changed. */
  explain: ExplainResult | null;
  /** Checks 25–28 (v9 playlist fixtures, #221). */
  playlist: PlaylistScore | null;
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
export const STANDARD_VERSIONS: readonly string[] = ['v4', 'v5', 'v6', 'v7', 'v8', 'v9', 'v10'];
/** The prompt versions whose piano rolls are coloured and labelled (#84). */
export const LABEL_VERSIONS: readonly string[] = ['v5', 'v6', 'v7', 'v8', 'v9', 'v10'];
/** The prompt versions that change an existing file with targeted edits (#171). */
export const EDIT_VERSIONS: readonly string[] = ['v6', 'v7', 'v8', 'v9', 'v10'];
/** The prompt versions that explain each change in Strudel syntax (#180). */
export const EXPLAIN_VERSIONS: readonly string[] = ['v7', 'v8', 'v9', 'v10'];

/** The prompt versions that write the one-object playlist layout (#221), scored by checks 25–28. */
export const PLAYLIST_VERSIONS: readonly string[] = ['v9', 'v10'];
/** The prompt versions that write the standard clip letters (2026-12-04), scored by check 29. */
export const CLIP_STANDARD_VERSIONS: readonly string[] = ['v10'];

/** Whether a fixture's explanation checks apply to `version`, from its `explainFrom` on (#192). */
const explainsFor = (from: string | undefined, version: string) =>
  EXPLAIN_VERSIONS.includes(version) &&
  (!from || EXPLAIN_VERSIONS.indexOf(version) >= EXPLAIN_VERSIONS.indexOf(from));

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
      explain: null,
      playlist: null,
    };
  const reply = parseChatReply(output);
  let code = reply.file?.complete ? reply.file.code : null;
  let changes: EditChange[] | null = null;
  if (reply.edits?.complete) {
    const result = applyEdits(f.currentCode, reply.edits.list);
    if (result.ok) ({ code, changes } = result);
  }
  const file = (code !== null) === f.expectFile;
  const targeted =
    f.targeted && EDIT_VERSIONS.includes(ctx.version ?? '') ? reply.edits !== undefined : null;
  const explain =
    code !== null && f.explain && explainsFor(f.explainFrom, ctx.version ?? '')
      ? checkExplanation({
          message: reply.message,
          code,
          changes,
          original: f.currentCode,
          ...(ctx.version ? { version: ctx.version } : {}),
          ...(f.detail ? { detail: true } : {}),
          ...(f.explained ? { explained: f.explained } : {}),
        })
      : null;
  if (code === null)
    return { check: null, file, tools, missingTools, targeted, explain, playlist: null };
  const check = await checkOutput(code, f.constraints, {
    ...agentOptions(f, ctx),
    ...standardOption(f, ctx),
  });
  let playlist: PlaylistScore | null = null;
  if (f.playlist && PLAYLIST_VERSIONS.includes(ctx.version ?? '')) {
    const analysis = analyzePlaylist(code);
    const emptyCode = withEmptyLane(code);
    const empty = emptyCode ? await checkOutput(emptyCode) : null;
    const outside = f.playlist === 'edit' ? playlistEditScope(f.currentCode, code) : null;
    playlist = {
      one: analysis.playlistCount === 1,
      order: analysis.marksInOrder,
      playable:
        analysis.rowsEqual &&
        analysis.sectionFirst &&
        analysis.functionClips &&
        check.parses &&
        check.evaluates &&
        check.hasEvents &&
        !!empty?.parses &&
        !!empty.evaluates &&
        !!empty.hasEvents,
      targeted: outside ? outside.length === 0 : null,
      ...(outside?.length ? { outside } : {}),
      standard:
        CLIP_STANDARD_VERSIONS.includes(ctx.version ?? '') && f.playlist !== 'edit'
          ? standardClips(analysis, isClipLetter)
          : null,
    };
  }
  return { check, file, tools, missingTools, targeted, explain, playlist };
}

export const scorePassed = (s: Score): boolean =>
  s.file !== false &&
  s.tools !== false &&
  s.targeted !== false &&
  (s.playlist === null ||
    (s.playlist.one &&
      s.playlist.order &&
      s.playlist.playable &&
      s.playlist.targeted !== false &&
      s.playlist.standard !== false)) &&
  (s.explain === null || explanationPassed(s.explain)) &&
  (s.check ? passed(s.check) : s.file === true);
