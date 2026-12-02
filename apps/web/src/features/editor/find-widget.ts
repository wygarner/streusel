import {
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  openSearchPanel,
  replaceAll,
  replaceNext,
  search,
  setSearchQuery,
  type SearchQuery,
} from '@codemirror/search';
import { EditorSelection, StateEffect, type EditorState, type Extension } from '@codemirror/state';
import {
  EditorView,
  keymap,
  runScopeHandlers,
  type Command,
  type Panel,
  type ViewUpdate,
} from '@codemirror/view';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { FindWidget, type MatchCount } from './FindWidget';

/** Counting stops here so a huge document or a match-everything regex stays cheap. */
export const MATCH_COUNT_LIMIT = 1000;

/** How many matches `query` has, and which one the main selection is on (#187, task brief E4). */
export function countMatches(
  state: EditorState,
  query: SearchQuery,
  limit = MATCH_COUNT_LIMIT,
): MatchCount | null {
  if (!query.valid) return null;
  const { from, to } = state.selection.main;
  const cursor = query.getCursor(state);
  let total = 0;
  let current: number | null = null;
  for (let r = cursor.next(); !r.done; r = cursor.next()) {
    total++;
    if (r.value.from === from && r.value.to === to) current = total;
    if (total === limit) return { total, current, capped: !cursor.next().done };
  }
  return { total, current, capped: false };
}

/** Asks an open widget to show its replace row and focus it. */
const expandReplace = StateEffect.define<null>();

/** Mod-Alt-F: open find with the replace row showing (task brief E8). */
const openReplace: Command = (view) => {
  openSearchPanel(view);
  view.dispatch({ effects: expandReplace.of(null) });
  return true;
};

const mod =
  typeof navigator !== 'undefined' && /Mac|iP(hone|ad)/.test(navigator.platform) ? 'Cmd' : 'Ctrl';

/** CodeMirror's search panel, rendered as the React find widget. */
class FindPanel implements Panel {
  readonly dom = document.createElement('div');
  readonly top = true;
  private readonly root: Root;
  private replaceRequest = 0;

  constructor(private readonly view: EditorView) {
    this.dom.className = 'cm-find-widget';
    this.root = createRoot(this.dom);
    // Synchronously, so the find field exists when CodeMirror focuses it right after this.
    flushSync(() => this.render());
  }

  mount() {
    const field = this.dom.querySelector<HTMLInputElement>('[main-field]');
    field?.focus();
    field?.select();
  }

  update(update: ViewUpdate) {
    let changed =
      update.docChanged ||
      update.selectionSet ||
      update.startState.readOnly !== update.state.readOnly;
    for (const tr of update.transactions) {
      for (const effect of tr.effects) {
        if (effect.is(setSearchQuery)) changed = true;
        if (effect.is(expandReplace)) {
          this.replaceRequest++;
          changed = true;
        }
      }
    }
    if (changed) this.render();
  }

  destroy() {
    // Deferred: the panel can be destroyed while React is rendering (a document reset).
    queueMicrotask(() => this.root.unmount());
  }

  /** A new search text selects the nearest match at or after the cursor, as VS Code does. */
  private setQuery(query: SearchQuery) {
    const { state } = this.view;
    const previous = getSearchQuery(state);
    if (query.eq(previous)) return;
    const effects: StateEffect<unknown>[] = [setSearchQuery.of(query)];
    let selection: EditorSelection | undefined;
    const searchChanged =
      query.search !== previous.search ||
      query.caseSensitive !== previous.caseSensitive ||
      query.regexp !== previous.regexp ||
      query.wholeWord !== previous.wholeWord;
    if (searchChanged && query.valid) {
      const start = state.selection.main.from;
      const after = query.getCursor(state, start).next();
      const match = after.done ? query.getCursor(state).next() : after;
      if (!match.done) {
        selection = EditorSelection.single(match.value.from, match.value.to);
        effects.push(EditorView.scrollIntoView(selection.main, { y: 'nearest' }));
      }
    }
    this.view.dispatch({ effects, selection, userEvent: 'select.search' });
  }

  private render() {
    const { view } = this;
    const query = getSearchQuery(view.state);
    this.root.render(
      createElement(FindWidget, {
        query,
        count: countMatches(view.state, query),
        readOnly: view.state.readOnly,
        replaceRequest: this.replaceRequest,
        mod,
        onQuery: (q) => this.setQuery(q),
        onNext: () => findNext(view),
        onPrevious: () => findPrevious(view),
        onReplace: () => replaceNext(view),
        onReplaceAll: () => replaceAll(view),
        onClose: () => closeSearchPanel(view),
        onScopeKey: (event) => runScopeHandlers(view, event, 'search-panel'),
      }),
    );
  }
}

const findTheme = EditorView.theme({
  // Float over the code at the top right instead of taking a row (task brief E2).
  '.cm-panels.cm-panels-top': {
    position: 'absolute',
    top: '6px',
    left: 'auto',
    right: '18px',
    maxWidth: 'calc(100% - 24px)',
    border: 'none',
    backgroundColor: 'transparent',
    zIndex: '400',
  },
  // Translucent, like the active line (#181), so selections underneath stay visible.
  '.cm-searchMatch': {
    backgroundColor: 'color-mix(in srgb, var(--primary) 22%, transparent)',
    outline: 'none',
    borderRadius: '2px',
  },
  '.cm-searchMatch.cm-searchMatch-selected': {
    backgroundColor: 'color-mix(in srgb, var(--primary) 45%, transparent)',
    outline: '1px solid var(--primary)',
  },
});

/** Find and replace laid out like VS Code's (#187), on CodeMirror's search engine and keymap. */
export function findWidget(): Extension {
  return [
    search({ top: true, createPanel: (view) => new FindPanel(view) }),
    keymap.of([
      { key: 'Mod-Alt-f', run: openReplace, scope: 'editor search-panel', preventDefault: true },
    ]),
    findTheme,
  ];
}
