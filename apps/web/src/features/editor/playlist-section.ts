import { syntaxTree } from '@codemirror/language';
import { StateField, type EditorState } from '@codemirror/state';

/**
 * The playlist section (#221, spec §1–§2): the one playlist object of a playlist-layout track, read
 * from the syntax tree. Nothing is evaluated.
 *
 * - A **lanes table** is a top-level `const` object whose entries look like `name: { …, clips: … }`.
 * - A **playlist object** is a top-level `const` object whose properties all have string values, with
 *   every key a lane of the lanes table or `section`, and at least one lane. (Stricter than #206's
 *   "playlist page", so `const chords = { A: "C^7 …" }` never counts.)
 * - The section exists only when exactly one playlist object does.
 */

type SyntaxNode = ReturnType<ReturnType<typeof syntaxTree>['resolveInner']>;

export interface Span {
  from: number;
  to: number;
}

/** One step (one bar) of a row: its text and where it is in the document. */
export interface BarStep extends Span {
  text: string;
}

export interface Row {
  /** The lane name, or `section`. */
  key: string;
  /** The whole `key: "…"` property. */
  prop: Span;
  keyRange: Span;
  /** The string, quotes included. */
  str: Span;
  /** The string's content, quotes excluded. */
  content: Span;
  steps: BarStep[];
}

export interface LaneTableEntry {
  name: string;
  prop: Span;
  /** The `color` value's text without quotes, if it is a plain string. */
  color: string | null;
}

export interface LanesTable {
  object: Span;
  entries: LaneTableEntry[];
}

export interface PlaylistSection {
  /** The `const` statement. */
  decl: Span;
  /** The object, braces included. */
  object: Span;
  /** Lane rows and the `section` row, in source order. */
  rows: Row[];
  /** The lane rows only. */
  lanes: Row[];
  sectionRow: Row | null;
  /** The number of bars: the step count of the longest row. */
  bars: number;
  /** Each bar's column width in characters: its widest step. */
  widths: number[];
  /** False when a row has `${…}`: bar commands are off. */
  editable: boolean;
  table: LanesTable;
}

const children = (node: SyntaxNode, name: string) => {
  const out: SyntaxNode[] = [];
  for (let c = node.firstChild; c; c = c.nextSibling) if (c.name === name) out.push(c);
  return out;
};

function keyText(state: EditorState, prop: SyntaxNode): string | null {
  const key = prop.firstChild;
  if (!key) return null;
  if (key.name === 'PropertyDefinition') return state.sliceDoc(key.from, key.to);
  if (key.name === 'String') return state.sliceDoc(key.from + 1, key.to - 1);
  return null;
}

const STRINGS = new Set(['String', 'TemplateString']);
const OPEN: Record<string, string> = { '[': ']', '<': '>', '{': '}', '(': ')' };

/**
 * The steps of a row's text, one per bar: whitespace-separated at the top level, with a bracket group
 * (`[x x]`, `<a b>`) and any operator suffix (`x*2`, `[a b]@3`) as one step.
 */
export function barSteps(text: string, offset = 0): BarStep[] {
  const out: BarStep[] = [];
  const stack: string[] = [];
  let start = -1;
  for (let i = 0; i <= text.length; i++) {
    const ch = text[i];
    const space = ch === undefined || /\s/.test(ch);
    if (space && stack.length === 0) {
      if (start >= 0) {
        out.push({ from: offset + start, to: offset + i, text: text.slice(start, i) });
        start = -1;
      }
      continue;
    }
    if (ch === undefined) break;
    if (start < 0) start = i;
    if (OPEN[ch]) stack.push(OPEN[ch]!);
    else if (stack.length && ch === stack[stack.length - 1]) stack.pop();
  }
  return out;
}

