import { checkStandard, stripComments } from '@streusel/pattern-gen';
import { INSTRUMENT_COLORS } from '@streusel/shared';
import { evaluateHeadless, type HeadlessEvent } from '@streusel/pattern-gen/headless';
import { transpiler } from '@strudel/transpiler';
import { catalogHas, type EvalCatalog } from './catalog.js';

export const EVAL_CYCLES = 8;
/** Check 14 looks at the first 4 cycles (bars). */
export const GROOVE_CYCLES = 4;
/**
 * Check 14: how far (in cycles) an onset may sit from its grid position. Wide enough for 16th swing
 * (`swingBy(1/3, 4)` moves an offbeat by 1/24 cycle), narrower than one 16th (1/16), so a hit on the
 * neighbouring 16th never counts.
 */
export const GROOVE_TOLERANCE = 0.045;
/** Check 13 default: share of pitched notes allowed outside the scale (chromatic passing notes). */
export const KEY_TOLERANCE = 0.1;

export interface Constraints {
  bpm?: number;
  /** Default ±3 BPM. */
  bpmTolerance?: number;
  /** Sound names that must appear as an event's `s` value. */
  instruments?: string[];
  /** Default 1. */
  minEvents?: number;
  /**
   * Chat edits: sounds already in the current file that the request didn't ask to change. Each must
   * still appear as an event's `s` value (check 8: the edit kept the rest of the pattern).
   */
  keepInstruments?: string[];
  /**
   * Check 13 (in key): a scale such as `"A:minor"` or `"Eb:major"`. The pitched notes of `parts` (or
   * of every part when `parts` is unset) must be in it, within `keyTolerance`.
   */
  scale?: string;
  /** Check 13: the sounds (`s`) whose notes are checked. */
  parts?: string[];
  /** Check 13: default 0.1 (10% chromatic notes allowed). */
  keyTolerance?: number;
  /** Check 13: at least this many different pitches among the checked notes. */
  minPitches?: number;
  /**
   * Check 14 (groove): sound → onset positions within a cycle (0 ≤ p < 1) it must hit in each of the
   * first 4 cycles. `"sd|cp"` accepts either sound. Extra hits are allowed.
   */
  hits?: Record<string, number[]>;
}

/** Checks 15–19: the Streusel code standard (#68, #84), for v4+ replies to fixtures that set `standard`. */
export interface StandardCheck {
  mode: 'new' | 'edit';
  /** The user asked for controls. */
  controls?: boolean;
  /** The user asked for a piano roll (#84): adding one isn't imposed, and from v5 check 19 applies. */
  pianoroll?: boolean;
  /** v5 (#84): new files need labels (check 15); an asked-for piano roll must be labelled (check 19). */
  labels?: boolean;
  /** Check 18: the file before the edit. */
  original?: string;
}

/** Most sliders the agent may add when the user didn't ask for controls. */
export const MAX_UNASKED_SLIDERS = 2;

/** Fixture-level options for checks 10–12 (agent fixtures) and 15–18 (the code standard). */
export interface CheckOptions {
  /** Check 10: the file must match it (a song credit comment). */
  credit?: RegExp;
  /** Check 11: the file must match none of them. */
  forbid?: RegExp[];
  /** Check 12: every event's sound (and bank) must exist in it. */
  catalog?: EvalCatalog;
  /** Checks 15–18. */
  standard?: StandardCheck;
}

export interface CheckResult {
  parses: boolean;
  evaluates: boolean;
  hasEvents: boolean;
  /** null when the fixture sets no tempo constraint. */
  tempo: boolean | null;
  instruments: boolean | null;
  /** null when the fixture sets no keepInstruments. */
  kept: boolean | null;
  /** Check 10; null when not required. */
  credit: boolean | null;
  /** Check 11; null when no patterns are forbidden. */
  clean: boolean | null;
  /** Check 12; null without a catalogue. */
  catalog: boolean | null;
  /** Check 13; null without a scale. */
  inKey: boolean | null;
  /** Check 14; null without hits. */
  groove: boolean | null;
  /** Check 15: a new file follows the code standard. null unless checked. */
  standard: boolean | null;
  /** Check 16: every mix line has its instrument's fixed colour. null unless checked. */
  colors: boolean | null;
  /** Check 17: sliders only when asked (at most 2 otherwise; at least 1 when asked). null unless checked. */
  sliders: boolean | null;
  /** Check 18: an edit didn't impose the standard (header, piano roll, sliders) on the user's file. */
  keptStyle: boolean | null;
  /** Check 19 (v5, #84): an asked-for piano roll is coloured and labelled. null unless checked. */
  labelledRoll: boolean | null;
  /** Check 15: `checkStandard` failure codes. */
  standardFailures: string[];
  /** Check 17: sliders in the code (comments ignored). */
  sliderCount: number | null;
  events: number;
  bpm: number | null;
  missingInstruments: string[];
  missingKept: string[];
  /** Check 11: the forbidden patterns that matched (their source, never file text). */
  forbidden: string[];
  /** Check 12: sounds not in the catalogue (`bank/s` for banked drums). */
  unknownSounds: string[];
  /** Check 13: share of checked notes outside the scale, and distinct pitches. */
  outOfKey: number | null;
  pitches: number | null;
  /** Check 14: `sound@position` hits missing in at least one of the first 4 cycles. */
  missingHits: string[];
  error?: string;
}

