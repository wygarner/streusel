import { syntaxTree } from '@codemirror/language';
import type { EditorState, Extension } from '@codemirror/state';
import { EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import { highlightTree } from '@lezer/highlight';
import { streuselHighlightStyle } from './highlight-style';

/**
 * The pinned definition line (#197): while the top of the view is inside a multi-line top-level
 * statement, that statement's first line is shown over the top of the editor. Display only: it never
 * changes the document, selection or history, and it is hidden from screen readers.
 */

/** The outermost statement covering `pos` if it spans several lines, else null. Comments don't count. */
export function stickyStatementAt(
  state: EditorState,
  pos: number,
): { from: number; line: number } | null {
  const top = syntaxTree(state).topNode;
  for (let node = top.firstChild; node; node = node.nextSibling) {
    if (node.from > pos) break;
    if (node.to <= pos || /Comment$/.test(node.name)) continue;
    const first = state.doc.lineAt(node.from);
    if (state.doc.lineAt(node.to).number === first.number) return null;
    return { from: node.from, line: first.number };
  }
  return null;
}

/** The first line of the statement to pin, given the doc position at the top of the visible area. */
export function pinnedLine(
  state: EditorState,
  topPos: number,
): { from: number; line: number } | null {
  const statement = stickyStatementAt(state, topPos);
  if (!statement) return null;
  // Its real first line is (at least partly) visible: nothing to pin.
  return state.doc.lineAt(topPos).number > statement.line ? statement : null;
}

/** The text of `line`, as spans in the editor's syntax colours. */
function renderLine(state: EditorState, from: number, into: HTMLElement) {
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

class StickyDefinition {
  dom: HTMLElement;
  gutter: HTMLElement;
  code: HTMLElement;
  shown: { from: number; line: number } | null = null;
  onScroll = () => this.schedule();

  constructor(private view: EditorView) {
    this.dom = document.createElement('div');
    this.dom.className = 'cm-stickyDefinition';
    this.dom.setAttribute('aria-hidden', 'true');
    this.dom.hidden = true;
    this.gutter = this.dom.appendChild(document.createElement('span'));
    this.gutter.className = 'cm-stickyDefinition-gutter';
    this.code = this.dom.appendChild(document.createElement('span'));
    this.code.className = 'cm-stickyDefinition-code';
    // mousedown, not click: prevents focus and selection changes in the editor.
    this.dom.addEventListener('mousedown', (e) => {
      e.preventDefault();
      if (this.shown)
        view.dispatch({ effects: EditorView.scrollIntoView(this.shown.from, { y: 'start' }) });
    });
    view.dom.appendChild(this.dom);
    view.scrollDOM.addEventListener('scroll', this.onScroll, { passive: true });
    this.schedule();
  }

  update(u: ViewUpdate) {
    if (u.docChanged || u.viewportChanged || u.geometryChanged) {
      if (u.docChanged) this.shown = null;
      this.schedule();
    }
  }

  schedule() {
    this.view.requestMeasure({
      key: this,
      read: (view) => {
        const scroller = view.scrollDOM.getBoundingClientRect();
        const editor = view.dom.getBoundingClientRect();
        const gutters = view.dom.querySelector<HTMLElement>('.cm-gutters');
        const block = view.lineBlockAtHeight(scroller.top - view.documentTop);
        return {
          pin: view.scrollDOM.scrollTop > 0 ? pinnedLine(view.state, block.from) : null,
          top: scroller.top - editor.top,
          gutter: gutters?.offsetWidth ?? 0,
          content: view.contentDOM.getBoundingClientRect().left - editor.left,
        };
      },
      write: ({ pin, top, gutter, content }) => {
        if (!pin) {
          this.dom.hidden = true;
          this.shown = null;
          return;
        }
        this.dom.hidden = false;
        this.dom.style.top = `${top}px`;
        this.gutter.style.width = `${gutter}px`;
        this.code.style.marginLeft = `${Math.max(0, content - gutter)}px`;
        if (this.shown?.from !== pin.from || this.shown.line !== pin.line) {
          this.gutter.textContent = String(pin.line);
          renderLine(this.view.state, pin.from, this.code);
        }
        this.shown = pin;
      },
    });
  }

  destroy() {
    this.view.scrollDOM.removeEventListener('scroll', this.onScroll);
    this.dom.remove();
  }
}

export function stickyDefinition(): Extension {
  return [
    ViewPlugin.fromClass(StickyDefinition),
    EditorView.theme({
      '.cm-stickyDefinition': {
        position: 'absolute',
        left: '0',
        right: '0',
        zIndex: '5',
        display: 'flex',
        whiteSpace: 'pre',
        overflow: 'hidden',
        cursor: 'pointer',
        userSelect: 'none',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        lineHeight: '1.4',
        backgroundColor: 'color-mix(in srgb, var(--foreground) 4%, var(--card))',
        borderBottom: '1px solid var(--border)',
      },
      // Leaves room for the minimap, when there is one.
      '&.cm-hasMinimap .cm-stickyDefinition': { right: '88px' },
      '.cm-stickyDefinition[hidden]': { display: 'none' },
      '.cm-stickyDefinition-gutter': {
        flex: 'none',
        boxSizing: 'border-box',
        padding: '0 3px 0 5px',
        textAlign: 'right',
        color: 'var(--muted-foreground)',
        backgroundColor: 'color-mix(in srgb, var(--foreground) 4%, var(--muted))',
      },
      '.cm-stickyDefinition-code': {
        flex: '1 1 auto',
        minWidth: '0',
        paddingLeft: '6px',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      },
    }),
  ];
}
