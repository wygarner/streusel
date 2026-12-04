export const EXAMPLE_OPEN = '<example>';
export const EXAMPLE_CLOSE = '</example>';
export const MAX_TEACHING_EXAMPLES = 4;
export const MAX_EXAMPLE_TITLE_CHARS = 80;
export const MAX_EXAMPLE_PROSE_CHARS = 4_000;
export const MAX_EXAMPLE_CODE_CHARS = 50_000;
export const MIN_EXAMPLE_CYCLES = 1;
export const MAX_EXAMPLE_CYCLES = 16;

export interface TeachingExample {
  title: string;
  cycles: number;
  code: string;
  explanation: string;
  listen: string;
  practice: string;
}

export interface TeachingReply {
  message: string;
  examples: TeachingExample[];
  incomplete: boolean;
  invalid: boolean;
}

const FORBIDDEN = /<(?:file|edit)(?:\s|>)/i;
const BLOCK =
  /^<example>\s*<title>([\s\S]*?)<\/title>\s*<cycles>([\s\S]*?)<\/cycles>\s*<code>([\s\S]*?)<\/code>\s*<explanation>([\s\S]*?)<\/explanation>\s*<listen>([\s\S]*?)<\/listen>\s*<practice>([\s\S]*?)<\/practice>\s*<\/example>$/;
const RESERVED = /<\/?(?:example|title|cycles|code|explanation|listen|practice|file|edit)(?:\s|>)/i;

function normalizeMessage(parts: string[]): string {
  return parts
    .join('\n\n')
    .trim()
    .replace(/\n{3,}/g, '\n\n');
}

function parseBlock(raw: string): TeachingExample | null {
  const match = BLOCK.exec(raw);
  if (!match) return null;
  const [, rawTitle, rawCycles, rawCode, rawExplanation, rawListen, rawPractice] = match;
  const title = rawTitle!.trim();
  const code = rawCode!.replace(/^\s*\n/, '').trimEnd();
  const explanation = rawExplanation!.trim();
  const listen = rawListen!.trim();
  const practice = rawPractice!.trim();
  const cyclesText = rawCycles!.trim();
  if (!/^\d{1,2}$/.test(cyclesText)) return null;
  const cycles = Number(cyclesText);
  if (
    !title ||
    title.length > MAX_EXAMPLE_TITLE_CHARS ||
    !code ||
    code.length > MAX_EXAMPLE_CODE_CHARS ||
    !explanation ||
    explanation.length > MAX_EXAMPLE_PROSE_CHARS ||
    !listen ||
    listen.length > MAX_EXAMPLE_PROSE_CHARS ||
    !practice ||
    practice.length > MAX_EXAMPLE_PROSE_CHARS ||
    cycles < MIN_EXAMPLE_CYCLES ||
    cycles > MAX_EXAMPLE_CYCLES ||
    RESERVED.test(code)
  )
    return null;
  return { title, cycles, code: `${code}\n`, explanation, listen, practice };
}

/** Parses a streamed or final v10 reply. Only complete, valid example blocks are exposed. */
export function parseTeachingReply(text: string, final = false): TeachingReply {
  const messages: string[] = [];
  const examples: TeachingExample[] = [];
  let at = 0;
  let incomplete = false;
  let invalid = FORBIDDEN.test(text);
  while (!invalid) {
    const open = text.indexOf(EXAMPLE_OPEN, at);
    if (open === -1) {
      const rest = text.slice(at);
      // Hide a partial opening tag while it streams.
      let visible = rest;
      for (let n = Math.min(EXAMPLE_OPEN.length - 1, rest.length); n > 0; n--) {
        if (EXAMPLE_OPEN.startsWith(rest.slice(-n))) {
          visible = rest.slice(0, -n);
          incomplete = true;
          break;
        }
      }
      if (visible.trim()) messages.push(visible);
      break;
    }
    if (text.slice(at, open).trim()) messages.push(text.slice(at, open));
    const close = text.indexOf(EXAMPLE_CLOSE, open + EXAMPLE_OPEN.length);
    if (close === -1) {
      incomplete = true;
      if (final) invalid = true;
      break;
    }
    if (examples.length >= MAX_TEACHING_EXAMPLES) {
      invalid = true;
      break;
    }
    const end = close + EXAMPLE_CLOSE.length;
    const example = parseBlock(text.slice(open, end));
    if (!example) {
      invalid = true;
      break;
    }
    examples.push(example);
    at = end;
  }
  return { message: normalizeMessage(messages), examples, incomplete, invalid };
}

/** One correction request for the agent loop; null means the final reply is valid. */
export function teachingCorrection(text: string): string | null {
  const parsed = parseTeachingReply(text, true);
  if (!parsed.invalid && !parsed.incomplete) return null;
  return 'Your reply did not match the educational example contract. Reply again without <file> or <edit>. Use only complete <example> blocks with title, cycles, code, explanation, listen and practice fields in that order.';
}

function safeJson(value: unknown): string {
  return JSON.stringify(value).replace(/[<>&]/g, (c) =>
    c === '<' ? '\\u003c' : c === '>' ? '\\u003e' : '\\u0026',
  );
}

/** Current in-memory example state for a retained assistant turn, framed as data for a follow-up. */
export function exampleState(examples: readonly TeachingExample[]): string {
  if (!examples.length) return '';
  return `<example_state>\n${safeJson(examples)}\n</example_state>`;
}
