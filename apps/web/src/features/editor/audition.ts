import { syntaxTree } from '@codemirror/language';
import { ChangeSet, type ChangeDesc, type ChangeSpec, type EditorState } from '@codemirror/state';
import { referencedDefinitions, statementAt, type Clip, type Range } from './lane-targets';

/**
 * The code that auditions one clip alone (#219, spec §10, task brief E8), built from the editor's text
 * and nothing else: the file's setup calls (tempo, sample loading), the clip's definition and every
 * definition it uses, in source order, each exactly as written, then a newline and the clip's name (or,
 * for a clip written inline, its value's text) as the expression to play. Nothing is evaluated here:
 * the code goes to the sandboxed player only when the user presses Play.
 *
 * `toDoc` maps positions in `code` back to the document, for sliders and highlights.
 */
export interface Audition {
  code: string;
  toDoc: ChangeDesc;
}

/** Top-level calls kept for every audition: they set the tempo or load or name sounds. */
export const SETUP_CALLS: ReadonlySet<string> = new Set([
  'setcpm',
  'setcps',
  'setCps',
  'samples',
  'soundAlias',
  'aliasBank',
  'loadCsound',
]);

type SyntaxNode = ReturnType<ReturnType<typeof syntaxTree>['resolveInner']>;

/** A top-level `setcpm(…)` / `await samples(…)` statement. */
function isSetup(state: EditorState, statement: SyntaxNode): boolean {
  if (statement.name !== 'ExpressionStatement') return false;
  let expr = statement.firstChild;
  if (expr?.name === 'AwaitExpression') expr = expr.lastChild;
  if (expr?.name !== 'CallExpression') return false;
  const callee = expr.firstChild;
  return callee?.name === 'VariableName' && SETUP_CALLS.has(state.sliceDoc(callee.from, callee.to));
}

/** The top-level statement holding `target`, or null when it isn't directly in the file's top level. */
function topLevel(state: EditorState, target: Range): SyntaxNode | null {
  const statement = statementAt(state, target);
  return statement && statement.parent?.name === 'Script' ? statement : null;
}

const usesThis = (statement: SyntaxNode) => {
  let found = false;
  statement.cursor().iterate((n) => {
    if (n.name === 'this') found = true;
    return !found;
  });
  return found;
};

/**
 * The audition for `clip`, or null when it can't be played alone: its definition, or one it uses,
 * isn't a top-level statement, or uses `this`.
 */
export function auditionCode(state: EditorState, clip: Clip): Audition | null {
  const keep = new Map<number, SyntaxNode>();
  // Where the walk starts: the clip's own statement, or (inline) the clips entry holding its value.
  const start = clip.name ? topLevel(state, clip.target) : statementAt(state, clip.target);
  if (!start) return null;
  if (clip.name) keep.set(start.from, start);
  const queue: Range[] = [{ from: clip.target.from, to: clip.target.to }];
  while (queue.length) {
    const target = queue.shift()!;
    for (const used of referencedDefinitions(state, target)) {
      const statement = topLevel(state, used.target);
      if (!statement) return null;
      if (keep.has(statement.from)) continue;
      keep.set(statement.from, statement);
      queue.push(used.target);
    }
  }
  for (const statement of keep.values()) if (usesThis(statement)) return null;
  for (let s = syntaxTree(state).topNode.firstChild; s; s = s.nextSibling)
    if (isSetup(state, s)) keep.set(s.from, s);

  const kept = [...keep.values()].sort((a, b) => a.from - b.from);
  const length = state.doc.length;
  const tail = `\n${clip.name ?? state.sliceDoc(clip.value.from, clip.value.to)}`;
  const specs: ChangeSpec[] = [];
  let pos = 0;
  for (const [i, statement] of kept.entries()) {
    // Between two kept statements, keep one line break of the file's own, so they stay apart.
    const newline = i > 0 ? state.sliceDoc(pos, statement.from).indexOf('\n') : -1;
    if (newline >= 0) {
      if (newline > 0) specs.push({ from: pos, to: pos + newline });
      if (pos + newline + 1 < statement.from)
        specs.push({ from: pos + newline + 1, to: statement.from });
    } else if (pos < statement.from) specs.push({ from: pos, to: statement.from });
    pos = statement.to;
  }
  if (pos < length) specs.push({ from: pos, to: length });
  specs.push({ from: length, insert: tail });
  const changes = ChangeSet.of(specs, length);
  return { code: changes.apply(state.doc).toString(), toDoc: changes.invert(state.doc).desc };
}
