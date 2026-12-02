import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import { highlightTree } from '@lezer/highlight';
import { streuselHighlightStyle } from './highlight-style';

/**
 * Renders one document line as text spans in the editor's syntax colours, for overlays outside
 * CodeMirror's rendered viewport (the pinned line, #197; definition cards, #206). Text only.
 */
export function renderHighlightedLine(state: EditorState, from: number, into: HTMLElement) {
  const line = state.doc.lineAt(from);
  into.textContent = '';
  let at = line.from;
  const text = (to: number, cls = '') => {
    if (to <= at) return;
    const span = document.createElement('span');
    if (cls) span.className = cls;
    span.textContent = state.sliceDoc(at, to);
    into.append(span);
    at = to;
  };
  highlightTree(
    syntaxTree(state),
    streuselHighlightStyle,
    (start, end, cls) => {
      text(Math.max(start, line.from));
      text(Math.min(end, line.to), cls);
    },
    line.from,
    line.to,
  );
  text(line.to);
}
