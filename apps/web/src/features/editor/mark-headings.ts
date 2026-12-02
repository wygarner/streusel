import { syntaxTree } from '@codemirror/language';
import { RangeSetBuilder, type EditorState, type Extension } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';

/**
 * `// MARK: <name>` section headings (#197). Found from the editor's text and syntax tree only; nothing
 * is evaluated. A heading is a whole-line `//` comment: not a block comment, not text in a string or
 * template, and not a comment after code on the same line.
 */
export interface MarkHeading {
  /** 1-based line number. */
  line: number;
  /** Start of the line. */
  from: number;
  /** The heading's name, trimmed and cut to {@link MARK_NAME_MAX} characters. */
  name: string;
}

export const MARK_NAME_MAX = 24;

const MARK = /^(\s*)\/\/\s*MARK:\s*(\S.*?)\s*$/;

export function findMarkHeadings(state: EditorState): MarkHeading[] {
  const tree = syntaxTree(state);
  const headings: MarkHeading[] = [];
  for (let n = 1; n <= state.doc.lines; n++) {
    const line = state.doc.line(n);
    if (!line.text.includes('MARK:')) continue;
    const match = MARK.exec(line.text);
    if (!match) continue;
    const [, indent = '', name = ''] = match;
    const at = line.from + indent.length;
    const node = tree.resolveInner(at, 1);
    if (node.name !== 'LineComment' || node.from !== at) continue;
    headings.push({ line: n, from: line.from, name: name.slice(0, MARK_NAME_MAX) });
  }
  return headings;
}

const headingLine = Decoration.line({ class: 'cm-markHeading' });

function decorate(state: EditorState): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  for (const h of findMarkHeadings(state)) builder.add(h.from, h.from, headingLine);
  return builder.finish();
}

/** Bold, heading-coloured `// MARK:` lines. Recomputed on every doc or syntax-tree change. */
export function markHeadings(): Extension {
  return [
    ViewPlugin.fromClass(
      class {
        decorations: DecorationSet;
        constructor(view: EditorView) {
          this.decorations = decorate(view.state);
        }
        update(u: ViewUpdate) {
          if (u.docChanged || syntaxTree(u.startState) !== syntaxTree(u.state))
            this.decorations = decorate(u.state);
        }
      },
      { decorations: (v) => v.decorations },
    ),
    EditorView.theme({
      // Scoped selector: outranks the highlighter's single-class comment colour on the inner spans.
      '.cm-markHeading, .cm-markHeading *': {
        color: 'var(--code-heading)',
        fontWeight: 'bold',
        fontStyle: 'normal',
      },
    }),
  ];
}
