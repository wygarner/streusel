/**
 * Checks whether Strudel code follows the Streusel code standard (#68). Static text checks only: it never
 * evaluates the code, so it is browser-safe. Used by pattern-gen's tests and the prompt eval.
 * Product rules: docs/product-docs/features/code-standard/README.md. Plan: tasks/code-standard/task-brief.md E10.
 */
import { INSTRUMENT_COLORS, INSTRUMENTS, type HeaderKind, type Instrument } from '@streusel/shared';

export type StandardFailureCode =
  | 'header' // no `// @details` comment at the top
  | 'tempo' // no `setcpm(<bpm>/4)`
  | 'instruments' // no instrument group named from INSTRUMENTS
  | 'mix' // no mix line with `.color(...)`
  | 'color' // a mix line's colour isn't its instrument's fixed colour
  | 'pianoroll' // the code doesn't end with `.pianoroll(...)`
  | 'label' // with `labels`: a mix line has no `.label("…")`, or the piano roll doesn't pass `labels: 1`
  | 'sliders'; // an import mix line has no `slider(...)`

export interface StandardFailure {
  code: StandardFailureCode;
  /** Names only (instrument, colour), never a copy of the code. */
  detail: string;
}

export interface StandardResult {
  ok: boolean;
  failures: StandardFailure[];
}

export interface StandardOptions {
  /** `import` also requires one volume slider per instrument in the mix. */
  kind: HeaderKind;
  /**
   * Also require a non-empty `.label("…")` on every mix line and `.pianoroll({ labels: 1 })` (the Create
   * agent from prompt v5, #84). Imports don't use it.
   */
  labels?: boolean;
}

/** Removes `//` and block comments, keeping strings (including template strings) intact. */
export function stripComments(code: string): string {
  let out = '';
  let quote: string | null = null;
  for (let i = 0; i < code.length; i++) {
    const c = code[i]!;
    const next = code[i + 1];
    if (quote) {
      out += c;
      if (c === '\\') {
        out += next ?? '';
        i++;
      } else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      quote = c;
      out += c;
    } else if (c === '/' && next === '/') {
      while (i < code.length && code[i] !== '\n') i++;
      if (i < code.length) out += '\n';
    } else if (c === '/' && next === '*') {
      const end = code.indexOf('*/', i + 2);
      const comment = code.slice(i, end === -1 ? code.length : end + 2);
      out += comment.replace(/[^\n]/g, '');
      i = end === -1 ? code.length : end + 1;
    } else out += c;
  }
  return out;
}

const COLOR_CALL = /\.color\(\s*(["'`])([^"'`]*)\1\s*\)/;
const LABEL_CALL = /\.label\(\s*(["'`])\s*[^"'`\s][^"'`]*\1\s*\)/;
/** `.pianoroll({ labels: 1 })` (or `true`), possibly with other options, at the end of the code. */
const LABELLED_ROLL = /\.pianoroll\(\s*\{[^{}]*\blabels\s*:\s*(?:1|true)\b[^{}]*\}\s*\)\s*;?\s*$/;
const instrumentPattern = (name: string) =>
  new RegExp(
    `(?:(?:^|[^\\w.])(?:${name}\\b|play\\(\\s*(["'\`])${name}\\1\\s*\\)|Object\\.values\\(\\s*${name}\\s*\\))|\\.${name}\\b)`,
  );

/** The instrument a mix line plays: the first name from INSTRUMENTS used at the start of the line's expression. */
function lineInstrument(line: string): Instrument | null {
  let best: { name: Instrument; at: number } | null = null;
  for (const name of INSTRUMENTS) {
    const match = instrumentPattern(name).exec(line);
    if (match && (!best || match.index < best.at)) best = { name, at: match.index };
  }
  return best?.name ?? null;
}

function hasHeader(code: string): boolean {
  // The header is the leading run of comments (line or block) and blank lines.
  let inBlock = false;
  for (const raw of code.split('\n')) {
    const line = raw.trim();
    if (!inBlock && line === '') continue;
    if (!inBlock && !line.startsWith('//') && !line.startsWith('/*')) return false;
    if (line.startsWith('/*')) inBlock = true;
    if (/@details\s+\S/.test(line)) return true;
    if (inBlock && line.includes('*/')) inBlock = false;
  }
  return false;
}

export function checkStandard(code: string, { kind, labels }: StandardOptions): StandardResult {
  const failures: StandardFailure[] = [];
  const fail = (failureCode: StandardFailureCode, detail: string) =>
    failures.push({ code: failureCode, detail });
  const body = stripComments(code);

  if (!hasHeader(code)) fail('header', 'missing // @details header');

  if (!/\bsetcpm\(\s*\d+(?:\.\d+)?\s*\/\s*4\s*\)/.test(body))
    fail('tempo', 'missing setcpm(<bpm>/4)');

  const declared = INSTRUMENTS.filter((name) =>
    new RegExp(
      `(?:\\bconst\\s+${name}\\s*=|^\\s*${name}\\s*:|play\\(\\s*(["'\`])${name}\\1)`,
      'm',
    ).test(body),
  );
  if (declared.length === 0) fail('instruments', 'no instrument group');

  const mixLines = body.split('\n').filter((line) => COLOR_CALL.test(line));
  if (mixLines.length === 0) fail('mix', 'no mix line with .color()');
  for (const line of mixLines) {
    const colour = COLOR_CALL.exec(line)![2]!;
    const instrument = lineInstrument(line);
    if (!instrument) fail('color', `colour ${colour} on a line with no instrument`);
    else if (INSTRUMENT_COLORS[instrument] !== colour)
      fail('color', `${instrument} should be ${INSTRUMENT_COLORS[instrument]}, not ${colour}`);
    if (kind === 'import' && !/\bslider\(/.test(line))
      fail('sliders', `${instrument ?? 'mix line'} has no volume slider`);
    if (labels && !LABEL_CALL.test(line)) fail('label', `${instrument ?? 'mix line'} has no label`);
  }

  if (!/\.pianoroll\([^()]*(?:\([^()]*\)[^()]*)*\)\s*;?\s*$/.test(body.trimEnd()))
    fail('pianoroll', 'does not end with .pianoroll()');
  else if (labels && !LABELLED_ROLL.test(body.trimEnd()))
    fail('label', 'piano roll does not pass labels: 1');

  return { ok: failures.length === 0, failures };
}
