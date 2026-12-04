import { javascript } from '@codemirror/lang-javascript';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { CodeEditor } from './CodeEditor';
import { hoverNameAt } from './hover-docs';

const stateOf = (doc: string) => EditorState.create({ doc, extensions: [javascript()] });

/** The name `hoverNameAt` finds on the first occurrence of `needle` (offset `at` into it). */
function nameAt(doc: string, needle: string, at = 0) {
  const state = stateOf(doc);
  const i = doc.indexOf(needle);
  if (i < 0) throw new Error(`no ${needle}`);
  return hoverNameAt(state, i + at)?.word ?? null;
}

describe('hoverNameAt (#178 E2)', () => {
  const code = [
    '// note in a comment',
    '/* s in a block */',
    'const f = lpf',
    'let myBeat = 1',
    's("bd sd").lpf(800).cutoff(2)',
    'const t = `piano ${note}`',
  ].join('\n');

  it('finds function calls, methods and names used as values', () => {
    expect(nameAt(code, 's("bd', 0)).toBe('s');
    expect(nameAt(code, 'lpf(800', 1)).toBe('lpf');
    expect(nameAt(code, 'cutoff', 2)).toBe('cutoff');
    expect(nameAt(code, 'f = lpf', 5)).toBe('lpf');
    expect(nameAt(code, '${note}', 3)).toBe('note');
  });

  it('ignores strings, comments, numbers, definitions and template text', () => {
    expect(nameAt(code, 'bd sd', 0)).toBeNull();
    expect(nameAt(code, 'note in a comment', 1)).toBeNull();
    expect(nameAt(code, 's in a block', 0)).toBeNull();
    expect(nameAt(code, '800', 1)).toBeNull();
    expect(nameAt(code, 'myBeat', 2)).toBeNull();
    expect(nameAt(code, 'piano', 2)).toBeNull();
  });

  it('finds a name with the cursor right after it', () => {
    expect(nameAt(code, 'lpf(800', 3)).toBe('lpf');
  });
});

function Harness({ initial, hoverDocs = true }: { initial: string; hoverDocs?: boolean }) {
  const [code, setCode] = useState(initial);
  return (
    <CodeEditor
      value={code}
      onChange={setCode}
      label="code"
      hoverDocs={hoverDocs}
      onOpenReference={open}
    />
  );
}
const open = vi.fn();

function setup(initial: string, hoverDocs = true) {
  const result = render(<Harness initial={initial} hoverDocs={hoverDocs} />);
  const view = EditorView.findFromDOM(
    screen.getByTestId('code-editor').querySelector<HTMLElement>('.cm-editor')!,
  )!;
  const user = userEvent.setup();
  const cursorTo = (pos: number) => act(() => view.dispatch({ selection: { anchor: pos } }));
  // Ctrl held through both keys: jsdom's modifier keydowns carry no keyCode, which CodeMirror's chord
  // prefix needs to skip them. In a browser, releasing Ctrl between the keys works too.
  const chord = async () => {
    view.focus();
    await user.keyboard('{Control>}ki{/Control}');
  };
  return { ...result, view, user, cursorTo, chord };
}

describe('hover docs card from the keyboard (#178 AC 7)', () => {
  it('shows the function under the cursor, read-only, and Escape closes it', async () => {
    const code = 'note("c e").lpf(800)';
    const { view, user, cursorTo, chord } = setup(code);
    // One user edit, so undo can show the card added no history of its own.
    act(() =>
      view.dispatch({ changes: { from: code.length, insert: ' ' }, userEvent: 'input.type' }),
    );
    await cursorTo(code.indexOf('lpf') + 1);
    const before = { doc: view.state.doc, sel: view.state.selection };

    await chord();
    const card = await screen.findByRole('dialog', { name: 'lpf documentation' });
    expect(card).toHaveTextContent('lpf');
    expect(card).toHaveTextContent('Also:');
    expect(card).toHaveTextContent('Parameters');
    expect(card).toHaveTextContent('Example');
    expect(screen.getByRole('button', { name: 'Open in Reference' })).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'View on strudel.cc' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByText(/lpf documentation/, { selector: '[aria-live]' })).toBeInTheDocument();

    // Tab moves into the card; Escape returns to the editor with nothing changed.
    await user.keyboard('{Tab}');
    expect(card).toHaveFocus();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('hover-docs')).not.toBeInTheDocument());
    expect(view.hasFocus).toBe(true);
    expect(view.state.doc.eq(before.doc)).toBe(true);
    expect(view.state.selection.eq(before.sel)).toBe(true);
    await user.keyboard('{Control>}z{/Control}');
    expect(view.state.doc.toString()).toBe(code);
  });

  it('names the main function for a synonym', async () => {
    const code = 's("bd").cutoff(800)';
    const { cursorTo, chord } = setup(code);
    await cursorTo(code.indexOf('cutoff') + 2);
    await chord();
    const card = await screen.findByRole('dialog', { name: 'lpf documentation' });
    expect(card).toHaveTextContent('cutoff is a synonym of lpf');
  });

  it('shows nothing in a string or on an unknown name', async () => {
    const code = 's("bd sd")\nmyThing()';
    const { cursorTo, chord } = setup(code);
    await cursorTo(code.indexOf('bd') + 1);
    await chord();
    await cursorTo(code.indexOf('myThing') + 2);
    await chord();
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByTestId('hover-docs')).not.toBeInTheDocument();
  });

  it('still works with pointer hover docs turned off', async () => {
    const code = 'note("c")';
    const { cursorTo, chord } = setup(code, false);
    await cursorTo(1);
    await chord();
    expect(await screen.findByRole('dialog', { name: 'note documentation' })).toBeInTheDocument();
  });

  it('closes on a document change and calls Open in Reference', async () => {
    const code = 'note("c")';
    const { view, user, cursorTo, chord } = setup(code);
    await cursorTo(1);
    await chord();
    await screen.findByTestId('hover-docs');
    act(() => view.dispatch({ changes: { from: 0, insert: ' ' } }));
    await waitFor(() => expect(screen.queryByTestId('hover-docs')).not.toBeInTheDocument());

    await cursorTo(2);
    await chord();
    await user.click(await screen.findByRole('button', { name: 'Open in Reference' }));
    expect(open).toHaveBeenCalledWith('note');
    await waitFor(() => expect(screen.queryByTestId('hover-docs')).not.toBeInTheDocument());
  });
});
