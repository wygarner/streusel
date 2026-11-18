// Prompt eval: `pnpm --filter @streusel/prompts eval [-- --dry-run] [-- --only <id>]`.
// Live runs call Anthropic with ANTHROPIC_API_KEY (CI secret) using the same request the browser sends.
// Non-blocking in CI: the exit code is 0 unless the harness itself breaks. Prints fixture prompts and
// scores only (fixtures are repo data, never user data); never prints the key.
import { appendFileSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import { buildRequest, extractCode, MODEL, PROMPT_VERSION, EFFORT } from '../index.js';
import { checkOutput, EVAL_CYCLES, passed, type CheckResult } from './checks.js';
import { loadFixtures, type Fixture } from './fixtures.js';

interface Row {
  fixture: Fixture;
  check: CheckResult | null;
  stopReason: string | null;
  error?: string;
  seconds: number;
}

async function generate(
  client: Anthropic,
  f: Fixture,
): Promise<{ code: string; stop: string | null }> {
  const stream = client.beta.messages.stream(buildRequest(f));
  const message = await stream.finalMessage();
  const text = message.content
    .filter((b): b is Extract<typeof b, { type: 'text' }> => b.type === 'text')
    .map((b) => b.text)
    .join('');
  return { code: extractCode(text), stop: message.stop_reason };
}

const mark = (v: boolean | null) => (v === null ? '–' : v ? '✅' : '❌');

function report(rows: Row[], dryRun: boolean): string {
  const ok = rows.filter((r) => r.check && passed(r.check)).length;
  const lines = [
    `## Prompt eval: ${PROMPT_VERSION}${dryRun ? ' (dry run: reference outputs)' : ''}`,
    '',
    `Model \`${MODEL}\`, effort \`${EFFORT}\`, ${EVAL_CYCLES} cycles. **Pass rate: ${ok}/${rows.length} (${Math.round((100 * ok) / Math.max(rows.length, 1))}%)**`,
    '',
    '| Fixture | Parses | Evaluates | Events | Tempo | Instruments | Notes |',
    '|---|---|---|---|---|---|---|',
  ];
  for (const r of rows) {
    const c = r.check;
    const notes = [
      r.stopReason && r.stopReason !== 'end_turn' ? `stop: ${r.stopReason}` : '',
      c?.bpm !== null && c?.bpm !== undefined ? `${c.bpm} BPM` : '',
      c?.missingInstruments.length ? `missing ${c.missingInstruments.join(', ')}` : '',
      (r.error ?? c?.error ?? '').slice(0, 120).replace(/\|/g, '\\|').replace(/\n/g, ' '),
      `${r.seconds}s`,
    ]
      .filter(Boolean)
      .join('; ');
    lines.push(
      `| ${r.fixture.id} | ${mark(c?.parses ?? false)} | ${mark(c?.evaluates ?? false)} | ${c ? `${mark(c.hasEvents)} ${c.events}` : '❌'} | ${mark(c?.tempo ?? false)} | ${mark(c?.instruments ?? false)} | ${notes} |`,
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
    const row: Row = { fixture, check: null, stopReason: null, seconds: 0 };
    try {
      const { code, stop } = client
        ? await generate(client, fixture)
        : { code: fixture.reference, stop: null };
      row.stopReason = stop;
      row.check = await checkOutput(code, fixture.constraints);
    } catch (e) {
      // Provider errors: record the type and status only, never a response body.
      row.error =
        e instanceof Anthropic.APIError
          ? `${e.constructor.name} ${e.status ?? ''}`.trim()
          : 'harness error';
    }
    row.seconds = Math.round((Date.now() - started) / 100) / 10;
    rows.push(row);
    console.log(`${fixture.id}: ${row.check && passed(row.check) ? 'pass' : 'fail'}`);
  }

  const md = report(rows, dryRun);
  console.log(`\n${md}`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
}

await main();
// The headless evaluator loads Strudel, which can keep timers alive.
process.exit(0);
