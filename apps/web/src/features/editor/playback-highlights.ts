// Playback highlighting in Create's plain CodeMirror (#97). The player reports which ranges of the
// code it evaluated are sounding now; nothing here evaluates code. Ranges are untrusted numbers: they
// are shown only where the text still matches the evaluated code, mapped through any edits made since.
import {
  ChangeSet,
  StateEffect,
  StateField,
  type ChangeDesc,
  type EditorState,
  type Extension,
} from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';
import type { HighlightRange } from '../../protocol/player';

/**
 * New highlights for evaluation `evalId` of `code` (the ranges refer to it), or null to clear them.
 * `map` (#219): the code is part of document `doc`, and `toDoc` maps its positions there.
 */
export const setHighlights = StateEffect.define<{
  evalId: string;
  code: string;
  ranges: readonly HighlightRange[];
  map?: { toDoc: ChangeDesc; doc: string };
} | null>();

interface HighlightState {
  /** The evaluation, its code, and the edits made since the document equalled it (null: not aligned). */
  evalId: string | null;
  code: string | null;
  changes: ChangeDesc | null;
  ranges: readonly HighlightRange[];
  decorations: DecorationSet;
}

const mark = Decoration.mark({ class: 'cm-strudel-playing' });
const EMPTY: HighlightState = {
  evalId: null,
  code: null,
  changes: null,
  ranges: [],
  decorations: Decoration.none,
};

/** Where each range is in the document now. Ranges whose text was edited, or out of bounds, are dropped. */
export function placeHighlights(
  state: EditorState,
  code: string,
  changes: ChangeDesc,
  ranges: readonly HighlightRange[],
): DecorationSet {
  const out = [];
  for (const [from, to] of ranges) {
    if (!(from < to) || to > code.length || changes.touchesRange(from, to)) continue;
    const a = changes.mapPos(from, 1);
    const b = changes.mapPos(to, -1);
    if (b > a && b <= state.doc.length) out.push(mark.range(a, b));
  }
  return Decoration.set(out, true);
}

export const highlightField = StateField.define<HighlightState>({
  create: () => EMPTY,
  update(value, tr) {
    let next = value;
    if (tr.docChanged && next.changes) {
      const changes = next.changes.composeDesc(tr.changes.desc);
      next = {
        ...next,
        changes,
        decorations: placeHighlights(tr.state, next.code!, changes, next.ranges),
      };
    }
    for (const effect of tr.effects) {
      if (!effect.is(setHighlights)) continue;
      const incoming = effect.value;
      if (!incoming) {
        next = EMPTY;
        continue;
      }
      // A new evaluation: line it up with the document. If the user has already edited it, show nothing until
      // the next Play (we can't know how their edits relate to the evaluated code).
      if (incoming.evalId !== next.evalId) {
        const doc = tr.state.doc.toString();
        const { map } = incoming;
        // An audition's code is part of the document it was built from (#219).
        const aligned = map
          ? doc === map.doc && map.toDoc.length === incoming.code.length
          : doc === incoming.code;
        const identity = ChangeSet.empty(incoming.code.length).desc;
        next = {
          evalId: incoming.evalId,
          code: incoming.code,
          changes: aligned ? (map?.toDoc ?? identity) : null,
          ranges: [],
          decorations: Decoration.none,
        };
      }
      if (!next.changes) continue;
      next = {
        ...next,
        ranges: incoming.ranges,
        decorations: placeHighlights(tr.state, incoming.code, next.changes, incoming.ranges),
      };
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
});

/** The highlight marks. Feed them with `setHighlights` effects. */
export function playbackHighlights(): Extension {
  return [
    highlightField,
    EditorView.theme({
      '.cm-strudel-playing': {
        outline: '1.5px solid var(--primary)',
        outlineOffset: '-1px',
        borderRadius: '2px',
        backgroundColor: 'color-mix(in srgb, var(--primary) 14%, transparent)',
      },
    }),
  ];
}
