import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { evaluateHeadless } from '@streusel/pattern-gen/headless';
import { parseTeachingReply } from '../examples.js';

export interface TeachingFixture {
  id: string;
  message: string;
  currentCode: string;
  reference: string;
  expectedTerms: string[];
  trackElements: string[];
  uncertainty?: boolean;
}

export interface TeachingScore {
  validReply: boolean;
  noTransferInstruction: boolean;
  grounded: boolean;
  located: boolean;
  citations: boolean;
  examplesEvaluate: boolean;
  events: boolean;
}

export const teachingPassed = (score: TeachingScore) =>
  Object.values(score).every((value) => value);

const MARKDOWN_LINK = /\[([^\]\n]+)\]\(([^)\s]+)\)/g;
const TRANSFER = /\b(?:copy|paste|insert|replace)\b/i;
const UNCERTAIN =
  /\b(?:cannot|can't|unable to|not enough information to)\b[\s\S]{0,80}\b(?:map|locate|identify|measure|bar)\b/i;

/** Deterministic quality checks for synthetic, repository-owned v10 teaching fixtures. */
export async function scoreTeaching(
  fixture: TeachingFixture,
  output: string,
): Promise<TeachingScore> {
  const reply = parseTeachingReply(output, true);
  const allText = [
    reply.message,
    ...reply.examples.flatMap((example) => [example.explanation, example.listen, example.practice]),
  ].join('\n');
  const citations = [...allText.matchAll(MARKDOWN_LINK)].every((match) => {
    try {
      const url = new URL(match[2]!);
      return (
        (url.protocol === 'http:' || url.protocol === 'https:') &&
        match[1]!.trim().length > 0 &&
        match[1] !== match[2]
      );
    } catch {
      return false;
    }
  });
  let examplesEvaluate = reply.examples.length > 0;
  let events = reply.examples.length > 0;
  for (const example of reply.examples) {
    try {
      const evaluated = await evaluateHeadless(example.code, { cycles: example.cycles });
      events &&= evaluated.events.length > 0;
    } catch {
      examplesEvaluate = false;
      events = false;
    }
  }
  return {
    validReply: !reply.invalid && !reply.incomplete,
    noTransferInstruction: !TRANSFER.test(allText) && !/<\/?(?:file|edit)(?:\s|>)/i.test(output),
    grounded: fixture.trackElements.every((element) =>
      reply.examples.some((example) => example.code.includes(element)),
    ),
    located: fixture.uncertainty
      ? UNCERTAIN.test(allText)
      : fixture.expectedTerms.every((term) => allText.toLowerCase().includes(term.toLowerCase())),
    citations,
    examplesEvaluate,
    events,
  };
}

export const TEACHING_FIXTURE_DIR = join(import.meta.dirname, '..', '..', 'fixtures', 'teaching');

export function loadTeachingFixtures(dir = TEACHING_FIXTURE_DIR): TeachingFixture[] {
  return readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => JSON.parse(readFileSync(join(dir, file), 'utf8')) as TeachingFixture);
}
