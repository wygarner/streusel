// Prompt eval: `pnpm --filter @streusel/prompts eval [-- --dry-run] [-- --only <id>]`.
// Live runs call Anthropic with ANTHROPIC_API_KEY (CI secret) using the same request the browser sends:
// `buildRequest` (v1) for new/edit fixtures and `buildChatRequest` (v2) for chat fixtures.
// Non-blocking in CI: the exit code is 0 unless the harness itself breaks. Prints fixture prompts and
// scores only (fixtures are repo data, never user data); never prints the key.
import { appendFileSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import {
  buildChatRequest,
  buildRequest,
  CHAT_PROMPT_VERSION,
  EFFORT,
  extractCode,
  MODEL,
  PROMPT_VERSION,
} from '../index.js';
import { EVAL_CYCLES } from './checks.js';
import { isChat, loadFixtures, type Fixture } from './fixtures.js';
import { scoreOutput, scorePassed, type Score } from './score.js';

interface Row {
  fixture: Fixture;
  score: Score | null;
  stopReason: string | null;
  error?: string;
  seconds: number;
}

/** Live output: the code for v1 fixtures, the whole reply for chat fixtures (scored by scoreOutput). */
async function generate(
  client: Anthropic,
  f: Fixture,
): Promise<{ output: string; stop: string | null }> {
  const request = isChat(f)
    ? buildChatRequest({ turns: f.turns ?? [], message: f.message, currentCode: f.currentCode })
        .request
    : buildRequest(f);
  const stream = client.beta.messages.stream(request);
  const message = await stream.finalMessage();
  const text = message.content
    .filter((b): b is Extract<typeof b, { type: 'text' }> => b.type === 'text')
    .map((b) => b.text)
    .join('');
  return { output: isChat(f) ? text : extractCode(text), stop: message.stop_reason };
}

const mark = (v: boolean | null) => (v === null ? '–' : v ? '✅' : '❌');

function report(rows: Row[], dryRun: boolean): string {
  const ok = rows.filter((r) => r.score && scorePassed(r.score)).length;
  const lines = [
    `## Prompt eval: ${PROMPT_VERSION} (new/edit) + ${CHAT_PROMPT_VERSION} (chat)${dryRun ? ' (dry run: reference outputs)' : ''}`,
    '',
    `Model \`${MODEL}\`, effort \`${EFFORT}\`, ${EVAL_CYCLES} cycles. **Pass rate: ${ok}/${rows.length} (${Math.round((100 * ok) / Math.max(rows.length, 1))}%)**`,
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
  return lines.join('\n') + '\n';
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : undefined;
  const fixtures = loadFixtures().filter((f) => !only || f.id === only);
  if (!dryRun && !process.env.ANTHROPIC_API_KEY) {
    console.log('ANTHROPIC_API_KEY is not set: skipping the live prompt eval.');
    return;
  }
  const client = dryRun ? null : new Anthropic({ maxRetries: 2 });

  const rows: Row[] = [];
  for (const fixture of fixtures) {
    const started = Date.now();
    const row: Row = { fixture, score: null, stopReason: null, seconds: 0 };
    try {
      const { output, stop } = client
        ? await generate(client, fixture)
        : { output: fixture.reference, stop: null };
      row.stopReason = stop;
      row.score = await scoreOutput(fixture, output);
    } catch (e) {
      // Provider errors: record the type and status only, never a response body.
      row.error =
        e instanceof Anthropic.APIError
          ? `${e.constructor.name} ${e.status ?? ''}`.trim()
          : 'harness error';
    }
    row.seconds = Math.round((Date.now() - started) / 100) / 10;
    rows.push(row);
    console.log(`${fixture.id}: ${row.score && scorePassed(row.score) ? 'pass' : 'fail'}`);
  }

  const md = report(rows, dryRun);
  console.log(`\n${md}`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
}

await main();
// The headless evaluator loads Strudel, which can keep timers alive.
process.exit(0);
