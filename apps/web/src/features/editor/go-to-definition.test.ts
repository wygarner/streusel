import { javascript } from '@codemirror/lang-javascript';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BACK_LIMIT,
  backStack,
  codeNavigation,
  goBack,
  goToDefinition,
  occurrenceField,
} from './go-to-definition';

const DOC = 'const kick = s("bd")\nconst x = 1\nconst f = x => x\nstack(kick, x, kick)';
let view: EditorView | null = null;
afterEach(() => {
  view?.destroy();
  view = null;
});

/** Every update that changed the document. Navigation must never add one. */
let edits = 0;

function open(doc = DOC) {
  edits = 0;
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc,
      extensions: [
        javascript(),
        codeNavigation(),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) edits++;
        }),
      ],
    }),
  });
  ensureSyntaxTree(view.state, view.state.doc.length, 5000);
  view.dispatch({}); // pick up the full parse
  return view;
}
const put = (v: EditorView, pos: number) => v.dispatch({ selection: EditorSelection.cursor(pos) });
const lastIndex = (v: EditorView, word: string) => v.state.doc.toString().lastIndexOf(word);

describe('goToDefinition and goBack', () => {
  it('selects the definition without changing the document, and goes back', () => {
    const v = open();
    const ref = lastIndex(v, 'kick') + 1;
    put(v, ref);
    expect(goToDefinition(v)).toBe(true);
    const sel = v.state.selection.main;
    expect(v.state.sliceDoc(sel.from, sel.to)).toBe('kick');
    expect(v.state.doc.lineAt(sel.from).number).toBe(1);
    expect(v.state.doc.toString()).toBe(DOC);
    expect(edits).toBe(0);
    expect(goBack(v)).toBe(true);
    expect(v.state.selection.main.head).toBe(ref);
    expect(goBack(v)).toBe(false);
  });

  it('does nothing away from a symbol', () => {
    const v = open();
    put(v, DOC.indexOf('"bd"') + 1);
    expect(goToDefinition(v)).toBe(false);
  });

  it('remembers at most 20 places', () => {
    const v = open();
    for (let i = 0; i < BACK_LIMIT + 5; i++) {
      put(v, lastIndex(v, 'kick') + 1);
      goToDefinition(v);
    }
    expect(backStack(v)).toHaveLength(BACK_LIMIT);
  });
});

describe('occurrences', () => {
  it('marks the variable under the cursor and its resolving references only', () => {
    const v = open();
    put(v, lastIndex(v, 'x') + 0); // the `x` in stack(…): top-level
    const marked: number[] = [];
    v.state.field(occurrenceField).between(0, v.state.doc.length, (from) => {
      marked.push(v.state.doc.lineAt(from).number);
    });
    expect(marked).toEqual([2, 4]);
    put(v, DOC.indexOf('"bd"') + 1);
    expect(v.state.field(occurrenceField).size).toBe(0);
  });
});
