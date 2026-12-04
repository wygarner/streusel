import { javascript } from '@codemirror/lang-javascript';
import { ensureSyntaxTree, foldable } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it } from 'vitest';
import { findMarkHeadings, markHeadings, markSectionFolding } from './mark-headings';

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

describe('markSectionFolding (MARK sections collapse)', () => {
  const folding = (doc: string) => {
    const s = EditorState.create({ doc, extensions: [javascript(), markSectionFolding()] });
    ensureSyntaxTree(s, s.doc.length, 5000);
    return s.update({}).state;
  };
  const foldAt = (s: EditorState, line: number) => {
    const l = s.doc.line(line);
    const range = foldable(s, l.from, l.to);
    return range && s.sliceDoc(range.from, range.to);
  };
  const doc = [
    '// MARK: CLIPS', //   1
    '// The channel rack', // 2
    'const kick = s("bd*4")', // 3
    '', //                    4
    'const hats = s("hh*8")', // 5
    '', //                    6
    '// ────────', //         7
    '// MARK: PLAYLIST', //   8
    'const playlist = { kick: "x x" }', // 9
    '', //                    10
    '// MARK: EMPTY', //      11
    '', //                    12
    '// MARK: ENGINE', //     13
    'stack(kick)', //         14
    '', //                    15
  ].join('\n');

  it('folds a section to its last code line, leaving the ruler above the next heading visible', () => {
    const s = folding(doc);
    expect(foldAt(s, 1)).toBe(
      '\n// The channel rack\nconst kick = s("bd*4")\n\nconst hats = s("hh*8")',
    );
    expect(foldAt(s, 8)).toBe('\nconst playlist = { kick: "x x" }');
  });

  it('folds the last section to the end of the file, and offers nothing for an empty section', () => {
    const s = folding(doc);
    expect(foldAt(s, 13)).toBe('\nstack(kick)');
    expect(foldAt(s, 11)).toBeNull();
  });

  it('adds no fold on other lines, and follows edits', () => {
    const s = folding(doc);
    expect(foldAt(s, 2)).toBeNull();
    const edited = s.update({
      changes: { from: s.doc.line(5).to, insert: '\nconst rim = s("rim")' },
    }).state;
    expect(foldAt(edited, 1)).toContain('const rim = s("rim")');
  });

  it('never folds a MARK inside a string', () => {
    const s = folding('const t = `\n// MARK: NOT\nx`\nfoo()');
    expect(foldAt(s, 2)).toBeNull();
  });
});
