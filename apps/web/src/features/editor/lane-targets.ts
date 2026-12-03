import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import { variableAt } from './code-scopes';

/**
 * Jumping from a playlist lane name to the clip that plays it (#206, spec §8), and the one
 * "symbol at" lookup every navigation UI uses. Syntax tree only; nothing is evaluated.
 *
 * - A **playlist page** is an object whose properties all have string values; its property names
 *   are lane names.
 * - A **lanes table** is a top-level `const` object whose entries look like `name: { …, clips: … }`.
 * - A **step letter** is a word in a playlist row that is one of its lane's clip keys (#213, §9).
 */

type SyntaxNode = ReturnType<ReturnType<typeof syntaxTree>['resolveInner']>;

export interface Range {
  from: number;
  to: number;
}

export interface Symbol extends Range {
  /** Where going to the definition lands (the defining name, or a lanes-table key). */
  target: Range;
  /** A playlist lane name (§8), a step letter in a playlist row (§9) or a variable (§6). */
  kind: 'lane' | 'step' | 'variable';
}

const STRINGS = new Set(['String', 'TemplateString']);

const children = (node: SyntaxNode, name: string) => {
  const out: SyntaxNode[] = [];
  for (let c = node.firstChild; c; c = c.nextSibling) if (c.name === name) out.push(c);
  return out;
};
/** A `Property`'s key and value nodes. */
const keyOf = (prop: SyntaxNode) => prop.getChild('PropertyDefinition');
/** A property's key as text: `x:` and `'x':` both give `x`. */
function keyText(state: EditorState, prop: SyntaxNode): string | null {
  const key = prop.firstChild;
  if (!key) return null;
  if (key.name === 'PropertyDefinition') return state.sliceDoc(key.from, key.to);
  if (key.name === 'String') return state.sliceDoc(key.from + 1, key.to - 1);
  return null;
}
const valueOf = (prop: SyntaxNode) => prop.lastChild;

/** The lane name at `pos` in a playlist page, if any. */
function laneNameAt(state: EditorState, pos: number, side: -1 | 1): SyntaxNode | null {
  const node = syntaxTree(state).resolveInner(pos, side);
  if (node.name !== 'PropertyDefinition') return null;
  const object = node.parent?.parent;
  if (object?.name !== 'ObjectExpression') return null;
  const props = children(object, 'Property');
  return props.length > 0 && props.every((p) => STRINGS.has(valueOf(p)?.name ?? '')) ? node : null;
}

export interface LaneEntry {
  key: SyntaxNode;
  clips: SyntaxNode;
}

/** The lanes-table entry for `name`: its key and its `clips` value. */
export function laneEntry(
  state: EditorState,
  name: string,
): { key: SyntaxNode; clips: SyntaxNode } | null {
  for (const decl of children(syntaxTree(state).topNode, 'VariableDeclaration')) {
    const table = decl.getChild('ObjectExpression');
    if (!table) continue;
    for (const prop of children(table, 'Property')) {
      const key = keyOf(prop);
      const value = valueOf(prop);
      if (!key || value?.name !== 'ObjectExpression') continue;
      if (state.sliceDoc(key.from, key.to) !== name) continue;
      const clips = children(value, 'Property').find((p) => {
        const k = keyOf(p);
        return k && state.sliceDoc(k.from, k.to) === 'clips';
      });
      const clipsValue = clips && valueOf(clips);
      if (clipsValue) return { key, clips: clipsValue };
    }
  }
  return null;
}

/** Where a lane name leads: the clips variable, the single clip variable, or else the lanes entry. */
function laneTarget(state: EditorState, entry: LaneEntry): Range {
  const atVariable = (node: SyntaxNode | null | undefined) =>
    node?.name === 'VariableName' ? (variableAt(state, node.from, 1)?.def ?? null) : null;
  const { clips } = entry;
  const direct = atVariable(clips);
  if (direct) return direct;
  if (clips.name === 'ObjectExpression') {
    const props = children(clips, 'Property');
    const only = props.length === 1 ? atVariable(valueOf(props[0]!)) : null;
    if (only) return only;
  }
  return { from: entry.key.from, to: entry.key.to };
}

