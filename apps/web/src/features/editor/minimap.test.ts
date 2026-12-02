import { javascript } from '@codemirror/lang-javascript';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  layoutLabels,
  lineToY,
  minimap,
  placeDefinitionLabels,
  rowHeight,
  yToLine,
} from './minimap';

describe('line ↔ y mapping', () => {
  it('fits every line into the height, at most 3 px per line', () => {
    expect(rowHeight(500, 700)).toBeCloseTo(1.4);
    expect(rowHeight(10, 700)).toBe(3);
    expect(lineToY(1, 500, 700)).toBe(0);
    expect(lineToY(501, 500, 700)).toBeCloseTo(700);
  });

  it('maps y back to a line, clamped to the document', () => {
    expect(yToLine(0, 500, 700)).toBe(1);
    expect(yToLine(lineToY(250, 500, 700) + 0.1, 500, 700)).toBe(250);
    expect(yToLine(-10, 500, 700)).toBe(1);
    expect(yToLine(10_000, 500, 700)).toBe(500);
  });
});

describe('layoutLabels', () => {
  it('keeps labels where they are when they do not overlap', () => {
    expect(layoutLabels([0, 100, 300], 15, 600)).toEqual([0, 100, 300]);
  });

  it('pushes overlapping labels apart and keeps them inside the height', () => {
    const tops = layoutLabels([10, 12, 14, 595], 15, 600);
    for (let i = 1; i < tops.length; i++)
      expect(tops[i]! - tops[i - 1]!).toBeGreaterThanOrEqual(15);
    expect(Math.max(...tops)).toBeLessThanOrEqual(585);
    expect(Math.min(...tops)).toBeGreaterThanOrEqual(0);
  });
});

describe('minimap', () => {
  let view: EditorView | null = null;
  afterEach(() => {
    view?.destroy();
    view = null;
    vi.restoreAllMocks();
  });

  it('mounts without a canvas, shows MARK labels as text and is hidden from screen readers', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    view = new EditorView({
      parent: document.body,
      state: EditorState.create({
        doc: '// MARK: CLIPS\nconst a = 1\n// MARK: <b>PLAYLIST</b>\n// MARK: LANES',
        extensions: [javascript(), minimap()],
      }),
    });
    const root = view.dom.querySelector<HTMLElement>('.cm-minimap')!;
    expect(root.getAttribute('aria-hidden')).toBe('true');
    expect(root.tabIndex).toBe(-1);
    expect(view.dom.classList.contains('cm-hasMinimap')).toBe(true);
    await vi.waitFor(() => expect(root.querySelectorAll('.cm-minimap-label')).toHaveLength(3));
    const labels = [...root.querySelectorAll('.cm-minimap-label')];
    expect(labels.map((l) => l.textContent)).toEqual(['CLIPS', '<b>PLAYLIST</b>', 'LANES']);
    expect(root.querySelector('b')).toBeNull(); // rendered as text
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith('minimap: no canvas context');

    view.destroy();
    expect(document.querySelector('.cm-minimap')).toBeNull();
    view = null;
  });
});

describe('placeDefinitionLabels (#206)', () => {
  it('keeps labels at their y and skips any that would overlap a MARK or a kept label', () => {
    const fixed = [{ top: 100, height: 15 }];
    expect(placeDefinitionLabels(fixed, [0, 5, 20, 95, 110, 120], 12)).toEqual([0, 2, 5]);
  });

  it('keeps everything when nothing overlaps', () => {
    expect(placeDefinitionLabels([], [0, 20, 40], 12)).toEqual([0, 1, 2]);
  });
});

describe('minimap after the editor swaps its state (#206 regression)', () => {
  it('does not draw the old document’s labels into a shorter new one', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const long = Array.from({ length: 40 }, (_, i) => `const v${i} = ${i}`).join('\n');
    const extensions = [javascript(), minimap()];
    const v = new EditorView({
      parent: document.body,
      state: EditorState.create({ doc: long, extensions }),
    });
    // Open another track after the minimap's first frame has queued its draw, but before it runs:
    // setState destroys the old plugin without dropping measurements it already requested.
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => {
        v.setState(EditorState.create({ doc: 'const one = 1', extensions }));
        resolve();
      }),
    );
    await new Promise((r) => setTimeout(r, 100));
    const labels = [...v.dom.querySelectorAll('.cm-minimap-def')].map((l) => l.textContent);
    expect(labels).toEqual(['one']);
    v.destroy();
  });
});
