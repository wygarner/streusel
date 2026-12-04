// Checks 21–24 and the no-repeat check (v7, #180; stricter from v8, #192): a reply that changes the file
// explains the change in Strudel syntax, quoting the code it wrote. Pure text checks on the reply and
// the file before and after. v7 is scored exactly as it shipped, so the two versions stay comparable.
import type { EditChange } from '../edits.js';

/** Check 23 (v7): the most words a reply may have, unless the user asked for detail. */
export const MAX_EXPLAIN_WORDS = 160;
/** Check 23 (v8): the most prose words in a reply with targeted edits, and in a whole-file walkthrough. */
export const MAX_EDIT_PROSE_WORDS = 120;
export const MAX_WALKTHROUGH_PROSE_WORDS = 160;
/** From v8, a quote of code that isn't in the file passes when its sentence says it was removed or replaced. */
export const REMOVAL_WORDS = /\b(remov|replac|instead of|dropp|delet|swapp)/i;
/** v8 (Q6′): a sentence after the first that names an explained term may have at most this many prose words. */
export const MAX_MENTION_WORDS = 15;
/** Check 21 diagnostics (Q8): the most failing quotes the eval report shows. */
export const MAX_FAILING_QUOTES = 3;
/** The versions scored with the v8 rules (Q3–Q6′ and Q9 of the #192 task brief). */
const STRICT_VERSIONS: readonly string[] = ['v8', 'v9', 'v10'];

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
  /** The prompt version scored: v8 and later use the stricter rules (#192). Default v7. */
  version?: string;
  /** v8: the file before the change, for labelled quotes of removed or replaced code. */
  original?: string;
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
  /**
   * No re-explaining. v7: each term in `explained` is in at most one sentence. v8 (Q6′): no sentence
   * but the first that names a term has more than 15 prose words. null when none given.
   */
  noRepeat: boolean | null;
  /** Notes: check names and counts only, never quoted text. */
  failures: string[];
  /**
   * Check 21 diagnostics for the eval report only (#192 Q8): up to 3 quotes not found in the file,
   * as written in the reply. Fixtures are synthetic (#54 A19), so these never hold user data.
   */
  failingQuotes: string[];
}

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
/** v8 (Q9): squashed, and whitespace next to `(`, `)`, `,`, `[` and `]` ignored. */
export const spacingFree = (s: string) => squash(s).replace(/\s*([(),[\]])\s*/g, '$1');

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

const QUOTE = /`([^`\n]+)`/g;

/** The message without fenced code blocks: the prose, with its inline code. */
const withoutFences = (message: string) => message.replace(/```[^\n]*\n[\s\S]*?(```|$)/g, ' ');

/**
 * Sentences of the prose, each with its inline quotes. Quotes are masked while splitting, so a dot
 * inside code (`.slow(4)`) never ends a sentence.
 */
export function sentences(message: string): { text: string; quotes: string[] }[] {
  const spans: string[] = [];
  const masked = withoutFences(message).replace(QUOTE, (_, q: string) => {
    spans.push(q);
    return `\uE000${spans.length - 1}\uE000`;
  });
  return masked
    .split(/(?<=[.!?])\s+|\n+/)
    .filter((t) => t.trim())
    .map((t) => {
      const quotes: string[] = [];
      const text = t.replace(/\uE000(\d+)\uE000/g, (_, i: string) => {
        quotes.push(squash(spans[Number(i)]!));
        return `\`${spans[Number(i)]}\``;
      });
      return { text, quotes };
    });
}

/** Prose words: fenced blocks left out, and each inline quote counted as one word (v8, Q5). */
export function proseWords(message: string): number {
  return withoutFences(message).replace(QUOTE, ' q ').split(/\s+/).filter(Boolean).length;
}

/**
 * Names a reader would use for a part a change touched (v8, Q4): its edit label, and the `.label("…")`
 * values, `const` names and sound names on the changed lines.
 */
