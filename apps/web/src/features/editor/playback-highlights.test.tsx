import { EditorState } from '@codemirror/state';
import { render } from '@testing-library/react';
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { HighlightListener } from '../player/usePlayer';
import { CodeEditor } from './CodeEditor';
import { highlightField, setHighlights } from './playback-highlights';

const CODE = 'note("c e g b")';
// `c` is at 6, `e` at 8, `g` at 10, `b` at 12.

function marked(state: EditorState): string[] {
  const out: string[] = [];
  state.field(highlightField).decorations.between(0, state.doc.length, (from, to) => {
    out.push(state.sliceDoc(from, to));
  });
  return out;
}

const start = (doc = CODE) => EditorState.create({ doc, extensions: [highlightField] });
const show = (state: EditorState, ranges: [number, number][], evalId = 'e1', code = CODE) =>
  state.update({ effects: setHighlights.of({ evalId, code, ranges }) }).state;

describe('highlightField', () => {
  it('marks the sounding ranges and replaces them with each update', () => {
    let state = show(start(), [[6, 7]]);
    expect(marked(state)).toEqual(['c']);
    state = show(state, [
      [8, 9],
      [10, 11],
    ]);
    expect(marked(state)).toEqual(['e', 'g']);
    state = state.update({ effects: setHighlights.of(null) }).state;
    expect(marked(state)).toEqual([]);
  });

  it('follows edits made while playing, and drops ranges whose text was edited', () => {
    let state = show(start(), [[6, 7]]);
    state = state.update({ changes: { from: 0, insert: '// hi\n' } }).state;
    expect(marked(state)).toEqual(['c']);
    // The next frame still uses the evaluated code's offsets.
    state = show(state, [
      [8, 9],
      [12, 13],
    ]);
    expect(marked(state)).toEqual(['e', 'b']);
    // Replace the `e` (offset 8 in the evaluated code, 14 now) with `f`.
    state = state.update({ changes: { from: 14, to: 15, insert: 'f' } }).state;
    expect(marked(state)).toEqual(['b']);
    state = show(state, [[8, 9]]);
    expect(marked(state)).toEqual([]);
  });

  it('shows nothing for an evaluation the document no longer matches, until the next one', () => {
    let state = start(`${CODE}\n`);
    state = show(state, [[6, 7]]);
    expect(marked(state)).toEqual([]);
    state = show(state, [[6, 7]], 'e2', `${CODE}\n`);
    expect(marked(state)).toEqual(['c']);
  });

  it('ignores ranges outside the evaluated code', () => {
    const state = show(start(), [
      [6, 7],
      [14, 99],
      [3, 3],
    ]);
    expect(marked(state)).toEqual(['c']);
  });
});

describe('CodeEditor highlights', () => {
  it('marks the code without changing it, the selection or the history', () => {
    let listener: HighlightListener | null = null;
    const subscribe = vi.fn((fn: HighlightListener) => {
      listener = fn;
      return () => {
        listener = null;
      };
    });
    const onChange = vi.fn();
    const onSelectionChange = vi.fn();
    const { container, unmount } = render(
      <CodeEditor
        value={CODE}
        onChange={onChange}
        onSelectionChange={onSelectionChange}
        label="Code"
        highlights={subscribe}
      />,
    );
    act(() => listener!({ evalId: 'e1', code: CODE, ranges: [[10, 11]] }));
    const marks = [...container.querySelectorAll('.cm-strudel-playing')];
    expect(marks.map((m) => m.textContent)).toEqual(['g']);
    act(() => listener!(null));
    expect(container.querySelectorAll('.cm-strudel-playing')).toHaveLength(0);
    expect(onChange).not.toHaveBeenCalled();
    expect(onSelectionChange).not.toHaveBeenCalled();
    unmount();
    expect(listener).toBeNull();
  });
});
