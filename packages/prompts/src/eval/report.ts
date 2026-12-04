// The eval report: markdown, one section per prompt version, each with its own pass rate (task
// brief A19), so a version's score is never mixed with another's. Printed to stdout and appended to
// $GITHUB_STEP_SUMMARY by run.ts. Contains fixture ids, check results and safe notes only.
import {
  AGENT_PROMPT_VERSIONS,
  CHAT_PROMPT_VERSION,
  EFFORT,
  MODEL,
  PROMPT_VERSION,
} from '../index.js';
import { EVAL_CYCLES } from './checks.js';
import { isAgent, isChat, isConversation, type Fixture } from './fixtures.js';
import { explanationPassed } from './explain.js';
import { scorePassed, type Score } from './score.js';

export interface Row {
  fixture: Fixture;
  /** The prompt version this row scored. */
  version: string;
  /** 1-based run number when the eval repeats (`--repeat`). */
  run?: number;
  score: Score | null;
  stopReason: string | null;
  /** v3: lookups made in the turn. */
  lookups?: number;
  error?: string;
  seconds: number;
}

const mark = (v: boolean | null) => (v === null ? '–' : v ? '✅' : '❌');

/**
 * The prompt versions a fixture is scored against: v1 for new/edit; v2 and every agent version
 * for chat fixtures; the agent versions for agent fixtures, so the last two are compared.
 */
export const versionsOf = (f: Fixture): string[] =>
  isAgent(f)
    ? [...AGENT_PROMPT_VERSIONS]
    : isChat(f)
      ? [CHAT_PROMPT_VERSION, ...AGENT_PROMPT_VERSIONS]
      : [PROMPT_VERSION];

/**
 * One section per prompt version, each with its own pass rate, so versions are never averaged
 * together (task brief A19). Versions appear in order (v1, v2, v3).
 */
/** Max characters of a failing quote shown in the report (#192 Q8). */
export const QUOTE_CELL_MAX = 60;

/**
 * A failing check-21 quote as a table-safe cell fragment (#192 Q8): truncated to 60 characters, with
 * `|`, backticks and line breaks escaped. Eval report only; fixtures are synthetic.
 */
export function cellQuote(q: string): string {
  const cut = q.length > QUOTE_CELL_MAX ? `${q.slice(0, QUOTE_CELL_MAX)}…` : q;
  return `«${cut.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/`/g, '\\`').replace(/\r?\n/g, '\\n')}»`;
}

export function report(rows: Row[], dryRun: boolean): string {
  // By number, so v10 comes after v9.
  const versions = [...new Set(rows.map((r) => r.version))].sort(
    (a, b) => Number(a.slice(1)) - Number(b.slice(1)),
  );
  const lines = [
    `## Prompt eval${dryRun ? ' (dry run: reference outputs)' : ''}`,
    '',
    `Model \`${MODEL}\`, effort \`${EFFORT}\`, ${EVAL_CYCLES} cycles. Pass rates are per prompt version.`,
    '',
  ];
  for (const version of versions) {
    const own = rows.filter((r) => r.version === version);
    lines.push(...versionTable(version, own), '');
  }
  return lines.join('\n');
}

const pct = (ok: number, n: number) => Math.round((100 * ok) / Math.max(n, 1));