export function partNames(lines: string, label?: string): string[] {
  const names = new Set<string>();
  if (label) names.add(label);
  for (const m of lines.matchAll(/\.label\(\s*"([^"]+)"/g)) names.add(m[1]!);
  for (const m of lines.matchAll(/\bconst\s+([A-Za-z_$][\w$]*)/g)) names.add(m[1]!);
  for (const m of lines.matchAll(/(?:^|[^\w.])s\(\s*"\s*([A-Za-z][\w-]*)/g)) names.add(m[1]!);
  for (const m of lines.matchAll(/\.s\(\s*"\s*([A-Za-z][\w-]*)/g)) names.add(m[1]!);
  return [...names].filter((n) => n.trim().length >= 2);
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** `name` appears in `text` as whole words, ignoring case. */
const mentions = (text: string, name: string) =>
  new RegExp(`(^|[^\\w])${escape(name)}($|[^\\w])`, 'i').test(text);

/** The whole lines of `code` that a change (mapped into the new file) covers. */
function changedLines(code: string, start: number, length: number): string {
  const from = code.lastIndexOf('\n', start - 1) + 1;
  const endAt = code.indexOf('\n', start + length);
  return code.slice(from, endAt === -1 ? code.length : endAt);
}

export function checkExplanation(o: ExplainOptions): ExplainResult {
  const strict = STRICT_VERSIONS.includes(o.version ?? 'v7');
  const failures: string[] = [];
  const all = quotes(o.message);
  const file = squash(o.code);
  let fake: string[];
  if (strict) {
    // v8 (Q3): a quote not in the new file passes only as labelled removed or replaced code that was
    // in the file before. Quotes in fenced blocks have no sentence, so they must be in the file.
    // Q9: spacing next to brackets and commas is ignored on both sides.
    const after = spacingFree(o.code);
    const before = spacingFree(o.original ?? '');
    const labelled = new Set(
      sentences(o.message)
        .filter((st) => REMOVAL_WORDS.test(st.text))
        .flatMap((st) => st.quotes.filter((q) => before.includes(spacingFree(q)))),
    );
    fake = all.filter((q) => codeLike(q) && !after.includes(spacingFree(q)) && !labelled.has(q));
  } else {
    fake = all.filter((q) => codeLike(q) && !file.includes(q));
  }
  const quotesReal = fake.length === 0;
  if (!quotesReal) failures.push(`${fake.length} quote(s) not in the file`);
  const failingQuotes = fake.slice(0, MAX_FAILING_QUOTES);

  let eachExplained: boolean | null = null;
  let walkthrough: boolean | null = null;
  if (o.changes) {
    const prose = withoutFences(o.message);
    // Each change's position in the new file: shift by the size difference of earlier changes.
    let shift = 0;
    let missing = 0;
    for (const c of o.changes) {
      const start = c.from + shift;
      shift += c.insert.length - (c.to - c.from);
      if (!c.insert.trim()) {
        // A deletion has nothing to quote. From v8 the reply must still mention a removal (Q4).
        if (strict && !REMOVAL_WORDS.test(prose)) missing++;
        continue;
      }
      const lines = changedLines(o.code, start, c.insert.length);
      const squashed = squash(lines);
      const quoted = all.some((q) => q.length >= 2 && squashed.includes(q));
      const named = strict && partNames(lines, c.label).some((n) => mentions(prose, n));
      if (!quoted && !named) missing++;
    }
    eachExplained = missing === 0;
    if (missing) failures.push(`${missing} change(s) not explained`);
  } else {
    const inFile = new Set(all.filter((q) => codeLike(q) && file.includes(q)));
    walkthrough = inFile.size >= 2;
    if (!walkthrough) failures.push(`walkthrough quotes ${inFile.size} of 2`);
  }

  // v7: every word, at most 160. v8 (Q5): prose words, 120 with edits and 160 for a whole file.
  const words = strict ? proseWords(o.message) : o.message.split(/\s+/).filter(Boolean).length;
  const limit = !strict
    ? MAX_EXPLAIN_WORDS
    : o.changes
      ? MAX_EDIT_PROSE_WORDS
      : MAX_WALKTHROUGH_PROSE_WORDS;
  const short = o.detail ? null : words <= limit;
  if (short === false) failures.push(`${words} words`);

  let noRepeat: boolean | null = null;
  if (o.explained?.length) {
    let repeated: string[];
    if (strict) {
      // Q6′: the summary sentence and short mentions pass; a longer later sentence re-explains.
      const later = sentences(o.message).slice(1);
      repeated = o.explained.filter((term) =>
        later.some((st) => st.text.includes(term) && proseWords(st.text) > MAX_MENTION_WORDS),
      );
    } else {
      const split = o.message.split(/(?<=[.!?])\s+|\n+/);
      repeated = o.explained.filter((term) => split.filter((t) => t.includes(term)).length > 1);
    }
    noRepeat = repeated.length === 0;
    if (!noRepeat) failures.push(`re-explained ${repeated.length} term(s)`);
  }

  return { quotesReal, eachExplained, short, walkthrough, noRepeat, failures, failingQuotes };
}

export const explanationPassed = (r: ExplainResult) =>
  r.quotesReal &&
  r.eachExplained !== false &&
  r.short !== false &&
  r.walkthrough !== false &&
  r.noRepeat !== false;
