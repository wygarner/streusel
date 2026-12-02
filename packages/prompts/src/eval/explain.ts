// Checks 21–24 and the no-repeat check (v7, #180): a reply that changes the file explains the change in
// Strudel syntax, quoting the code it wrote. Pure text checks on the reply and the applied file.
import type { EditChange } from '../edits.js';

/** Check 23: the most words a reply may have, unless the user asked for detail. */
export const MAX_EXPLAIN_WORDS = 160;

export interface ExplainOptions {
  /** The reply's message text (outside the blocks). */
  message: string;
  /** The file after the change. */
  code: string;
  /** Targeted edits' changes (positions in the original), or null for a whole new file. */
  changes: readonly EditChange[] | null;
  /** The user asked for a detailed explanation: check 23 doesn't apply. */
  detail?: boolean;
  /** Functions or ideas explained earlier in the conversation, which mustn't be explained again. */
  explained?: readonly string[];
}

export interface ExplainResult {
  /** Check 21: every code-like quote is in the file. */
  quotesReal: boolean;
  /** Check 22 (edits): each change has a quote from its lines. null for a whole file. */
  eachExplained: boolean | null;
  /** Check 23: the reply is short. null when the user asked for detail. */
  short: boolean | null;
  /** Check 24 (whole file): at least two quotes from the new file. null for edits. */
  walkthrough: boolean | null;
  /** No re-explaining: each term in `explained` is in at most one sentence. null when none given. */
  noRepeat: boolean | null;
  /** Safe notes for the report: check names and counts only, never quoted text. */
  failures: string[];
}

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Inline code spans and fenced code blocks in a message, in order. */
export function quotes(message: string): string[] {
  const out: string[] = [];
  const prose = message.replace(/```[^\n]*\n([\s\S]*?)```/g, (_, body: string) => {
    out.push(...body.split('\n').map(squash).filter(Boolean));
    return ' ';
  });
  for (const m of prose.matchAll(/`([^`\n]+)`/g)) out.push(squash(m[1]!));
  return out;
}

/** A quote that names code rather than a single symbol: long enough, with code punctuation. */
export const codeLike = (q: string) => q.length >= 4 && /[()".*<>[\]~?!@,]/.test(q);

/** The whole lines of `code` that a change (mapped into the new file) covers. */
function changedLines(code: string, start: number, length: number): string {
  const from = code.lastIndexOf('\n', start - 1) + 1;
  const endAt = code.indexOf('\n', start + length);
  return code.slice(from, endAt === -1 ? code.length : endAt);
}

export function checkExplanation(o: ExplainOptions): ExplainResult {
  const failures: string[] = [];
  const all = quotes(o.message);
  const file = squash(o.code);
  const fake = all.filter((q) => codeLike(q) && !file.includes(q));
  const quotesReal = fake.length === 0;
  if (!quotesReal) failures.push(`${fake.length} quote(s) not in the file`);

  let eachExplained: boolean | null = null;
  let walkthrough: boolean | null = null;
  if (o.changes) {
    // Each change's position in the new file: shift by the size difference of earlier changes.
    let shift = 0;
    let missing = 0;
    for (const c of o.changes) {
      const start = c.from + shift;
      shift += c.insert.length - (c.to - c.from);
      if (!c.insert.trim()) continue; // a deletion has nothing to quote
      const lines = squash(changedLines(o.code, start, c.insert.length));
      if (!all.some((q) => q.length >= 2 && lines.includes(q))) missing++;
    }
    eachExplained = missing === 0;
    if (missing) failures.push(`${missing} change(s) not quoted`);
  } else {
    const inFile = new Set(all.filter((q) => codeLike(q) && file.includes(q)));
    walkthrough = inFile.size >= 2;
    if (!walkthrough) failures.push(`walkthrough quotes ${inFile.size} of 2`);
  }

  const words = o.message.split(/\s+/).filter(Boolean).length;
  const short = o.detail ? null : words <= MAX_EXPLAIN_WORDS;
  if (short === false) failures.push(`${words} words`);

  let noRepeat: boolean | null = null;
  if (o.explained?.length) {
    const sentences = o.message.split(/(?<=[.!?])\s+|\n+/);
    const repeated = o.explained.filter(
      (term) => sentences.filter((s) => s.includes(term)).length > 1,
    );
    noRepeat = repeated.length === 0;
    if (!noRepeat) failures.push(`re-explained ${repeated.length} term(s)`);
  }

  return { quotesReal, eachExplained, short, walkthrough, noRepeat, failures };
}

export const explanationPassed = (r: ExplainResult) =>
  r.quotesReal &&
  r.eachExplained !== false &&
  r.short !== false &&
  r.walkthrough !== false &&
  r.noRepeat !== false;
