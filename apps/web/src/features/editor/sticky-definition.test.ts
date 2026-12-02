import { javascript } from '@codemirror/lang-javascript';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it } from 'vitest';
import { pinnedLine, stickyDefinition, stickyStatementAt } from './sticky-definition';

const DOC = [
  'setcpm(120/4)', // 1
  '', // 2
  'const bassClips = {', // 3
  '  i: bassLine.early(3),', // 4
  '  x: stack(', // 5
  '    a,', // 6
  '  ),', // 7
  '}', // 8
  '// a comment', // 9
  'const one = 1', // 10
].join('\n');

const state = () => {
  const s = EditorState.create({ doc: DOC, extensions: javascript() });
  ensureSyntaxTree(s, s.doc.length, 5000);
  // The state keeps the tree it was created with: an empty transaction picks up the full parse.
  return s.update({}).state;
};
/** A position inside `line`, never past its end. */
const at = (s: EditorState, line: number) => {
  const l = s.doc.line(line);
  return l.from + Math.min(2, Math.max(0, l.length - 1));
};

describe('stickyStatementAt', () => {
  it('returns the outermost multi-line statement, also from deep inside a nested block', () => {
    const s = state();
    for (const line of [3, 4, 6, 8])
      expect(stickyStatementAt(s, at(s, line))).toEqual({ from: s.doc.line(3).from, line: 3 });
  });

  it('is null between statements, on comments and for single-line statements', () => {
    const s = state();
    expect(stickyStatementAt(s, s.doc.line(2).from)).toBeNull();
    expect(stickyStatementAt(s, at(s, 9))).toBeNull();
    expect(stickyStatementAt(s, at(s, 1))).toBeNull();
    expect(stickyStatementAt(s, at(s, 10))).toBeNull();
  });
});

describe('pinnedLine', () => {
  it('pins only once the statement’s first line has scrolled above the top', () => {
    const s = state();
    expect(pinnedLine(s, at(s, 3))).toBeNull();
    expect(pinnedLine(s, at(s, 6))).toEqual({ from: s.doc.line(3).from, line: 3 });
  });
});

describe('stickyDefinition', () => {
  let view: EditorView | null = null;
  afterEach(() => view?.destroy());

  it('adds a hidden, aria-hidden overlay that never changes the document', () => {
    view = new EditorView({
      parent: document.body,
      state: EditorState.create({ doc: DOC, extensions: [javascript(), stickyDefinition()] }),
    });
    const overlay = view.dom.querySelector<HTMLElement>('.cm-stickyDefinition');
    expect(overlay).not.toBeNull();
    expect(overlay!.getAttribute('aria-hidden')).toBe('true');
    expect(overlay!.hidden).toBe(true);
    overlay!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(view.state.doc.toString()).toBe(DOC);
    view.destroy();
    expect(document.querySelector('.cm-stickyDefinition')).toBeNull();
    view = null;
  });
});