// ── Step letters (#213, spec §9) ──────────────────────────────────────────────────────────────────

export interface Clip {
  /** The key the playlist rows use (`s`). */
  key: string;
  /** The clip's variable name (`snareBuild`), or null when the clip is written inline. */
  name: string | null;
  /** The clip's definition, or the clips entry's key when it is written inline. */
  target: Range;
  /** The entry's value, for showing an inline clip's first line. */
  value: Range;
}

/** The lane's clips in source order, or null when `clips` isn't an object the file spells out. */
export function laneClips(state: EditorState, entry: LaneEntry): Clip[] | null {
  let object: SyntaxNode | null = entry.clips.name === 'ObjectExpression' ? entry.clips : null;
  if (!object && entry.clips.name === 'VariableName') {
    const def = variableAt(state, entry.clips.from, 1)?.def;
    const node = def && syntaxTree(state).resolveInner(def.from, 1);
    const decl = node?.parent;
    // `const bassClips = { … }`: the object right after this name's `=`.
    let init = node?.nextSibling;
    while (init && (init.name === 'Equals' || init.name === 'TypeAnnotation'))
      init = init.nextSibling;
    if (decl?.name === 'VariableDeclaration' && init?.name === 'ObjectExpression') object = init;
  }
  if (!object) return null;
  const out: Clip[] = [];
  for (const prop of children(object, 'Property')) {
    const key = keyText(state, prop);
    const value = valueOf(prop);
    const head = prop.firstChild;
    if (key === null || !value || !head || value.from === head.from) continue;
    const variable = value.name === 'VariableName' ? variableAt(state, value.from, 1) : null;
    out.push({
      key,
      name: variable ? state.sliceDoc(value.from, value.to) : null,
      target: variable
        ? { from: variable.def.from, to: variable.def.to }
        : { from: head.from, to: head.to },
      value: { from: value.from, to: value.to },
    });
  }
  return out;
}

export interface Step extends Range {
  /** The word under the pointer (`s`). */
  word: string;
  /** The lane name (`fills`). */
  lane: string;
  entry: LaneEntry;
  /** The lane's clips, or null when they can't be listed (the clips variable is shown instead). */
  clips: Clip[] | null;
  /** The clip this word plays, when the clips are listed. */
  clip: Clip | null;
  /** The card is for the lane name itself (`fills:`), not one of its steps (#219, spec §10). */
  onLane?: true;
}

/** Mini-notation operators whose argument follows directly: `x*2`, `x@3`, `x:1`, `x!2`, `x?0.3`. */
const OPERATORS = new Set(['*', '/', '@', '!', ':', '?', '%']);
const WORD = /[A-Za-z0-9_$]+/g;

/** The words of a playlist row: its text without quotes or `${…}`, minus operator arguments. */
function rowWords(state: EditorState, str: SyntaxNode): Range[] {
  const skip: Range[] = [];
  for (let c = str.firstChild; c; c = c.nextSibling)
    if (c.name === 'Interpolation') skip.push({ from: c.from, to: c.to });
  const from = str.from + 1;
  const to = str.to - 1;
  const text = state.sliceDoc(from, to);
  const out: Range[] = [];
  for (const m of text.matchAll(WORD)) {
    const start = from + m.index;
    const end = start + m[0].length;
    if (/^_+$/.test(m[0])) continue; // `_` holds the previous step
    if (m.index > 0 && OPERATORS.has(text[m.index - 1]!)) continue;
    if (skip.some((r) => start < r.to && end > r.from)) continue;
    out.push({ from: start, to: end });
  }
  return out;
}

