// The eval report: markdown, one section per prompt version, each with its own pass rate (task
// brief A19), so a version's score is never mixed with another's. Printed to stdout and appended to
// $GITHUB_STEP_SUMMARY by run.ts. Contains fixture ids, check results and safe notes only.
import { CHAT_PROMPT_VERSION, EFFORT, MODEL, PROMPT_VERSION } from '../index.js';
import { EVAL_CYCLES } from './checks.js';
import { isChat, type Fixture } from './fixtures.js';
import { scorePassed, type Score } from './score.js';

export interface Row {
  fixture: Fixture;
  score: Score | null;
  stopReason: string | null;
  error?: string;
  seconds: number;
}

const mark = (v: boolean | null) => (v === null ? '–' : v ? '✅' : '❌');

/** The prompt version a fixture is scored against: v1 for new/edit, the chat version for chat. */
export const versionOf = (f: Fixture) => (isChat(f) ? CHAT_PROMPT_VERSION : PROMPT_VERSION);

/**
 * One section per prompt version, each with its own pass rate, so versions are never averaged
 * together (task brief A19). Versions appear in the order their first fixture does.
 */
export function report(rows: Row[], dryRun: boolean): string {
  const versions = [...new Set(rows.map((r) => versionOf(r.fixture)))];
  const lines = [
    `## Prompt eval${dryRun ? ' (dry run: reference outputs)' : ''}`,
    '',
    `Model \`${MODEL}\`, effort \`${EFFORT}\`, ${EVAL_CYCLES} cycles. Pass rates are per prompt version.`,
    '',
  ];
  for (const version of versions) {
    const own = rows.filter((r) => versionOf(r.fixture) === version);
    lines.push(...versionTable(version, own), '');
  }
  return lines.join('\n');
}

function versionTable(version: string, rows: Row[]): string[] {
  const ok = rows.filter((r) => r.score && scorePassed(r.score)).length;
  const lines = [
    `### ${version}: ${ok}/${rows.length} passed (${Math.round((100 * ok) / Math.max(rows.length, 1))}%)`,
    '',
    '| Fixture | File | Parses | Evaluates | Events | Tempo | Instruments | Kept | Notes |',
    '|---|---|---|---|---|---|---|---|---|',
  ];
  for (const r of rows) {
    const c = r.score?.check ?? null;
    // A chat reply that rightly has no file skips the code checks.
    const noCode = r.score !== null && c === null;
    const cell = (v: boolean | null | undefined) => (noCode ? '–' : mark(v ?? false));
    const notes = [
      r.stopReason && r.stopReason !== 'end_turn' ? `stop: ${r.stopReason}` : '',
      c?.bpm !== null && c?.bpm !== undefined ? `${c.bpm} BPM` : '',
      c?.missingInstruments.length ? `missing ${c.missingInstruments.join(', ')}` : '',
      c?.missingKept.length ? `dropped ${c.missingKept.join(', ')}` : '',
      r.score?.file === false
        ? isChat(r.fixture) && r.fixture.expectFile
          ? 'no file block'
          : 'unexpected file block'
        : '',
      (r.error ?? c?.error ?? '').slice(0, 120).replace(/\|/g, '\\|').replace(/\n/g, ' '),
      `${r.seconds}s`,
    ]
      .filter(Boolean)
      .join('; ');
    const events = noCode ? '–' : c ? `${mark(c.hasEvents)} ${c.events}` : '❌';
    const kept = noCode || c?.kept === null ? '–' : mark(c?.kept ?? false);
    lines.push(
      `| ${r.fixture.id} | ${mark(r.score?.file ?? null)} | ${cell(c?.parses)} | ${cell(c?.evaluates)} | ${events} | ${noCode ? '–' : mark(c?.tempo ?? false)} | ${noCode ? '–' : mark(c?.instruments ?? false)} | ${kept} | ${notes} |`,
    );
  }
  return lines;
}
