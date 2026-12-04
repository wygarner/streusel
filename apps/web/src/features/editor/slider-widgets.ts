// Draggable controls for Strudel's `slider(value, min, max, step?)` in Create's plain CodeMirror (#68, E8).
// The player reports each slider's position in the code it evaluated; nothing here evaluates code.
// A control sits right before the slider's value literal, so rewriting the literal (which can change its
// length) never moves the control under the pointer (#109). Dragging rewrites the literal (one undo step
// per gesture) and reports the value, which the workspace sends to the player.
import { SLIDER_STEP } from '@streusel/shared';
import {
  Annotation,
  ChangeSet,
  StateEffect,
  StateField,
  type ChangeDesc,
  type EditorState,
  type Extension,
  type Transaction,
} from '@codemirror/state';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';
import type { SliderId, SliderSpec } from '../../protocol/player';

/** A slider shown in the editor: its spec, and where its value literal is now. */
export interface PlacedSlider {
  spec: SliderSpec;
  from: number;
  to: number;
}

/**
 * Replaces the shown sliders. `code` is the evaluated code the positions refer to. `toDoc` maps its
 * positions to the document's when the code is not the whole document (#219); without it they match.
 */
export const setSliders = StateEffect.define<{
  code: string;
  sliders: SliderSpec[];
  toDoc?: ChangeDesc;
}>();

/** Replaces the shown sliders with ones already placed: the lane card's editor mirrors the main one (#219). */
export const replaceSliders = StateEffect.define<PlacedSlider[]>();

/** Marks the editor's own rewrite of a slider's literal, so its range follows the new text. */
export const sliderEdit = Annotation.define<SliderId>();

/** How the editor handles a drag. Implemented by CodeEditor, which owns history and change reporting. */
export interface SliderHandlers {
  drag(view: EditorView, sliderId: SliderId, value: number, phase: 'start' | 'move' | 'end'): void;
}

const NUMBER = /^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

/**
 * Positions from the player are trusted only where the current text still holds that slider's number.
 * `toDoc` maps positions in `code` to the document's (identity when the code is the whole document).
 */
export function placeSliders(
  state: EditorState,
  code: string,
  sliders: SliderSpec[],
  toDoc: ChangeDesc = ChangeSet.empty(code.length).desc,
): PlacedSlider[] {
  const doc = state.doc.toString();
  const placed: PlacedSlider[] = [];
  for (const spec of sliders) {
    if (spec.to > code.length || toDoc.length !== code.length) continue;
    // A literal at or across a seam of the map isn't one piece of the document.
    if (toDoc.touchesRange(spec.from, spec.to)) continue;
    const from = toDoc.mapPos(spec.from, 1);
    const to = toDoc.mapPos(spec.to, -1);
    if (to > doc.length || to - from !== spec.to - spec.from) continue;
    const now = doc.slice(from, to);
    if (now !== code.slice(spec.from, spec.to) || !NUMBER.test(now.trim())) continue;
    if (Number(now) !== spec.value) continue;
    placed.push({ spec, from, to });
  }
  return placed;
}

/** Decimal places for a step: 0.01 → 2, 10 → 0. */
export function stepDecimals(step: number): number {
  const text = String(step);
  if (text.includes('e-')) return Number(text.split('e-')[1]);
  return text.includes('.') ? text.split('.')[1]!.length : 0;
}

/** The literal written back for a dragged value, rounded to the slider's step. */
export function formatSliderValue(value: number, spec: SliderSpec): string {
  const step = spec.step ?? SLIDER_STEP;
  const clamped = Math.min(spec.max, Math.max(spec.min, value));
  return String(Number(clamped.toFixed(stepDecimals(step))));
}

function mapPlaced(list: PlacedSlider[], tr: Transaction): PlacedSlider[] {
  if (!tr.docChanged) return list;
  const edited = tr.annotation(sliderEdit);
  const out: PlacedSlider[] = [];
  for (const s of list) {
    if (edited === s.spec.sliderId) {
      // Our own rewrite replaced exactly this literal: follow the new text.
      const from = tr.changes.mapPos(s.from, -1);
      const to = tr.changes.mapPos(s.to, 1);
      if (to > from) out.push({ ...s, from, to });
      continue;
    }
    // Any other edit touching the literal makes the control stale until the next Play.
    if (tr.changes.touchesRange(s.from, s.to)) continue;
    out.push({ ...s, from: tr.changes.mapPos(s.from, 1), to: tr.changes.mapPos(s.to, -1) });
  }
  return out;
}