/** The step letter at `pos` in a playlist row, if any. */
export function stepAt(state: EditorState, pos: number, side: -1 | 0 | 1 = 0): Step | null {
  for (const s of side === 0 ? ([1, -1] as const) : [side]) {
    const str = syntaxTree(state).resolveInner(pos, s);
    if (!STRINGS.has(str.name)) continue;
    const prop = str.parent;
    const key = prop?.name === 'Property' ? keyOf(prop) : null;
    if (!key || valueOf(prop!)?.from !== str.from) continue;
    if (!laneNameAt(state, key.from, 1)) continue;
    const word = rowWords(state, str).find((w) =>
      s === 1 ? w.from <= pos && pos < w.to : w.from < pos && pos <= w.to,
    );
    if (!word) continue;
    const lane = state.sliceDoc(key.from, key.to);
    const entry = laneEntry(state, lane);
    if (!entry) continue;
    const text = state.sliceDoc(word.from, word.to);
    const clips = laneClips(state, entry);
    const clip = clips?.find((c) => c.key === text) ?? null;
    // A word that isn't one of the lane's clips is plain text; unknown clips show the clips variable.
    if (clips && !clip) continue;
    return { ...word, word: text, lane, entry, clips, clip };
  }
  return null;
}

/**
 * The lane name at `pos` as a lane card target (#219, spec §10): only when its clips can be listed.
 * Otherwise the lane name keeps its definition card (§8).
 */
export function laneAt(state: EditorState, pos: number, side: -1 | 0 | 1 = 0): Step | null {
  for (const s of side === 0 ? ([1, -1] as const) : [side]) {
    const key = laneNameAt(state, pos, s);
    if (!key) continue;
    const lane = state.sliceDoc(key.from, key.to);
    const entry = laneEntry(state, lane);
    const clips = entry && laneClips(state, entry);
    if (!entry || !clips) continue;
    return { from: key.from, to: key.to, word: lane, lane, entry, clips, clip: null, onLane: true };
  }
  return null;
}

// ── Names a definition uses (#213, spec §9) ───────────────────────────────────────────────────────

/** Nodes whose whole text is "the definition" for a card. */
const STATEMENTS = new Set([
  'VariableDeclaration',
  'FunctionDeclaration',
  'Property',
  'ArrowFunction',
  'FunctionExpression',
]);

/** The statement a card shows for `target`: its declaration, function or object entry. */
export function statementAt(state: EditorState, target: Range): SyntaxNode | null {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(target.from, 1);
  while (node && !STATEMENTS.has(node.name)) node = node.parent;
  return node;
}

/**
 * The file-defined names `target`'s statement uses, in order of first use, each once: what a clip's
 * "instruments" are. Its own names, parameters and locals, Strudel names and properties are left out.
 */
export function referencedDefinitions(
  state: EditorState,
  target: Range,
): { name: string; target: Range }[] {
  const statement = statementAt(state, target);
  if (!statement) return [];
  const seen = new Set<number>();
  const out: { name: string; target: Range }[] = [];
  syntaxTree(state).iterate({
    from: statement.from,
    to: statement.to,
    enter: (ref) => {
      if (ref.name !== 'VariableName' || ref.from < statement.from || ref.to > statement.to) return;
      const def = variableAt(state, ref.from, 1)?.def;
      if (!def || (def.from >= statement.from && def.to <= statement.to) || seen.has(def.from))
        return;
      seen.add(def.from);
      out.push({ name: def.name, target: { from: def.from, to: def.to } });
    },
  });
  return out;
}

/** The navigable symbol at `pos`: a playlist lane name, a step letter, or a variable the file defines. */
export function symbolAt(state: EditorState, pos: number, side: -1 | 0 | 1 = 0): Symbol | null {
  for (const s of side === 0 ? ([1, -1] as const) : [side]) {
    const lane = laneNameAt(state, pos, s);
    if (lane) {
      const entry = laneEntry(state, state.sliceDoc(lane.from, lane.to));
      if (entry)
        return { from: lane.from, to: lane.to, target: laneTarget(state, entry), kind: 'lane' };
    }
    const step = stepAt(state, pos, s);
    if (step)
      return {
        from: step.from,
        to: step.to,
        target: step.clip?.target ?? laneTarget(state, step.entry),
        kind: 'step',
      };
    const variable = variableAt(state, pos, s);
    if (variable)
      return {
        from: variable.from,
        to: variable.to,
        target: { from: variable.def.from, to: variable.def.to },
        kind: 'variable',
      };
  }
  return null;
}
