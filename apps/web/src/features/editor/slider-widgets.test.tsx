import { ChangeSet, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { SliderSpec } from '../../protocol/player';
import type { SliderSet } from '../player/usePlayer';
import { CodeEditor, type EditorHandle } from './CodeEditor';
import {
  formatSliderValue,
  placeSliders,
  setSliders,
  sliderEdit,
  sliderField,
  stepDecimals,
} from './slider-widgets';

const CODE = 's("bd sd").gain(slider(0.8, 0, 1))';
// The transpiler reports the value literal's offsets: `0.8` starts at 23.
const SPEC: SliderSpec = { sliderId: 'slider_23', from: 23, to: 26, value: 0.8, min: 0, max: 1 };

describe('placeSliders', () => {
  const state = (doc: string) => EditorState.create({ doc });

  it('keeps a slider whose literal is still in place', () => {
    expect(placeSliders(state(CODE), CODE, [SPEC])).toEqual([{ spec: SPEC, from: 23, to: 26 }]);
  });

  it('drops sliders whose position no longer holds that number', () => {
    expect(placeSliders(state(`// x\n${CODE}`), CODE, [SPEC])).toEqual([]);
    expect(placeSliders(state(CODE.replace('0.8', '0.9')), CODE, [SPEC])).toEqual([]);
    expect(placeSliders(state('s("bd")'), CODE, [SPEC])).toEqual([]);
    const notNumber = { ...SPEC, from: 3, to: 5 };
    expect(placeSliders(state(CODE), CODE, [notNumber])).toEqual([]);
  });

  it('maps positions through toDoc when the code is part of the document (#219)', () => {
    // The document has a line the code left out; `toDoc` puts it back.
    const doc = `const page = {}\n${CODE}`;
    const skipped = 'const page = {}\n'.length;
    const toDoc = ChangeSet.of({ from: 0, insert: doc.slice(0, skipped) }, CODE.length).desc;
    expect(placeSliders(state(doc), CODE, [SPEC], toDoc)).toEqual([
      { spec: SPEC, from: 23 + skipped, to: 26 + skipped },
    ]);
    // A slider whose literal sits at a seam of the map is dropped.
    const seam = ChangeSet.of({ from: 23, insert: 'x' }, CODE.length).desc;
    expect(placeSliders(state(CODE), CODE, [SPEC], seam)).toEqual([]);
    // A map for different code is ignored.
    expect(placeSliders(state(doc), CODE, [SPEC], ChangeSet.empty(3).desc)).toEqual([]);
  });
});

describe('formatting', () => {
  it('counts the decimals of a step', () => {
    expect([stepDecimals(0.01), stepDecimals(10), stepDecimals(0.5), stepDecimals(1e-7)]).toEqual([
      2, 0, 1, 7,
    ]);
  });

  it('rounds to the step (0.01 by default) and clamps to the range', () => {
    expect(formatSliderValue(0.123456, SPEC)).toBe('0.12');
    expect(formatSliderValue(1.7, SPEC)).toBe('1');
    expect(formatSliderValue(-3, SPEC)).toBe('0');
    expect(formatSliderValue(812.4, { ...SPEC, min: 100, max: 4000, step: 10 })).toBe('812');
  });
});

describe('sliderField', () => {
  const placed = () => {
    let state = EditorState.create({ doc: CODE, extensions: [sliderField] });
    state = state.update({ effects: setSliders.of({ code: CODE, sliders: [SPEC] }) }).state;
    return state;
  };

  it('follows edits before the slider and drops it when its literal is edited', () => {
    const moved = placed().update({ changes: { from: 0, insert: '// hi\n' } }).state;
    expect(moved.field(sliderField).map((s) => [s.from, s.to])).toEqual([[29, 32]]);
    const touched = placed().update({ changes: { from: 24, to: 25, insert: '9' } }).state;
    expect(touched.field(sliderField)).toEqual([]);
  });

  it('is cleared by an evaluation with no sliders', () => {
    const cleared = placed().update({ effects: setSliders.of({ code: CODE, sliders: [] }) }).state;
    expect(cleared.field(sliderField)).toEqual([]);
  });
});

function Harness({
  handle,
  sliders,
  onSlider,
}: {
  handle: React.Ref<EditorHandle>;
  sliders: SliderSet | null;
  onSlider: (id: string, value: number) => void;
}) {
  const [code, setCode] = useState(CODE);
  return (
    <CodeEditor
      ref={handle}
      value={code}
      onChange={setCode}
      label="code"
      sliders={sliders}
      onSlider={onSlider}
    />
  );
}

function setup() {
  const handle = createRef<EditorHandle>();
  const onSlider = vi.fn();
  const sliders: SliderSet = { evalId: 'e1', code: CODE, sliders: [SPEC] };
  render(<Harness handle={handle} sliders={sliders} onSlider={onSlider} />);
  const view = EditorView.findFromDOM(
    screen.getByTestId('code-editor').querySelector<HTMLElement>('.cm-editor')!,
  )!;
  const input = () =>
    screen
      .getByTestId('code-editor')
      .querySelector<HTMLInputElement>('.cm-strudel-slider input[data-slider-id="slider_23"]')!;
  const drag = (...values: number[]) =>
    act(() => {
      fireEvent.pointerDown(input());
      for (const v of values) fireEvent.input(input(), { target: { value: String(v) } });
      fireEvent.change(input(), { target: { value: String(values.at(-1)) } });
    });
  const undo = async () => {
    view.focus();
    await userEvent.setup().keyboard('{Control>}z{/Control}');
  };
  return { handle: handle as { current: EditorHandle }, view, input, drag, undo, onSlider };
}

describe('slider controls in the editor', () => {
  it('shows a range control before the slider value, with the slider bounds', () => {
    const { view, input } = setup();
    // Before the literal, so a literal that changes length never moves the control under the pointer (#109).
    expect(view.posAtDOM(input().parentElement!)).toBe(SPEC.from);
    expect(input()).toBeTruthy();
    expect([input().min, input().max, input().step, input().value]).toEqual([
      '0',
      '1',
      '0.01',
      '0.8',
    ]);
  });

  it('a drag rewrites the literal, reports each value, and is one undo step', async () => {
    const { view, drag, undo, onSlider } = setup();
    drag(0.5, 0.35, 0.25);
    expect(view.state.doc.toString()).toBe(CODE.replace('0.8', '0.25'));
    expect(onSlider.mock.calls).toEqual([
      ['slider_23', 0.5],
      ['slider_23', 0.35],
      ['slider_23', 0.25],
    ]);
    await undo();
    expect(view.state.doc.toString()).toBe(CODE);
  });

  it('keeps the control after its own rewrite, so a second drag works', () => {
    const { view, drag, input } = setup();
    drag(0.5);
    expect(input()).toBeTruthy();
    drag(0.75);
    expect(view.state.doc.toString()).toBe(CODE.replace('0.8', '0.75'));
  });

  it('keeps the same control through a whole gesture and leaves its thumb on the final value (#109)', () => {
    const { view, drag, input } = setup();
    const before = input();
    drag(0.5, 0.123, 0.3);
    expect(input()).toBe(before);
    expect(view.state.doc.toString()).toBe(CODE.replace('0.8', '0.3'));
    expect(input().value).toBe('0.3');
  });

  it('moves the thumb when the number changes without a drag (#109)', () => {
    const { view, input } = setup();
    const before = input();
    // Our own rewrite of the literal, as at the end of a gesture, with a value the input doesn't have.
    act(() => {
      view.dispatch({
        changes: { from: SPEC.from, to: SPEC.to, insert: '0.25' },
        annotations: sliderEdit.of(SPEC.sliderId),
      });
    });
    expect(input()).toBe(before);
    expect(input().value).toBe('0.25');
  });

  it('is disabled while an AI change is streaming', () => {
    const { handle, view, input, onSlider } = setup();
    act(() => handle.current.beginAi());
    expect(input().disabled).toBe(true);
    act(() => {
      fireEvent.pointerDown(input());
      fireEvent.input(input(), { target: { value: '0.1' } });
    });
    expect(view.state.doc.toString()).toBe(CODE);
    expect(onSlider).not.toHaveBeenCalled();
    act(() => handle.current.cancelAi());
    expect(input().disabled).toBe(false);
  });
});