export const passed = (r: CheckResult) =>
  r.parses &&
  r.evaluates &&
  r.hasEvents &&
  r.tempo !== false &&
  r.instruments !== false &&
  r.kept !== false &&
  r.credit !== false &&
  r.clean !== false &&
  r.catalog !== false &&
  r.inKey !== false &&
  r.groove !== false &&
  r.standard !== false &&
  r.colors !== false &&
  r.sliders !== false &&
  r.keptStyle !== false &&
  r.labelledRoll !== false;

/**
 * The eval's checks: parses, evaluates headlessly, events over 8 cycles, tempo and instruments, and
 * for agent fixtures credit, forbidden content, catalogue sounds, key and groove.
 */
export async function checkOutput(
  code: string,
  c: Constraints = {},
  opts: CheckOptions = {},
): Promise<CheckResult> {
  const forbidden = (opts.forbid ?? []).filter((re) => re.test(code)).map((re) => re.source);
  const result: CheckResult = {
    parses: false,
    evaluates: false,
    hasEvents: false,
    tempo: c.bpm === undefined ? null : false,
    instruments: c.instruments?.length ? false : null,
    kept: c.keepInstruments?.length ? false : null,
    credit: opts.credit ? opts.credit.test(code) : null,
    clean: opts.forbid?.length ? forbidden.length === 0 : null,
    catalog: opts.catalog ? false : null,
    inKey: c.scale ? false : null,
    groove: c.hits && Object.keys(c.hits).length ? false : null,
    events: 0,
    bpm: null,
    missingInstruments: [...(c.instruments ?? [])],
    missingKept: [...(c.keepInstruments ?? [])],
    forbidden,
    unknownSounds: [],
    outOfKey: null,
    pitches: null,
    missingHits: [],
    ...standardChecks(code, opts.standard),
  };
  try {
    transpiler(code);
    result.parses = true;
  } catch (e) {
    result.error = e instanceof Error ? e.message : String(e);
    return result;
  }
  let evaluated;
  try {
    evaluated = await evaluateHeadless(code, { cycles: EVAL_CYCLES });
    result.evaluates = true;
  } catch (e) {
    result.error = e instanceof Error ? e.message : String(e);
    return result;
  }
  const events = evaluated.events;
  result.events = events.length;
  result.hasEvents = result.events >= (c.minEvents ?? 1);
  if (evaluated.cps !== null) result.bpm = Math.round(evaluated.cps * 240 * 100) / 100;
  if (c.bpm !== undefined) {
    result.tempo = result.bpm !== null && Math.abs(result.bpm - c.bpm) <= (c.bpmTolerance ?? 3);
  }
  // As before #54, so v1 and v2 scores stay comparable: the raw `s` value.
  const sounds = new Set(events.map((e) => String(e.value.s ?? '')));
  if (c.instruments?.length) {
    result.missingInstruments = c.instruments.filter((i) => !sounds.has(i));
    result.instruments = result.missingInstruments.length === 0;
  }
  if (c.keepInstruments?.length) {
    result.missingKept = c.keepInstruments.filter((i) => !sounds.has(i));
    result.kept = result.missingKept.length === 0;
  }
  if (opts.catalog) {
    const unknown = new Set<string>();
    for (const e of events) {
      const s = soundOf(e);
      if (!s) continue;
      const bank = typeof e.value.bank === 'string' ? e.value.bank : undefined;
      if (!catalogHas(opts.catalog, s, bank)) unknown.add(bank ? `${bank}/${s}` : s);
    }
    result.unknownSounds = [...unknown].sort();
    result.catalog = unknown.size === 0;
  }
  if (c.scale) {
    const key = checkKey(events, c);
    result.outOfKey = key.outOfKey;
    result.pitches = key.pitches;
    result.inKey = key.ok;
  }
  if (result.groove !== null) {
    result.missingHits = checkGroove(events, c.hits!);
    result.groove = result.missingHits.length === 0;
  }
  return result;
}