function versionTable(version: string, rows: Row[]): string[] {
  const ok = rows.filter((r) => r.score && scorePassed(r.score)).length;
  const agentCols = rows.some((r) => isAgent(r.fixture) || r.lookups !== undefined);
  const lines = [`### ${version}: ${ok}/${rows.length} passed (${pct(ok, rows.length)}%)`, ''];
  // With repeated runs, a pass count per fixture comes first (success: ≥ 2 of 3 per agent fixture).
  if (rows.some((r) => (r.run ?? 1) > 1)) {
    lines.push('| Fixture | Passed runs |', '|---|---|');
    for (const id of [...new Set(rows.map((r) => r.fixture.id))]) {
      const own = rows.filter((r) => r.fixture.id === id);
      const passedRuns = own.filter((r) => r.score && scorePassed(r.score)).length;
      lines.push(`| ${id} | ${passedRuns}/${own.length} |`);
    }
    lines.push('');
  }
  const head = ['Fixture', 'File', 'Parses', 'Evaluates', 'Events', 'Tempo', 'Instruments', 'Kept'];
  if (agentCols) head.push('Tools', 'Credit', 'Clean', 'Catalogue', 'Key', 'Groove');
  const standardCols = rows.some(
    (r) => r.score?.check && (r.score.check.standard !== null || r.score.check.keptStyle !== null),
  );
  if (standardCols) head.push('Standard', 'Colours', 'Sliders', 'Style kept');
  const rollCol = rows.some((r) => r.score?.check && r.score.check.labelledRoll !== null);
  if (rollCol) head.push('Labelled roll');
  const editCol = rows.some((r) => r.score && r.score.targeted !== null);
  if (editCol) head.push('Targeted');
  const explainCol = rows.some((r) => r.score?.explain);
  if (explainCol) head.push('Explained');
  const playlistCol = rows.some((r) => r.score?.playlist);
  if (playlistCol)
    head.push('One playlist', 'MARK order', 'Playable layout', 'Edit kept', 'Standard clips');
  head.push('Notes');
  lines.push(`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`);
  for (const r of rows) {
    const c = r.score?.check ?? null;
    // A chat reply that rightly has no file skips the code checks.
    const noCode = r.score !== null && c === null;
    const cell = (v: boolean | null | undefined) => (noCode ? '–' : mark(v ?? false));
    const opt = (v: boolean | null | undefined) => (noCode || v === null ? '–' : mark(v ?? false));
    const notes = [
      r.stopReason && r.stopReason !== 'end_turn' ? `stop: ${r.stopReason}` : '',
      r.lookups !== undefined ? `${r.lookups} lookups` : '',
      c?.bpm !== null && c?.bpm !== undefined ? `${c.bpm} BPM` : '',
      c?.missingInstruments.length ? `missing ${c.missingInstruments.join(', ')}` : '',
      c?.missingKept.length ? `dropped ${c.missingKept.join(', ')}` : '',
      r.score?.missingTools.length ? `didn't call ${r.score.missingTools.join(', ')}` : '',
      c?.forbidden.length ? `forbidden ${c.forbidden.join(', ')}` : '',
      c?.unknownSounds.length ? `not in catalogue ${c.unknownSounds.slice(0, 5).join(', ')}` : '',
      c?.outOfKey !== null && c?.outOfKey !== undefined
        ? `${Math.round(c.outOfKey * 100)}% out of key, ${c.pitches} pitches`
        : '',
      c?.missingHits.length ? `missing hits ${c.missingHits.join(', ')}` : '',
      c?.standardFailures.length ? `standard: ${c.standardFailures.join(', ')}` : '',
      c?.sliderCount ? `${c.sliderCount} sliders` : '',
      r.score?.playlist?.outside?.length
        ? `changed outside the playlist: ${r.score.playlist.outside.join(', ')}`
        : '',
      r.score?.file === false
        ? isConversation(r.fixture) && r.fixture.expectFile
          ? 'no file change'
          : 'unexpected file change'
        : '',
      (r.error ?? c?.error ?? '').slice(0, 120).replace(/\|/g, '\\|').replace(/\n/g, ' '),
      `${r.seconds}s`,
    ]
      .filter(Boolean)
      .join('; ');
    const events = noCode ? '–' : c ? `${mark(c.hasEvents)} ${c.events}` : '❌';
    const kept = noCode || c?.kept === null ? '–' : mark(c?.kept ?? false);
    const id = `${r.fixture.id}${r.run && r.run > 1 ? ` #${r.run}` : ''}`;
    const cells = [
      id,
      mark(r.score?.file ?? null),
      cell(c?.parses),
      cell(c?.evaluates),
      events,
      noCode ? '–' : c ? mark(c.tempo) : '❌',
      noCode ? '–' : c ? mark(c.instruments) : '❌',
      kept,
    ];
    if (agentCols)
      cells.push(
        mark(r.score?.tools ?? null),
        opt(c?.credit),
        opt(c?.clean),
        opt(c?.catalog),
        opt(c?.inKey),
        opt(c?.groove),
      );
    if (standardCols)
      cells.push(opt(c?.standard), opt(c?.colors), opt(c?.sliders), opt(c?.keptStyle));
    if (rollCol) cells.push(opt(c?.labelledRoll));
    if (editCol) cells.push(mark(r.score?.targeted ?? null));
    if (explainCol) {
      const e = r.score?.explain;
      cells.push(
        e
          ? `${mark(explanationPassed(e))}${e.failures.length ? ` ${e.failures.join(', ')}` : ''}${
              e.failingQuotes.length ? `: ${e.failingQuotes.map(cellQuote).join(' · ')}` : ''
            }`
          : '–',
      );
    }
    if (playlistCol) {
      const p = r.score?.playlist;
      cells.push(
        p ? mark(p.one) : '–',
        p ? mark(p.order) : '–',
        p ? mark(p.playable) : '–',
        p ? mark(p.targeted) : '–',
        p ? mark(p.standard) : '–',
      );
    }
    cells.push(notes);
    lines.push(`| ${cells.join(' | ')} |`);
  }
  return lines;
}
