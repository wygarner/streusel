import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef, useState } from 'react';
import { describe, expect, it } from 'vitest';
import { CodeEditor, insertion, type EditorHandle } from './CodeEditor';

/** A controlled editor, as the app uses it, with a way to load a different document (resetKey). */
function Harness({
  initial,
  handle,
  load,
}: {
  initial: string;
  handle: React.Ref<EditorHandle>;
  load?: React.MutableRefObject<((code: string) => void) | null>;
}) {
  const [code, setCode] = useState(initial);
  const [resetKey, setResetKey] = useState(0);
  if (load) {
    load.current = (next) => {
      setCode(next);
      setResetKey((k) => k + 1);
    };
  }
  return (
    <CodeEditor ref={handle} value={code} onChange={setCode} label="code" resetKey={resetKey} />
  );
}

function setup(initial = 'line one\nline two') {
  const handle = createRef<EditorHandle>();
  const load: React.MutableRefObject<((code: string) => void) | null> = { current: null };
  render(<Harness initial={initial} handle={handle} load={load} />);
  const view = EditorView.findFromDOM(
    screen.getByTestId('code-editor').querySelector<HTMLElement>('.cm-editor')!,
  )!;
  const user = userEvent.setup();
  const doc = () => view.state.doc.toString();
  const undo = async () => {
    view.focus();
    await user.keyboard('{Control>}z{/Control}');
  };
  const typeAtEnd = (text: string) =>
    act(() =>
      view.dispatch({
        changes: { from: view.state.doc.length, insert: text },
        userEvent: 'input.type',
      }),
    );
  return { handle: handle as { current: EditorHandle }, view, doc, undo, typeAtEnd, load };
}

describe('insertion', () => {
  it('replaces a selection exactly', () => {
    expect(insertion('abcdef', 1, 3, 'XY')).toEqual({ from: 1, to: 3, insert: 'XY', cursor: 3 });
  });
  it('puts code on its own line when the cursor is mid-line', () => {
    expect(insertion('s("bd")', 4, 4, 'x()')).toEqual({
      from: 4,
      to: 4,
      insert: '\nx()\n',
      cursor: 8,
    });
  });
  it('adds no newline before at a line start, or after when the code ends with one', () => {
    expect(insertion('a\nb', 2, 2, 'x()\n')).toEqual({
      from: 2,
      to: 2,
      insert: 'x()\n',
      cursor: 6,
    });
  });
  it('adds no trailing newline at the end of the document', () => {
    expect(insertion('a\n', 2, 2, 'x()')).toEqual({ from: 2, to: 2, insert: 'x()', cursor: 5 });
  });
});

describe('EditorHandle', () => {
  it('insert: at the cursor, as one undo step, cursor after the code', async () => {
    const { handle, view, doc, undo } = setup('line one\nline two');
    act(() => view.dispatch({ selection: { anchor: 4 } })); // mid "line one"
    act(() => handle.current.insert('s("hh*8")'));
    expect(doc()).toBe('line\ns("hh*8")\n one\nline two');
    expect(view.state.selection.main.head).toBe('line\ns("hh*8")'.length);
    await undo();
    expect(doc()).toBe('line one\nline two');
  });

  it('insert replaces the selection', () => {
    const { handle, view, doc } = setup('aaa bbb ccc');
    act(() => view.dispatch({ selection: { anchor: 4, head: 7 } }));
    expect(handle.current.getSelection()).toBe('bbb');
    act(() => handle.current.insert('XYZ'));
    expect(doc()).toBe('aaa XYZ ccc');
    expect(handle.current.getSelection()).toBe('');
  });

  it('an AI stream of many chunks is a single undo step back to the start', async () => {
    const { handle, view, doc, undo, typeAtEnd } = setup('start');
    typeAtEnd('!'); // an earlier user edit, which must survive the AI undo
    act(() => handle.current.beginAi());
    expect(view.state.facet(EditorState.readOnly)).toBe(true);
    let streamed = '';
    for (let i = 0; i < 20; i++) {
      streamed += `chunk${i} `;
      act(() => handle.current.streamAi(streamed));
    }
    expect(doc()).toBe(streamed);
    act(() => handle.current.commitAi('final code'));
    expect(doc()).toBe('final code');
    expect(view.state.facet(EditorState.readOnly)).toBe(false);
    await undo();
    expect(doc()).toBe('start!');
    await undo();
    expect(doc()).toBe('start');
  });

  it('cancelAi restores the start and adds no history', async () => {
    const { handle, view, doc, undo } = setup('start');
    act(() => handle.current.beginAi());
    act(() => handle.current.streamAi('half writ'));
    act(() => handle.current.cancelAi());
    expect(doc()).toBe('start');
    expect(view.state.facet(EditorState.readOnly)).toBe(false);
    await undo();
    expect(doc()).toBe('start');
  });

  it('editedSinceLastAi flips on a user edit after a committed AI change', () => {
    const { handle, typeAtEnd } = setup('a');
    act(() => handle.current.beginAi());
    act(() => handle.current.commitAi('b'));
    expect(handle.current.editedSinceLastAi()).toBe(false);
    typeAtEnd('c');
    expect(handle.current.editedSinceLastAi()).toBe(true);
  });

  it('ignores inserts while an AI change is in progress', () => {
    const { handle, doc } = setup('a');
    act(() => handle.current.beginAi());
    act(() => handle.current.insert('x'));
    expect(doc()).toBe('a');
  });

  it('loading a new document (resetKey) clears undo history', async () => {
    const { doc, undo, typeAtEnd, load } = setup('old track');
    typeAtEnd(' edited');
    act(() => load.current!('new track'));
    expect(doc()).toBe('new track');
    await undo();
    expect(doc()).toBe('new track');
  });
});

describe('CodeEditor minimap prop (#197)', () => {
  it('shows the minimap by default, and removes and restores it with the prop', () => {
    const props = { value: '// MARK: CLIPS\nconst a = 1', onChange: () => {}, label: 'Code' };
    const { container, rerender } = render(<CodeEditor {...props} />);
    expect(container.querySelector('.cm-minimap')).not.toBeNull();
    rerender(<CodeEditor {...props} minimap={false} />);
    expect(container.querySelector('.cm-minimap')).toBeNull();
    expect(container.querySelector('.cm-hasMinimap')).toBeNull();
    rerender(<CodeEditor {...props} minimap />);
    expect(container.querySelector('.cm-minimap')).not.toBeNull();
  });
});
