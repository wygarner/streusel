// Prompt eval: `pnpm --filter @streusel/prompts eval [-- --dry-run] [-- --only <id>] [-- --repeat 3]`.
// Live runs call Anthropic with ANTHROPIC_API_KEY using the same requests the app sends: `buildRequest`
// (v1) for new/edit fixtures, `buildChatRequest` (v2) for chat fixtures, and the agent loop
// (`runAgentTurn` over `buildAgentRequest` and `buildProviderRequest`, v6 and v7) for chat and agent
// fixtures, with checks 15–18 (the code standard, #68) on their replies to fixtures that set `standard`,
// and fixture executors behind the tools (task brief A19).
// Non-blocking in CI: the exit code is 0 unless the harness itself breaks. Prints fixture ids and
// scores only (fixtures are repo data, never user data); never prints the key or song code.
import { appendFileSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import type { BetaMessage } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { AiAssistantBlock, type AiStopReason } from '@streusel/shared';
import {
  AGENT_PROMPT_VERSIONS,
  buildAgentRequest,
  buildChatRequest,
  buildProviderRequest,
  buildRequest,
  editCorrection,
  extractCode,
  runAgentTurn,
  type AgentStream,
} from '../index.js';
import { loadCatalog, type EvalCatalog } from './catalog.js';
import { fixtureExecutors } from './executors.js';
import {
  isAgent,
  isChat,
  loadFixtures,
  referenceOf,
  type AgentFixture,
  type ChatFixture,
  type Fixture,
} from './fixtures.js';
import { report, versionsOf, type Row } from './report.js';
import { scoreOutput, scorePassed } from './score.js';

interface Output {
  output: string;
  stop: string | null;
  toolsCalled?: AgentFixture['expectTools'];
  lookups?: number;
}

/** The provider's blocks as the local API returns them: the agent loop sends them back unchanged. */
function assistantBlocks(message: BetaMessage): AiAssistantBlock[] {
  const blocks: AiAssistantBlock[] = [];
  for (const b of message.content) {
    if (b.type === 'text') blocks.push({ type: 'text', text: b.text });
    else if (b.type === 'thinking')
      blocks.push({ type: 'thinking', thinking: b.thinking, signature: b.signature });
    else if (b.type === 'redacted_thinking')
      blocks.push({ type: 'redacted_thinking', data: b.data });
    else if (b.type === 'tool_use')
      blocks.push(
        AiAssistantBlock.parse({ type: 'tool_use', id: b.id, name: b.name, input: b.input }),
      );
  }
  return blocks;
}

function stopReason(reason: BetaMessage['stop_reason']): AiStopReason {
  if (reason === 'end_turn' || reason === 'stop_sequence') return 'end_turn';
  if (reason === 'tool_use' || reason === 'refusal') return reason;
  if (reason === 'max_tokens' || reason === 'model_context_window_exceeded') return 'max_tokens';
  throw new Error(`unexpected stop reason: ${reason}`);
}

/** The eval's transport: the provider directly, with the request the local API would build. */
function providerStream(client: Anthropic): AgentStream {
  return async (envelope, { onText, signal }) => {
    const stream = client.beta.messages.stream(buildProviderRequest(envelope), { signal });
    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta')
        onText(event.delta.text);
    }
    const message = await stream.finalMessage();
    return {
      content: assistantBlocks(message),
      stopReason: stopReason(message.stop_reason),
      usage: { inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens },
    };
  };
}

async function generate(
  client: Anthropic,
  f: Fixture,
  version: string,
  catalog: EvalCatalog,
): Promise<Output> {
  const agentVersion = AGENT_PROMPT_VERSIONS.find((v) => v === version);
  if (agentVersion && (isChat(f) || isAgent(f))) {
    const conversation = f as ChatFixture | AgentFixture;
    const { request } = buildAgentRequest(
      {
        turns: conversation.turns ?? [],
        message: conversation.message,
        currentCode: conversation.currentCode,
      },
      agentVersion,
    );
    const turn = await runAgentTurn({
      request,
      stream: providerStream(client),
      executors: fixtureExecutors(isAgent(f) ? f : {}, catalog),
      check: (text) => editCorrection(text, conversation.currentCode),
    });
    return {
      output: turn.text,
      stop: turn.stopReason,
      toolsCalled: turn.toolsCalled,
      lookups: turn.lookups,
    };
  }
  const request = isChat(f)
    ? buildChatRequest({ turns: f.turns ?? [], message: f.message, currentCode: f.currentCode })
        .request
    : buildRequest(f as Exclude<Fixture, ChatFixture | AgentFixture>);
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
  const repeat = args.includes('--repeat') ? Number(args[args.indexOf('--repeat') + 1]) : 1;
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > 10)
    throw new Error('--repeat takes 1–10');
  const fixtures = loadFixtures().filter((f) => !only || f.id === only);
  if (!dryRun && !process.env.ANTHROPIC_API_KEY) {
    console.log('ANTHROPIC_API_KEY is not set: skipping the live prompt eval.');
    return;
  }
  const client = dryRun ? null : new Anthropic({ maxRetries: 2 });
  const catalog = loadCatalog();

  const rows: Row[] = [];
  for (let run = 1; run <= (dryRun ? 1 : repeat); run++) {
    for (const fixture of fixtures) {
      for (const version of versionsOf(fixture)) {
        const started = Date.now();
        const row: Row = { fixture, version, run, score: null, stopReason: null, seconds: 0 };
        try {
          const out: Output = client
            ? await generate(client, fixture, version, catalog)
            : { output: referenceOf(fixture, version), stop: null };
          row.stopReason = out.stop;
          if (out.lookups !== undefined) row.lookups = out.lookups;
          row.score = await scoreOutput(fixture, out.output, {
            ...(out.toolsCalled ? { toolsCalled: out.toolsCalled } : {}),
            catalog,
            version,
          });
        } catch (e) {
          // Provider errors: record the type and status only, never a response body.
          row.error =
            e instanceof Anthropic.APIError
              ? `${e.constructor.name} ${e.status ?? ''}`.trim()
              : 'harness error';
        }
        row.seconds = Math.round((Date.now() - started) / 100) / 10;
        rows.push(row);
        console.log(
          `${fixture.id} ${version}${repeat > 1 ? ` #${run}` : ''}: ${row.score && scorePassed(row.score) ? 'pass' : 'fail'}`,
        );
      }
    }
  }

  const md = report(rows, dryRun);
  console.log(`\n${md}`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
}

await main();
// The headless evaluator loads Strudel, which can keep timers alive.
process.exit(0);
