import { SearchQuery, getSearchQuery, openSearchPanel, searchPanelOpen } from '@codemirror/search';
import { Compartment, EditorState } from '@codemirror/state';
import { basicSetup, EditorView } from 'codemirror';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef, useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { CodeEditor, type EditorHandle } from './CodeEditor';
import { countText } from './FindWidget';
import { countMatches, findWidget } from './find-widget';

const views: EditorView[] = [];
afterEach(() => {
  views.splice(0).forEach((v) => v.destroy());
  document.body.innerHTML = '';
});

function setup(doc: string, readOnly = false) {
  const parent = document.createElement('div');
  document.body.append(parent);
  const ro = new Compartment();
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [basicSetup, findWidget(), ro.of(EditorState.readOnly.of(readOnly))],
    }),
  });
  views.push(view);
  const user = userEvent.setup();
  const open = () => act(() => void openSearchPanel(view));
  const widget = () => screen.getByRole('search', { name: 'Find and replace' });
  const find = () => screen.getByRole('textbox', { name: 'Find' });
  const status = () => screen.getByRole('status').textContent;
  const sel = () =>
    view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to);
  const setReadOnly = (on: boolean) =>
    act(() => view.dispatch({ effects: ro.reconfigure(EditorState.readOnly.of(on)) }));
  return { view, user, open, widget, find, status, sel, setReadOnly };
}

describe('countMatches', () => {
  const state = (doc: string, from = 0, to = from) =>
    EditorState.create({ doc, selection: { anchor: from, head: to } });

  it('counts matches and finds the one under the selection', () => {
    expect(countMatches(state('a b a b a', 4, 5), new SearchQuery({ search: 'a' }))).toEqual({
      total: 3,
      current: 2,
      capped: false,
    });
    expect(countMatches(state('a b a', 1), new SearchQuery({ search: 'a' }))?.current).toBeNull();
  });

  it('stops at the limit and says there are more', () => {
    const doc = 'x'.repeat(12);
    expect(countMatches(state(doc), new SearchQuery({ search: 'x' }), 10)).toMatchObject({
      total: 10,
      capped: true,
    });
    expect(countMatches(state(doc), new SearchQuery({ search: 'x' }), 12)).toMatchObject({
      total: 12,
      capped: false,
    });
  });

  it('is null for an empty or invalid query', () => {
    expect(countMatches(state('a'), new SearchQuery({ search: '' }))).toBeNull();
    expect(countMatches(state('a'), new SearchQuery({ search: '(', regexp: true }))).toBeNull();
  });
});

describe('countText', () => {
  const q = new SearchQuery({ search: 'a' });
  it('formats like VS Code', () => {
    expect(countText(q, { total: 12, current: 3, capped: false })).toBe('3 of 12');
    expect(countText(q, { total: 12, current: null, capped: false })).toBe('? of 12');
    expect(countText(q, { total: 1000, current: 1, capped: true })).toBe('1 of 1000+');
    expect(countText(q, { total: 0, current: null, capped: false })).toBe('No results');
    expect(countText(new SearchQuery({ search: '' }), null)).toBe('');
  });
});

