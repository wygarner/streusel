import { javascript } from '@codemirror/lang-javascript';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it } from 'vitest';
import { findMarkHeadings, markHeadings } from './mark-headings';

const state = (doc: string) => {
  const s = EditorState.create({ doc, extensions: javascript() });
  ensureSyntaxTree(s, s.doc.length, 5000);
  // The state keeps the tree it was created with: an empty transaction picks up the full parse.
  return s.update({}).state;
};
const names = (doc: string) => findMarkHeadings(state(doc)).map((h) => h.name);

describe('findMarkHeadings', () => {
  it('finds whole-line // MARK: comments, with their line and name', () => {
    const doc = ['// MARK: CLIPS', 'const a = 1', '  //MARK:   Playlist page  ', 'x()'].join('\n');
    expect(findMarkHeadings(state(doc))).toEqual([
      { line: 1, from: 0, name: 'CLIPS' },
      { line: 3, from: 27, name: 'Playlist page' },
    ]);
  });

  it('ignores lines that are not headings', () => {
    expect(
      names(
        [
          '// MARK:',
          '// MARK:   ',
          '// MARK no colon',
          '// mark: lower case',
          '/* MARK: block */',
          '/*',
          '// MARK: inside a block comment',
          '*/',
          'const s = "// MARK: in a string"',
          'const t = `',
          '// MARK: in a template',
          '`',
          'x() // MARK: trailing',
        ].join('\n'),
      ),
    ).toEqual([]);
  });

  it('cuts names to 24 characters', () => {
    expect(names('// MARK: ' + 'A'.repeat(40))).toEqual(['A'.repeat(24)]);
  });
});

describe('markHeadings', () => {
  let view: EditorView | null = null;
  afterEach(() => view?.destroy());

  it('styles heading lines and drops the styling once a line stops matching', () => {
    view = new EditorView({
      parent: document.body,
      state: EditorState.create({
        doc: '// MARK: LANES\nconst a = 1',
        extensions: [javascript(), markHeadings()],
      }),
    });
    const styled = () => view!.contentDOM.querySelectorAll('.cm-markHeading').length;
    expect(styled()).toBe(1);
    // Delete the colon.
    view.dispatch({ changes: { from: 7, to: 8 } });
    expect(view.state.doc.line(1).text).toBe('// MARK LANES');
    expect(styled()).toBe(0);
  });
});
