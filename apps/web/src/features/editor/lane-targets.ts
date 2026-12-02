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
 */

type SyntaxNode = ReturnType<ReturnType<typeof syntaxTree>['resolveInner']>;

export interface Range {
  from: number;
  to: number;
}

export interface Symbol extends Range {
  /** Where going to the definition lands (the defining name, or a lanes-table key). */
  target: Range;
}

const STRINGS = new Set(['String', 'TemplateString']);

const children = (node: SyntaxNode, name: string) => {
  const out: SyntaxNode[] = [];
  for (let c = node.firstChild; c; c = c.nextSibling) if (c.name === name) out.push(c);
  return out;
};
/** A `Property`'s key and value nodes. */
const keyOf = (prop: SyntaxNode) => prop.getChild('PropertyDefinition');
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

/** The lanes-table entry for `name`: its key and its `clips` value. */
function laneEntry(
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
function laneTarget(state: EditorState, entry: { key: SyntaxNode; clips: SyntaxNode }): Range {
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

/** The navigable symbol at `pos`: a playlist lane name, or a variable the file defines. */
export function symbolAt(state: EditorState, pos: number, side: -1 | 0 | 1 = 0): Symbol | null {
  for (const s of side === 0 ? ([1, -1] as const) : [side]) {
    const lane = laneNameAt(state, pos, s);
    if (lane) {
      const entry = laneEntry(state, state.sliceDoc(lane.from, lane.to));
      if (entry) return { from: lane.from, to: lane.to, target: laneTarget(state, entry) };
    }
    const variable = variableAt(state, pos, s);
    if (variable)
      return {
        from: variable.from,
        to: variable.to,
        target: { from: variable.def.from, to: variable.def.to },
      };
  }
  return null;
}
