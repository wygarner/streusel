import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';

type Tree = ReturnType<typeof syntaxTree>;
type SyntaxNode = ReturnType<Tree['resolveInner']>;

/**
 * JavaScript scopes from the Lezer syntax tree (#206): which definition a name refers to, its other
 * occurrences, and the file's top-level definitions. Reads the tree only; nothing is evaluated.
 */

export interface Definition {
  name: string;
  /** The defining name's range. */
  from: number;
  to: number;
}

const FUNCTIONS = new Set(['ArrowFunction', 'FunctionDeclaration', 'FunctionExpression']);
const BLOCKS = new Set(['Block', 'ForStatement']);
const isScope = (n: SyntaxNode) =>
  n.name === 'Script' || FUNCTIONS.has(n.name) || BLOCKS.has(n.name);

/** The scope a `VariableDefinition` belongs to, or null if it isn't one we track. */
function scopeOf(def: SyntaxNode): SyntaxNode | null {
  const parent = def.parent;
  if (!parent) return null;
  // A parameter belongs to its function.
  if (parent.name === 'ParamList') return parent.parent;
  // A declared function's (or class's) name belongs to the scope around the declaration.
  const start: SyntaxNode | null =
    parent.name === 'FunctionDeclaration' || parent.name === 'ClassDeclaration'
      ? parent.parent
      : parent;
  // `var` is function-scoped; `let`, `const` and the rest are block-scoped.
  const declaration = def.parent?.name === 'VariableDeclaration' ? def.parent : null;
  const isVar = declaration?.firstChild?.name === 'var';
  for (let n = start; n; n = n.parent) {
    if (isVar ? n.name === 'Script' || FUNCTIONS.has(n.name) : isScope(n)) return n;
  }
  return null;
}

interface Index {
  /** Definitions by scope node start/end key, then name. */
  scopes: Map<string, Map<string, Definition>>;
  /** Every name node (definitions and references), for occurrences. */
  names: { from: number; to: number; name: string; def: boolean }[];
}

const key = (n: SyntaxNode) => `${n.name}:${n.from}:${n.to}`;
const cache = new WeakMap<Tree, Index>();

function index(state: EditorState): Index {
  const tree = syntaxTree(state);
  const hit = cache.get(tree);
  if (hit) return hit;
  const result: Index = { scopes: new Map(), names: [] };
  tree.iterate({
    enter: (ref) => {
      if (ref.name !== 'VariableDefinition' && ref.name !== 'VariableName') return;
      const name = state.sliceDoc(ref.from, ref.to);
      const def = ref.name === 'VariableDefinition';
      result.names.push({ from: ref.from, to: ref.to, name, def });
      if (!def) return;
      const scope = scopeOf(ref.node);
      if (!scope) return;
      const k = key(scope);
      const defs = result.scopes.get(k) ?? new Map<string, Definition>();
      // The first definition of a name in a scope wins (a later redeclaration is an error anyway).
      if (!defs.has(name)) defs.set(name, { name, from: ref.from, to: ref.to });
      result.scopes.set(k, defs);
    },
  });
  cache.set(tree, result);
  return result;
}

function nameNodeAt(state: EditorState, pos: number, side: -1 | 1): SyntaxNode | null {
  const node = syntaxTree(state).resolveInner(pos, side);
  return node.name === 'VariableName' || node.name === 'VariableDefinition' ? node : null;
}

/** The definition a name node refers to, walking up through its scopes. */
function resolveNode(state: EditorState, node: SyntaxNode): Definition | null {
  const { scopes } = index(state);
  const name = state.sliceDoc(node.from, node.to);
  if (node.name === 'VariableDefinition') {
    const scope = scopeOf(node);
    return scope ? (scopes.get(key(scope))?.get(name) ?? null) : null;
  }
  for (let n: SyntaxNode | null = node.parent; n; n = n.parent) {
    if (!isScope(n)) continue;
    const def = scopes.get(key(n))?.get(name);
    if (def) return def;
  }
  return null;
}

/** The variable at `pos` (a definition or a reference that resolves) and its definition. */
export function variableAt(
  state: EditorState,
  pos: number,
  side: -1 | 0 | 1 = 0,
): { from: number; to: number; def: Definition } | null {
  for (const s of side === 0 ? ([1, -1] as const) : [side]) {
    const node = nameNodeAt(state, pos, s);
    if (!node) continue;
    const def = resolveNode(state, node);
    if (def) return { from: node.from, to: node.to, def };
  }
  return null;
}

/** Every definition and reference that resolves to `def`, in document order. */
export function occurrences(state: EditorState, def: Definition): { from: number; to: number }[] {
  const tree = syntaxTree(state);
  return index(state)
    .names.filter((n) => n.name === def.name)
    .filter((n) => {
      const node = tree.resolveInner(n.from, 1);
      const resolved = node.from === n.from ? resolveNode(state, node) : null;
      return resolved?.from === def.from;
    })
    .map(({ from, to }) => ({ from, to }));
}

/** Definitions made directly at the top level: `const`/`let`/`var` names (also destructured) and functions. */
export function topLevelDefinitions(state: EditorState): (Definition & { line: number })[] {
  const defs = index(state).scopes.get(key(syntaxTree(state).topNode));
  if (!defs) return [];
  return [...defs.values()]
    .sort((a, b) => a.from - b.from)
    .map((d) => ({ ...d, line: state.doc.lineAt(d.from).number }));
}
