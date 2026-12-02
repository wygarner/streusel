import { syntaxTree } from '@codemirror/language';
import type { EditorState, Extension } from '@codemirror/state';
import { EditorView, hoverTooltip } from '@codemirror/view';
import { jump } from './go-to-definition';
import { renderHighlightedLine } from './highlight-line';
import { HOVER_DOCS_DELAY_MS } from './hover-docs';
import { symbolAt, type Range, type Symbol } from './lane-targets';
import { isMac } from './platform';

/**
 * The VS Code-style definition card (#206, spec §6): resting on a variable or a playlist lane name
 * shows the statement it leads to, in the editor's colours. Plain DOM, text only.
 */

export const CARD_MAX_LINES = 8;

/** Nodes whose whole text is "the definition" for a card. */
const STATEMENTS = new Set([
  'VariableDeclaration',
  'FunctionDeclaration',
  'Property',
  'ArrowFunction',
  'FunctionExpression',
]);

/** The lines a card shows for `target`: from its statement's first line, at most 8. */
export function cardLines(state: EditorState, target: Range): { lines: number[]; more: boolean } {
  let node: ReturnType<ReturnType<typeof syntaxTree>['resolveInner']> | null = syntaxTree(
    state,
  ).resolveInner(target.from, 1);
  while (node && !STATEMENTS.has(node.name)) node = node.parent;
  const first = state.doc.lineAt(node ? node.from : target.from).number;
  const last = state.doc.lineAt(node ? node.to : target.to).number;
  const count = Math.min(CARD_MAX_LINES, last - first + 1);
  return {
    lines: Array.from({ length: count }, (_, i) => first + i),
    more: last - first + 1 > CARD_MAX_LINES,
  };
}

function cardDom(view: EditorView, sym: Symbol): HTMLElement {
  const { state } = view;
  const { target } = sym;
  const dom = document.createElement('div');
  dom.className = 'cm-definitionCard';
  dom.setAttribute('role', 'tooltip');
  dom.dataset.testid = 'definition-card';
  const { lines, more } = cardLines(state, target);
  const code = dom.appendChild(document.createElement('div'));
  code.className = 'cm-definitionCard-code';
  for (const n of lines) {
    const row = code.appendChild(document.createElement('div'));
    const no = row.appendChild(document.createElement('span'));
    no.className = 'cm-definitionCard-lineNo';
    no.textContent = String(n);
    const text = row.appendChild(document.createElement('span'));
    renderHighlightedLine(state, state.doc.line(n).from, text);
  }
  if (more) {
    const row = code.appendChild(document.createElement('div'));
    row.className = 'cm-definitionCard-more';
    row.textContent = '…';
  }
  const footer = dom.appendChild(document.createElement('div'));
  footer.className = 'cm-definitionCard-hint';
  // The pointer's way to the definition; Go Back returns to the hovered name.
  const button = footer.appendChild(document.createElement('button'));
  button.type = 'button';
  button.className = 'cm-definitionCard-go';
  button.textContent = 'Go to definition';
  // On mousedown: CodeMirror closes hover cards on mousedown, so a click would never arrive. The
  // click handler covers keyboard activation (Enter/Space) of a focused button.
  button.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    jump(view, target, sym.from);
  });
  button.addEventListener('click', () => jump(view, target, sym.from));
  const hint = footer.appendChild(document.createElement('span'));
  hint.textContent = `${isMac() ? '⌘' : 'Ctrl'}+click or F12`;
  return dom;
}

/** The pointer card. Lives in the hover-docs compartment, so the Hover docs toggle covers it. */
export function definitionCard(): Extension {
  return [
    hoverTooltip(
      (view, pos, side) => {
        const sym = symbolAt(view.state, pos, side);
        if (!sym) return null;
        return {
          pos: sym.from,
          end: sym.to,
          above: false,
          create: (v) => ({ dom: cardDom(v, sym) }),
        };
      },
      { hoverTime: HOVER_DOCS_DELAY_MS, hideOnChange: true },
    ),
    EditorView.theme({
      '.cm-tooltip.cm-tooltip-hover:has(.cm-definitionCard)': {
        border: '1px solid var(--border)',
        backgroundColor: 'var(--card)',
        borderRadius: '6px',
        boxShadow: '0 4px 16px rgb(0 0 0 / 0.25)',
      },
      '.cm-definitionCard': { maxWidth: '640px', fontSize: '12px' },
      '.cm-definitionCard-code': {
        padding: '6px 10px',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        whiteSpace: 'pre',
        overflow: 'hidden',
      },
      '.cm-definitionCard-code > div': { overflow: 'hidden', textOverflow: 'ellipsis' },
      '.cm-definitionCard-lineNo': {
        display: 'inline-block',
        minWidth: '3ch',
        marginRight: '10px',
        textAlign: 'right',
        color: 'var(--muted-foreground)',
      },
      '.cm-definitionCard-more': { color: 'var(--muted-foreground)' },
      '.cm-definitionCard-go': {
        padding: '2px 8px',
        borderRadius: '4px',
        border: '1px solid var(--border)',
        backgroundColor: 'var(--muted)',
        color: 'var(--foreground)',
        font: 'inherit',
        cursor: 'pointer',
      },
      '.cm-definitionCard-go:hover': { backgroundColor: 'var(--border)' },
      '.cm-definitionCard-go:focus-visible': { outline: '2px solid var(--ring)' },
      '.cm-definitionCard-hint': {
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
        padding: '4px 10px',
        borderTop: '1px solid var(--border)',
        color: 'var(--muted-foreground)',
        fontFamily: 'system-ui, sans-serif',
      },
    }),
  ];
}