export const sliderField = StateField.define<PlacedSlider[]>({
  create: () => [],
  update(list, tr) {
    let next = mapPlaced(list, tr);
    for (const effect of tr.effects) {
      if (effect.is(setSliders))
        next = placeSliders(tr.state, effect.value.code, effect.value.sliders, effect.value.toDoc);
      if (effect.is(replaceSliders)) next = effect.value;
    }
    return next;
  },
});

function sameControl(a: SliderSpec, b: SliderSpec): boolean {
  return a.sliderId === b.sliderId && a.min === b.min && a.max === b.max && a.step === b.step;
}

class SliderWidget extends WidgetType {
  constructor(
    readonly spec: SliderSpec,
    readonly value: number,
    readonly handlers: SliderHandlers,
  ) {
    super();
  }

  override eq(other: SliderWidget): boolean {
    return sameControl(this.spec, other.spec) && this.value === other.value;
  }

  // Same slider and bounds: keep the DOM, so a drag isn't interrupted when the literal is rewritten,
  // and move the thumb to the number now in the code (#109: it went stale after an undo or a gesture end).
  override updateDOM(dom: HTMLElement): boolean {
    const input = dom.querySelector('input');
    if (!input || input.dataset.sliderId !== this.spec.sliderId) return false;
    if (Number(input.min) !== this.spec.min || Number(input.max) !== this.spec.max) return false;
    if (input.step !== String(this.spec.step ?? SLIDER_STEP)) return false;
    if (Number(input.value) !== this.value) input.value = String(this.value);
    return true;
  }

  override toDOM(view: EditorView): HTMLElement {
    const wrap = document.createElement('span');
    wrap.className = 'cm-strudel-slider';
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(this.spec.min);
    input.max = String(this.spec.max);
    input.step = String(this.spec.step ?? SLIDER_STEP);
    input.value = String(this.value);
    input.disabled = view.state.readOnly;
    input.setAttribute('aria-label', `Slider ${this.spec.min} to ${this.spec.max}`);
    input.dataset.sliderId = this.spec.sliderId;
    const id = this.spec.sliderId;
    let dragging = false;
    const read = () => Number(input.value);
    input.addEventListener('pointerdown', () => {
      if (input.disabled) return;
      dragging = true;
      this.handlers.drag(view, id, read(), 'start');
    });
    input.addEventListener('input', () => {
      if (input.disabled) return;
      // Keyboard changes arrive without a pointerdown: each is its own gesture.
      if (!dragging) this.handlers.drag(view, id, read(), 'start');
      this.handlers.drag(view, id, read(), 'move');
      if (!dragging) this.handlers.drag(view, id, read(), 'end');
    });
    input.addEventListener('change', () => {
      if (!dragging) return;
      dragging = false;
      this.handlers.drag(view, id, read(), 'end');
    });
    wrap.append(input);
    return wrap;
  }

  override ignoreEvent(): boolean {
    return true;
  }
}

function decorations(state: EditorState, handlers: SliderHandlers): DecorationSet {
  const list = state.field(sliderField);
  const ranges = list
    .map((s) =>
      Decoration.widget({
        widget: new SliderWidget(s.spec, Number(state.sliceDoc(s.from, s.to)), handlers),
        side: -1,
      }).range(s.from),
    )
    .sort((a, b) => a.from - b.from);
  return Decoration.set(ranges);
}

/** The slider controls. `handlers` turns drags into editor changes and player messages. */
export function sliderWidgets(handlers: SliderHandlers): Extension {
  return [
    sliderField,
    EditorView.decorations.compute([sliderField], (state) => decorations(state, handlers)),
    // While the editor is read-only (an AI change is streaming), the controls can't be used.
    ViewPlugin.fromClass(
      class {
        update(u: ViewUpdate) {
          if (u.startState.readOnly === u.state.readOnly) return;
          u.view.dom
            .querySelectorAll<HTMLInputElement>('.cm-strudel-slider input')
            .forEach((input) => (input.disabled = u.state.readOnly));
        }
      },
    ),
    EditorView.theme({
      '.cm-strudel-slider': { display: 'inline-block', verticalAlign: 'middle', margin: '0 4px' },
      '.cm-strudel-slider input': { width: '96px', height: '14px', cursor: 'pointer' },
    }),
  ];
}