describe('find widget', () => {
  it('opens at the top over the code with the find field focused, not the stock panel', async () => {
    const { view, open, widget, find } = setup('foo bar foo');
    open();
    expect(view.dom.querySelector('.cm-panels-top')).toContainElement(widget());
    expect(view.dom.querySelector('.cm-search')).toBeNull();
    expect(find()).toHaveFocus();
  });

  it('opens with Mod-F, pre-filled from the selection', async () => {
    const { view, user, find } = setup('foo bar foo');
    act(() => view.dispatch({ selection: { anchor: 4, head: 7 } }));
    view.focus();
    await user.keyboard('{Control>}f{/Control}');
    expect(find()).toHaveValue('bar');
    expect(find()).toHaveFocus();
  });

  it('selects the nearest match while typing and counts matches', async () => {
    const { user, open, find, status, sel, view } = setup('foo bar foo baz');
    open();
    await user.type(find(), 'foo');
    expect(status()).toBe('1 of 2');
    expect(sel()).toBe('foo');
    await user.clear(find());
    await user.type(find(), 'nope');
    expect(status()).toBe('No results');
    await user.clear(find());
    expect(status()).toBe('');
    expect(getSearchQuery(view.state).search).toBe('');
  });

  it('moves between matches with Enter, Shift+Enter and the buttons, wrapping', async () => {
    const { user, open, find, status } = setup('a x a x a');
    open();
    await user.type(find(), 'a');
    expect(status()).toBe('1 of 3');
    await user.keyboard('{Enter}');
    expect(status()).toBe('2 of 3');
    await user.keyboard('{Enter}{Enter}');
    expect(status()).toBe('1 of 3');
    await user.keyboard('{Shift>}{Enter}{/Shift}');
    expect(status()).toBe('3 of 3');
    await user.click(screen.getByRole('button', { name: 'Next match' }));
    expect(status()).toBe('1 of 3');
    await user.click(screen.getByRole('button', { name: 'Previous match' }));
    expect(status()).toBe('3 of 3');
  });

  it('applies the option toggles and shows them pressed', async () => {
    const { user, open, find, status, view } = setup('Foo foo food');
    open();
    await user.type(find(), 'foo');
    expect(status()).toMatch(/of 3$/);
    const matchCase = screen.getByRole('button', { name: 'Match case' });
    await user.click(matchCase);
    expect(matchCase).toHaveAttribute('aria-pressed', 'true');
    expect(status()).toMatch(/of 2$/);
    await user.click(screen.getByRole('button', { name: 'Match whole word' }));
    expect(status()).toMatch(/of 1$/);
    expect(getSearchQuery(view.state)).toMatchObject({ caseSensitive: true, wholeWord: true });
  });

  it('marks an invalid regular expression without matching anything', async () => {
    const { user, open, find, status } = setup('a(b');
    open();
    await user.click(screen.getByRole('button', { name: 'Use regular expression' }));
    await user.type(find(), '(');
    expect(find()).toHaveAttribute('aria-invalid', 'true');
    expect(status()).toBe('');
  });

  it('replaces one match, then all as a single undo step', async () => {
    const { user, open, find, view } = setup('a a a a');
    open();
    await user.type(find(), 'a');
    await user.click(screen.getByRole('button', { name: 'Show replace' }));
    await user.type(screen.getByRole('textbox', { name: 'Replace' }), 'b');
    await user.click(screen.getByRole('button', { name: 'Replace' }));
    expect(view.state.doc.toString()).toBe('b a a a');
    await user.click(screen.getByRole('button', { name: 'Replace all' }));
    expect(view.state.doc.toString()).toBe('b b b b');
    view.focus();
    await user.keyboard('{Control>}z{/Control}');
    expect(view.state.doc.toString()).toBe('b a a a');
  });

  it('disables replace while the editor is read-only, but still finds', async () => {
    const { user, open, find, status, setReadOnly } = setup('a a');
    open();
    await user.click(screen.getByRole('button', { name: 'Show replace' }));
    setReadOnly(true);
    expect(screen.getByRole('textbox', { name: 'Replace' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Replace all' })).toBeDisabled();
    await user.type(find(), 'a');
    expect(status()).toBe('1 of 2');
  });

  it('opens with the replace row focused on Mod-Alt-F', async () => {
    const { view, user } = setup('a');
    view.focus();
    await user.keyboard('{Control>}{Alt>}f{/Alt}{/Control}');
    expect(screen.getByRole('textbox', { name: 'Replace' })).toHaveFocus();
  });

  it('closes on Escape, returns focus to the editor and remembers the query', async () => {
    const { view, user, open, find } = setup('foo');
    open();
    await user.type(find(), 'foo');
    await user.keyboard('{Escape}');
    expect(searchPanelOpen(view.state)).toBe(false);
    expect(view.hasFocus).toBe(true);
    act(() => view.dispatch({ selection: { anchor: 0 } }));
    open();
    expect(find()).toHaveValue('foo');
  });

  it('has named controls the keyboard can reach', async () => {
    const { open, widget } = setup('a');
    open();
    for (const name of ['Show replace', 'Match case', 'Next match', 'Previous match', 'Close']) {
      expect(within(widget()).getByRole('button', { name })).toHaveAttribute('title');
    }
  });
});

describe('in CodeEditor', () => {
  function Harness({ load }: { load: { current: ((code: string) => void) | null } }) {
    const [code, setCode] = useState('alpha beta');
    const [resetKey, setResetKey] = useState(0);
    load.current = (next) => {
      setCode(next);
      setResetKey((k) => k + 1);
    };
    return (
      <CodeEditor
        ref={createRef<EditorHandle>()}
        value={code}
        onChange={setCode}
        label="code"
        resetKey={resetKey}
      />
    );
  }

  it('keeps the query when another document is opened', async () => {
    const load: { current: ((code: string) => void) | null } = { current: null };
    render(<Harness load={load} />);
    const view = EditorView.findFromDOM(
      screen.getByTestId('code-editor').querySelector<HTMLElement>('.cm-editor')!,
    )!;
    const user = userEvent.setup();
    act(() => void openSearchPanel(view));
    await user.type(screen.getByRole('textbox', { name: 'Find' }), 'beta');
    act(() => load.current!('gamma beta beta'));
    expect(getSearchQuery(view.state).search).toBe('beta');
    act(() => void openSearchPanel(view));
    expect(screen.getByRole('textbox', { name: 'Find' })).toHaveValue('beta');
    expect(screen.getByRole('status').textContent).toMatch(/of 2$/);
  });
});