/** The first top-level lanes table, if any. */
export function lanesTable(state: EditorState): LanesTable | null {
  for (const decl of children(syntaxTree(state).topNode, 'VariableDeclaration')) {
    const object = decl.getChild('ObjectExpression');
    if (!object) continue;
    const entries: LaneTableEntry[] = [];
    for (const prop of children(object, 'Property')) {
      const value = prop.lastChild;
      const name = keyText(state, prop);
      if (name === null || value?.name !== 'ObjectExpression') continue;
      let hasClips = false;
      let color: string | null = null;
      for (const p of children(value, 'Property')) {
        const k = keyText(state, p);
        if (k === 'clips') hasClips = true;
        const v = p.lastChild;
        if (k === 'color' && v?.name === 'String') color = state.sliceDoc(v.from + 1, v.to - 1);
      }
      if (hasClips) entries.push({ name, prop: { from: prop.from, to: prop.to }, color });
    }
    if (entries.length) return { object: { from: object.from, to: object.to }, entries };
  }
  return null;
}

/** The playlist section, or null unless the file has exactly one playlist object. */
export function playlistSection(state: EditorState): PlaylistSection | null {
  const table = lanesTable(state);
  if (!table) return null;
  const lanes = new Set(table.entries.map((e) => e.name));
  let found: PlaylistSection | null = null;
  for (const decl of children(syntaxTree(state).topNode, 'VariableDeclaration')) {
    const object = decl.getChild('ObjectExpression');
    if (!object || object.from === table.object.from) continue;
    const props = children(object, 'Property');
    if (props.length === 0) continue;
    const rows: Row[] = [];
    let editable = true;
    let ok = true;
    for (const prop of props) {
      const key = keyText(state, prop);
      const value = prop.lastChild;
      const head = prop.firstChild;
      if (key === null || !value || !head || !STRINGS.has(value.name)) {
        ok = false;
        break;
      }
      if (key !== 'section' && !lanes.has(key)) {
        ok = false;
        break;
      }
      if (value.getChild('Interpolation')) editable = false;
      const content = { from: value.from + 1, to: Math.max(value.from + 1, value.to - 1) };
      rows.push({
        key,
        prop: { from: prop.from, to: prop.to },
        keyRange: { from: head.from, to: head.to },
        str: { from: value.from, to: value.to },
        content,
        steps: barSteps(state.sliceDoc(content.from, content.to), content.from),
      });
    }
    if (!ok || !rows.some((r) => r.key !== 'section')) continue;
    if (found) return null; // Several playlist objects: no section.
    const bars = Math.max(...rows.map((r) => r.steps.length));
    const widths = Array.from({ length: bars }, (_, i) =>
      Math.max(1, ...rows.map((r) => r.steps[i]?.text.length ?? 0)),
    );
    found = {
      decl: { from: decl.from, to: decl.to },
      object: { from: object.from, to: object.to },
      rows,
      lanes: rows.filter((r) => r.key !== 'section'),
      sectionRow: rows.find((r) => r.key === 'section') ?? null,
      bars,
      widths,
      editable,
      table,
    };
  }
  return found;
}

/** Section names over the bars: each name starts a span that runs until the next name. */
export function sectionSpans(
  section: PlaylistSection,
): { name: string; from: number; to: number }[] {
  const row = section.sectionRow;
  if (!row) return [];
  const out: { name: string; from: number; to: number }[] = [];
  row.steps.forEach((step, i) => {
    if (/^[-~.]$/.test(step.text)) return;
    const last = out[out.length - 1];
    if (last) last.to = i;
    out.push({ name: step.text, from: i, to: section.bars });
  });
  return out;
}

/** The playlist section, recomputed when the document or its syntax tree changes. */
export const playlistField = StateField.define<PlaylistSection | null>({
  create: (state) => playlistSection(state),
  update(value, tr) {
    if (tr.docChanged || syntaxTree(tr.state) !== syntaxTree(tr.startState))
      return playlistSection(tr.state);
    return value;
  },
});
