import { syntaxTree } from '@codemirror/language';
import {
  StateField,
  type EditorState,
  type Extension,
  type Range,
  type TransactionSpec,
} from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { CLIP_TYPES_TEXT, isClipLetter } from './clip-types';
import { occurrences, variableAt } from './code-scopes';
import { laneEntry } from './lane-targets';
import { lanesTable } from './playlist-section';

/**
 * The standard clip form (2026-12-04, operator): each lanes-table entry spells its clips out inline,
 * `clips: { x: base, v: variation }`, with the standard letters. The editor flags entries that don't:
 *
 * - `clips: keysHighClips` is underlined, with an Inline button that moves the object into the entry
 *   (and removes `const keysHighClips = …` when nothing else uses it), as one undo step;
 * - a clip key that isn't a standard letter is underlined, with the standard letters as its title.
 *
 * Reads the syntax tree only; nothing is evaluated. Tracks that don't follow it still play.
 */

export const INLINE_EVENT = 'input.inlineClips';

interface ClipsVariable {
  lane: string;
  /** The `keysHighClips` in the entry. */
  use: { from: number; to: number };
  /** The object it is defined as, and the whole declaration. */
  object: { from: number; to: number };
  decl: { from: number; to: number };
  /** Nothing else uses the variable: the declaration can go. */
  only: boolean;
}

type Node = ReturnType<ReturnType<typeof syntaxTree>['resolveInner']>;

function clipsVariable(state: EditorState, lane: string, clips: Node): ClipsVariable | null {
  if (clips.name !== 'VariableName') return null;
  const found = variableAt(state, clips.from, 1);
  if (!found) return null;
  const node = syntaxTree(state).resolveInner(found.def.from, 1);
  const decl = node.parent;
  let init = node.nextSibling;
  while (init && (init.name === 'Equals' || init.name === 'TypeAnnotation'))
    init = init.nextSibling;
  if (decl?.name !== 'VariableDeclaration' || init?.name !== 'ObjectExpression') return null;
  return {
    lane,
    use: { from: clips.from, to: clips.to },
    object: { from: init.from, to: init.to },
    decl: { from: decl.from, to: decl.to },
    only: occurrences(state, found.def).length <= 2,
  };
}

/** Every entry that isn't in the standard form, and every non-standard clip key. */
export function laneProblems(state: EditorState) {
  const table = lanesTable(state);
  const variables: (ClipsVariable | { lane: string; use: { from: number; to: number } })[] = [];
  const keys: { from: number; to: number; key: string }[] = [];
  if (!table) return { variables, keys };
  for (const e of table.entries) {
    const entry = laneEntry(state, e.name);
    if (!entry) continue;
    const { clips } = entry;
    if (clips.name === 'ObjectExpression') {
      for (let p = clips.firstChild; p; p = p.nextSibling) {
        if (p.name !== 'Property') continue;
        const k = p.firstChild;
        if (!k) continue;
        const text =
          k.name === 'String' ? state.sliceDoc(k.from + 1, k.to - 1) : state.sliceDoc(k.from, k.to);
        if (!isClipLetter(text)) keys.push({ from: k.from, to: k.to, key: text });
      }
    } else {
      variables.push(
        clipsVariable(state, e.name, clips) ?? {
          lane: e.name,
          use: { from: clips.from, to: clips.to },
        },
      );
    }
  }
  return { variables, keys };
}

/** Moves a clips variable's object into the lanes entry: one undo step. */
export function inlineClips(state: EditorState, v: ClipsVariable): TransactionSpec {
  const changes = [
    { from: v.use.from, to: v.use.to, insert: state.sliceDoc(v.object.from, v.object.to) },
  ];
  if (v.only) {
    // The declaration's whole line(s), when nothing else is on them.
    const first = state.doc.lineAt(v.decl.from);
    const last = state.doc.lineAt(v.decl.to);
    const alone =
      state.sliceDoc(first.from, v.decl.from).trim() === '' &&
      state.sliceDoc(v.decl.to, last.to).trim() === '';
    const from = alone ? first.from : v.decl.from;
    const to = alone ? Math.min(state.doc.length, last.to + 1) : v.decl.to;
    changes.push({ from, to, insert: '' });
  }
  return { changes, userEvent: INLINE_EVENT, scrollIntoView: false };
}

class InlineButton extends WidgetType {
  constructor(readonly v: ClipsVariable) {
    super();
  }
  eq(other: InlineButton) {
    return (
      other.v.lane === this.v.lane &&
      other.v.use.from === this.v.use.from &&
      other.v.object.from === this.v.object.from &&
      other.v.object.to === this.v.object.to &&
      other.v.only === this.v.only
    );
  }
  toDOM(view: EditorView) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cm-laneInline';
    // The label is drawn by CSS, so the line's text has no extra characters.
    b.setAttribute('aria-label', `Write ${this.v.lane}'s clips inline`);
    b.title = 'Write the clips in the lane: clips: { x: …, v: … }';
    const run = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      const current = laneProblems(view.state).variables.find(
        (x): x is ClipsVariable => x.lane === this.v.lane && 'object' in x,
      );
      if (current && !view.state.readOnly) view.dispatch(inlineClips(view.state, current));
    };
    b.addEventListener('mousedown', (e) => {
      if (e.button === 0) run(e);
    });
    b.addEventListener('click', (e) => {
      if (e.detail === 0) run(e);
    });
    return b;
  }
  ignoreEvent() {
    return true;
  }
}

const variableMark = Decoration.mark({
  class: 'cm-laneNonStandard',
  attributes: { title: 'Write the clips in the lane: clips: { x: …, v: … }' },
});
const keyMark = Decoration.mark({
  class: 'cm-laneNonStandard',
  attributes: { title: `Not a standard clip letter. Use ${CLIP_TYPES_TEXT}.` },
});

function decorations(state: EditorState): DecorationSet {
  const { variables, keys } = laneProblems(state);
  const out: Range<Decoration>[] = [];
  for (const v of variables) {
    out.push(variableMark.range(v.use.from, v.use.to));
    if ('object' in v)
      out.push(Decoration.widget({ widget: new InlineButton(v), side: 1 }).range(v.use.to));
  }
  for (const k of keys) out.push(keyMark.range(k.from, k.to));
  return Decoration.set(out, true);
}

const field = StateField.define<DecorationSet>({
  create: decorations,
  update: (value, tr) => (tr.docChanged ? decorations(tr.state) : value),
  provide: (f) => EditorView.decorations.from(f),
});

export function laneStandard(): Extension {
  return [
    field,
    EditorView.theme({
      '.cm-laneNonStandard': {
        textDecoration: 'underline wavy var(--playlist-warning)',
        textUnderlineOffset: '3px',
      },
      '.cm-laneInline': {
        marginLeft: '4px',
        padding: '0 4px',
        border: '1px solid var(--border)',
        borderRadius: '4px',
        backgroundColor: 'var(--card)',
        color: 'var(--foreground)',
        font: 'inherit',
        fontSize: '11px',
        lineHeight: '1.4',
        cursor: 'pointer',
      },
      '.cm-laneInline::before': { content: '"Inline"' },
      '.cm-laneInline:hover': { backgroundColor: 'var(--muted)' },
      '.cm-laneInline:focus-visible': { outline: '2px solid var(--ring)' },
    }),
  ];
}