const SLIDER = /\bslider\(/g;

/** Checks 15–19: static text checks with pattern-gen's `checkStandard` (comments ignored). */
export function standardChecks(
  code: string,
  s: StandardCheck | undefined,
): Pick<
  CheckResult,
  | 'standard'
  | 'colors'
  | 'sliders'
  | 'keptStyle'
  | 'labelledRoll'
  | 'standardFailures'
  | 'sliderCount'
> {
  if (!s)
    return {
      standard: null,
      colors: null,
      sliders: null,
      keptStyle: null,
      labelledRoll: null,
      standardFailures: [],
      sliderCount: null,
    };
  const body = stripComments(code);
  const sliderCount = body.match(SLIDER)?.length ?? 0;
  const labelledRoll = s.pianoroll && s.labels ? isLabelledRoll(body) : null;
  if (s.mode === 'new') {
    const failures = checkStandard(code, {
      kind: 'create',
      ...(s.labels ? { labels: true } : {}),
    }).failures.map((f) => f.code);
    return {
      standard: failures.length === 0,
      colors: !failures.includes('color') && !failures.includes('mix'),
      sliders: s.controls ? sliderCount >= 1 : sliderCount <= MAX_UNASKED_SLIDERS,
      keptStyle: null,
      labelledRoll,
      standardFailures: [...new Set(failures)],
      sliderCount,
    };
  }
  // An edit keeps the user's style: nothing from the standard the file didn't already have, except
  // what the user asked for (controls; a piano roll, which from v5 brings colours and labels, #84).
  const before = stripComments(s.original ?? '');
  const added = (re: RegExp) => !re.test(before) && re.test(body);
  // The header is a comment, so it is looked for in the raw code.
  const addedHeader = !/@details/.test(s.original ?? '') && /@details/.test(code);
  const imposed =
    addedHeader ||
    (!s.pianoroll && added(/\.pianoroll\(/)) ||
    (!s.controls && added(/\bslider\(/)) ||
    (!!s.labels && !s.pianoroll && (added(/\.color\(/) || added(/\.label\(/)));
  return {
    standard: null,
    colors: null,
    sliders: null,
    keptStyle: !imposed,
    labelledRoll,
    standardFailures: [],
    sliderCount,
  };
}

const ROLL_WITH_LABELS =
  /\.pianoroll\(\s*\{[^{}]*\blabels\s*:\s*(?:1|true)\b[^{}]*\}\s*\)\s*;?\s*$/;
const PART_COLOR = /\.color\(\s*(["'`])([^"'`]*)\1\s*\)/;
const PART_LABEL = /\.label\(\s*(["'`])\s*[^"'`\s][^"'`]*\1\s*\)/;
const FIXED_COLORS = new Set<string>(Object.values(INSTRUMENT_COLORS));

/**
 * Check 19 (#84): the code ends with `.pianoroll({ labels: 1 })`, and every top-level part of the
 * played expression has a fixed instrument colour and a non-empty label. When the rolled expression is
 * a `stack(...)`, its arguments are the parts; otherwise the whole final statement is one part.
 * `body` has comments stripped.
 */
export function isLabelledRoll(body: string): boolean {
  const code = body.trimEnd();
  if (!ROLL_WITH_LABELS.test(code)) return false;
  const rollAt = code.lastIndexOf('.pianoroll(');
  const depth = depthMap(code);
  const parts = topLevelParts(code, rollAt, depth);
  return (
    parts.length > 0 &&
    parts.every((part) => {
      const colour = PART_COLOR.exec(part)?.[2];
      return colour !== undefined && FIXED_COLORS.has(colour) && PART_LABEL.test(part);
    })
  );
}

/** Paren/bracket/brace depth before each character, with `-1` inside strings. */
function depthMap(code: string): number[] {
  const out: number[] = [];
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < code.length; i++) {
    const c = code[i]!;
    if (quote) {
      out.push(-1);
      if (c === '\\') {
        out.push(-1);
        i++;
      } else if (c === quote) quote = null;
      continue;
    }
    out.push(depth);
    if (c === '"' || c === "'" || c === '`') quote = c;
    else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
  }
  return out;
}

/** The parts the piano roll at `rollAt` draws: a `stack(...)`'s arguments, or the final statement. */
function topLevelParts(code: string, rollAt: number, depth: number[]): string[] {
  const base = depth[rollAt] ?? 0;
  // The start of the rolled statement: after the last top-level newline not followed by `.` or `)`.
  let start = 0;
  for (let i = rollAt - 1; i >= 0; i--) {
    if (code[i] === '\n' && depth[i] === base && !/^\s*[.)\]]/.test(code.slice(i + 1))) {
      start = i + 1;
      break;
    }
  }
  const statement = code.slice(start, rollAt).trim();
  const stack = /^stack\(/.exec(statement);
  if (!stack || !statement.endsWith(')')) return [statement];
  const offset = start + code.slice(start).indexOf('stack(') + 'stack('.length;
  // The stack's own closing paren: the first `)` back at its depth.
  let close = -1;
  for (let i = offset; i < rollAt; i++)
    if (code[i] === ')' && depth[i] === base + 1) {
      close = i;
      break;
    }
  if (close === -1) return [statement];
  // A stack chained further (`stack(...).gain(0.5)`) is one part: the chain must carry colour and label.
  const chain = code.slice(close + 1, rollAt).trim();
  if (chain !== '') return [chain];
  const parts: string[] = [];
  let from = offset;
  for (let i = offset; i < close; i++)
    if (code[i] === ',' && depth[i] === base + 1) {
      parts.push(code.slice(from, i));
      from = i + 1;
    }
  parts.push(code.slice(from, close));
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** The sound name without a `:variant` suffix. */
function soundOf(e: HeadlessEvent): string {
  const s = e.value.s;
  return typeof s === 'string' ? s.split(':')[0]! : '';
}

// ---------------------------------------------------------------------------------------------------
// Check 13: notes in key.

const LETTER: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

/** MIDI number of a note value: a number, or a name such as `Eb3`, `c#4`, `fs2` or `a` (octave 3). */
export function noteToMidi(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const m = /^([a-gA-G])([#sbf]*)(-?\d+)?$/.exec(value.trim());
  if (!m) return null;
  let pc = LETTER[m[1]!.toLowerCase()]!;
  for (const acc of m[2]!) pc += acc === '#' || acc === 's' ? 1 : -1;
  const octave = m[3] === undefined ? 3 : Number(m[3]);
  return (octave + 1) * 12 + pc;
}

const MODES: Record<string, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  ionian: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  locrian: [0, 1, 3, 5, 6, 8, 10],
  'harmonic minor': [0, 2, 3, 5, 7, 8, 11],
  'melodic minor': [0, 2, 3, 5, 7, 9, 11],
  'major pentatonic': [0, 2, 4, 7, 9],
  'minor pentatonic': [0, 3, 5, 7, 10],
};

/** The pitch classes of a scale such as `"A:minor"` or `"Eb:major"`. Throws on an unknown one. */
export function scalePitchClasses(scale: string): Set<number> {
  const [root, mode = 'major'] = scale.split(':');
  const rootMidi = noteToMidi(root);
  const steps = MODES[mode.trim().toLowerCase()];
  if (rootMidi === null || !steps) throw new Error(`unknown scale in fixture: ${scale}`);
  return new Set(steps.map((s) => (rootMidi + s) % 12));
}

function checkKey(events: HeadlessEvent[], c: Constraints) {
  const inScale = scalePitchClasses(c.scale!);
  const parts = c.parts?.length ? new Set(c.parts) : null;
  const notes: number[] = [];
  for (const e of events) {
    if (parts && !parts.has(soundOf(e))) continue;
    const midi = noteToMidi(e.value.note);
    if (midi !== null) notes.push(Math.round(midi));
  }
  if (!notes.length) return { ok: false, outOfKey: null, pitches: 0 };
  const out = notes.filter((n) => !inScale.has(((n % 12) + 12) % 12)).length / notes.length;
  const pitches = new Set(notes).size;
  return {
    ok: out <= (c.keyTolerance ?? KEY_TOLERANCE) && pitches >= (c.minPitches ?? 1),
    outOfKey: Math.round(out * 100) / 100,
    pitches,
  };
}

// ---------------------------------------------------------------------------------------------------
// Check 14: the groove's defining hits.

function checkGroove(events: HeadlessEvent[], hits: Record<string, number[]>): string[] {
  const missing: string[] = [];
  for (const [spec, positions] of Object.entries(hits)) {
    const names = new Set(spec.split('|'));
    const onsets = events.filter((e) => names.has(soundOf(e))).map((e) => e.cycleStart);
    for (const p of positions) {
      for (let cycle = 0; cycle < GROOVE_CYCLES; cycle++) {
        const at = cycle + p;
        if (!onsets.some((o) => Math.abs(o - at) <= GROOVE_TOLERANCE)) {
          missing.push(`${spec}@${p}`);
          break;
        }
      }
    }
  }
  return missing;
}
