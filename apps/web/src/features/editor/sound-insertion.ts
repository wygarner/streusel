import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';

type SyntaxNode = ReturnType<ReturnType<typeof syntaxTree>['resolveInner']>;

export interface SoundToInsert {
  name: string;
  /** Present for a drum-machine bank: its drum names. */
  drums?: readonly string[];
}

export interface Insertion {
  from: number;
  to: number;
  insert: string;
  /** Where the cursor goes afterwards. */
  cursor: number;
}

const STRING_NODES = new Set(['String', 'TemplateString']);

/** The string literal the position is inside (between its quotes), if any. */
function enclosingString(state: EditorState, pos: number): SyntaxNode | null {
  const tree = ensureSyntaxTree(state, state.doc.length, 50) ?? syntaxTree(state);
  for (let n: SyntaxNode | null = tree.resolveInner(pos, -1); n; n = n.parent) {
    if (STRING_NODES.has(n.name) && pos > n.from && pos < n.to) return n;
  }
  return null;
}

/** The call a string is an argument of: `s("bd sd")` for the string in it. */
function enclosingCall(node: SyntaxNode): SyntaxNode | null {
  const args = node.parent;
  return args?.name === 'ArgList' && args.parent?.name === 'CallExpression' ? args.parent : null;
}

/**
 * How to insert a sound from Create's Sounds tab so the code stays valid (#46). A bare name is only
 * valid inside a pattern string; anywhere else it would be a JavaScript variable and the player would
 * fail with "<name> is not defined".
 *
 * - Inside a string (`s("bd |")`): the name, with a space where it would touch another token.
 * - Outside a string: `s("name")`.
 * - A bank: `.bank("Name")` chained onto the call whose string the cursor is in, or right after a
 *   `)`; anywhere else a short starter, `s("bd sd").bank("Name")`.
 */
export function soundInsertion(
  state: EditorState,
  from: number,
  to: number,
  sound: SoundToInsert,
): Insertion {
  const doc = state.doc.toString();
  const string = enclosingString(state, from);
  const at = (text: string, pos = from, end = to): Insertion => ({
    from: pos,
    to: end,
    insert: text,
    cursor: pos + text.length,
  });

  if (sound.drums) {
    const bank = `.bank(${JSON.stringify(sound.name)})`;
    const call = string && enclosingCall(string);
    if (call) return at(bank, call.to, call.to);
    if (!string && /\)\s*$/.test(doc.slice(0, from))) return at(bank);
    const drums = sound.drums.slice(0, 2).join(' ') || 'bd sd';
    return at(`s(${JSON.stringify(drums)})${bank}`);
  }

  if (!string) return at(`s(${JSON.stringify(sound.name)})`);
  const before = doc[from - 1] ?? '';
  const after = doc[to] ?? '';
  const spaceBefore = before !== '' && !/[\s"'`[<{(,]/.test(before) ? ' ' : '';
  const spaceAfter = after !== '' && !/[\s"'`\]>}),]/.test(after) ? ' ' : '';
  return at(`${spaceBefore}${sound.name}${spaceAfter}`);
}
