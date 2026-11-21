// Prompt eval: `pnpm --filter @streusel/prompts eval [-- --dry-run] [-- --only <id>]`.
// Live runs call Anthropic with ANTHROPIC_API_KEY (CI secret) using the same request the browser sends:
// `buildRequest` (v1) for new/edit fixtures and `buildChatRequest` (v2) for chat fixtures.
// Non-blocking in CI: the exit code is 0 unless the harness itself breaks. Prints fixture prompts and
// scores only (fixtures are repo data, never user data); never prints the key.
import { appendFileSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import { buildChatRequest, buildRequest, extractCode } from '../index.js';
import { isChat, loadFixtures, type Fixture } from './fixtures.js';
import { report, type Row } from './report.js';
import { scoreOutput, scorePassed } from './score.js';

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
