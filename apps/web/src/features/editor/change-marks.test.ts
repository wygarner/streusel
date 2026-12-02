import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { applyEdits } from '@streusel/prompts';
import {
  barText,
  changeMarks,
  currentMarks,
  marksFor,
  neighbourMark,
  setMarks,
} from './change-marks';

const CODE = 'a\nb\nc\nd\n';

function stateWith(code: string, edits: { old: string; new: string }[]) {
  const applied = applyEdits(code, edits);
  if (!applied.ok) throw new Error('edits failed');
  const start = EditorState.create({ doc: code, extensions: changeMarks() });
  const marks = marksFor(applied.changes, 1);
  return start.update({ changes: applied.changes, effects: setMarks.of(marks) }).state;
}

const texts = (s: EditorState) =>
  currentMarks(s).map((m) => (m.from === m.to ? `removed@${m.from}` : s.sliceDoc(m.from, m.to)));

describe('marksFor', () => {
  it('covers only added lines, a changed token, or a removal point', () => {
    const s = stateWith(CODE, [
      { old: 'a', new: 'a\nnew line' },
      { old: 'c', new: 'C' },
      { old: 'd', new: '' },
    ]);
    expect(s.doc.toString()).toBe('a\nnew line\nb\nC\n');
    expect(texts(s)).toEqual(['new line', 'C', `removed@${s.doc.length}`]);
  });
});

describe('marksField', () => {
  it('an edit touching a mark removes only that mark; others follow the text', () => {
    let s = stateWith(CODE, [
      { old: 'b', new: 'B' },
      { old: 'd', new: 'D' },
    ]);
    s = s.update({ changes: { from: s.doc.toString().indexOf('B'), insert: 'x' } }).state;
    expect(texts(s)).toEqual(['D']);
    s = s.update({ changes: { from: 0, insert: 'top\n' } }).state;
    expect(texts(s)).toEqual(['D']);
  });

  it('a whole-document replacement clears every mark', () => {
    const s = stateWith(CODE, [{ old: 'b', new: 'B' }]);
    const next = s.update({ changes: { from: 0, to: s.doc.length, insert: 'new' } }).state;
    expect(currentMarks(next)).toEqual([]);
  });

  it('setMarks(null) clears without touching the document', () => {
    const s = stateWith(CODE, [{ old: 'b', new: 'B' }]);
    const tr = s.update({ effects: setMarks.of(null) });
    expect([tr.docChanged, currentMarks(tr.state)]).toEqual([false, []]);
  });
});

describe('neighbourMark', () => {
  it('finds the next and previous change from the cursor, wrapping around', () => {
    const s = stateWith(CODE, [
      { old: 'b', new: 'B' },
      { old: 'd', new: 'D' },
    ]);
    const at = (pos: number) => s.update({ selection: { anchor: pos } }).state;
    expect(s.sliceDoc(neighbourMark(at(0), 1)!.from).at(0)).toBe('B');
    expect(s.sliceDoc(neighbourMark(at(s.doc.length), 1)!.from).at(0)).toBe('B');
    expect(s.sliceDoc(neighbourMark(at(0), -1)!.from).at(0)).toBe('D');
  });
});

describe('barText', () => {
  it('counts changes and says which way the hidden ones are', () => {
    expect(barText(1, 0, 0)).toBe('1 change');
    expect(barText(3, 1, 2)).toBe('3 changes · 1 above, 2 below');
  });
});
