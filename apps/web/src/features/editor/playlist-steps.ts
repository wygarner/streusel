import { syntaxTree } from '@codemirror/language';
import {
  ChangeSet,
  EditorSelection,
  EditorState,
  Prec,
  StateEffect,
  StateField,
  type ChangeSpec,
  type Extension,
  type Range as DecoRange,
  type Transaction,
  type TransactionSpec,
} from '@codemirror/state';
import {
  Decoration,
  EditorView,
  keymap,
  showTooltip,
  ViewPlugin,
  type DecorationSet,
  type Tooltip,
  type ViewUpdate,
} from '@codemirror/view';
import { diff } from './lane-card-editor';
import { laneClips, laneEntry, statementAt, type Clip } from './lane-targets';
import { playlistField, type PlaylistSection, type Row } from './playlist-section';

/**
 * Editing playlist lanes by bar (2026-12-03, operator). A lane row is a string of steps separated by
 * single spaces, each `-` or one of the lane's clip keys (one letter). The editor keeps it that way:
 *
 * - typing a key or `-` sets the bar right of the cursor and moves on to the next bar; typing after
 *   the last bar extends every row; Backspace and Delete put a rest back; ←/→ move by bar;
 * - a clip with a known length (`arrange([10, a], [7, b])` is 17 bars) fills that many bars at once,
 *   and a run of another length is flagged;
 * - any other user edit that would leave a valid row invalid is refused.
 *
 * Reads the syntax tree only; nothing is evaluated. Each edit is one undo step.
 */

const REST = '-';
const KEY = /^[A-Za-z]$/;
/** The user events of edits made here: the filter lets them through. */
export const STEP_EVENT = 'input.steps';

// ── What each lane may play ─────────────────────────────────────────────────────────────────────────

export interface LaneSpec {
  /** Each clip key and its length in bars (1 unless the clip declares more). Null: not listable. */
  keys: Map<string, number> | null;
  /** Clip names by key, for messages. */
  names: Map<string, string>;
}

type Node = ReturnType<ReturnType<typeof syntaxTree>['resolveInner']>;

/** The expression a clip makes: a function's returned value, a const's initialiser, an inline value. */
function clipExpression(state: EditorState, clip: Clip): Node | null {
  let node: Node | null;
  if (clip.name) {
    const statement = statementAt(state, clip.target);
    if (!statement) return null;
    if (statement.name === 'FunctionDeclaration') {
      const ret = statement.getChild('Block')?.getChild('ReturnStatement');
      node = ret?.firstChild?.nextSibling ?? null;
    } else {
      node = statement.getChild('Equals')?.nextSibling ?? null;
    }
  } else {
    node = syntaxTree(state).resolveInner(clip.value.from, 1);
    while (node.parent && node.parent.from === clip.value.from && node.parent.to === clip.value.to)
      node = node.parent;
  }
  // `() => expr` and `() => { return expr }`
  if (node?.name === 'ArrowFunction' || node?.name === 'FunctionExpression') {
    const body = node.lastChild;
    node =
      body?.name === 'Block'
        ? (body.getChild('ReturnStatement')?.firstChild?.nextSibling ?? null)
        : (body ?? null);
  }
  return node;
}

/** A clip's length in bars from `arrange([n, …], …)` at the root of its expression, else null. */
export function clipBars(state: EditorState, clip: Clip): number | null {
  let node = clipExpression(state, clip);
  // Down the method chain to its first call: `arrange(…).lpf(…).gain(…)`.
  while (node) {
    if (node.name === 'ParenthesizedExpression') node = node.firstChild?.nextSibling ?? null;
    else if (node.name === 'CallExpression' && node.firstChild?.name === 'MemberExpression')
      node = node.firstChild.firstChild;
    else break;
  }
  if (node?.name !== 'CallExpression') return null;
  const callee = node.firstChild;
  if (callee?.name !== 'VariableName' || state.sliceDoc(callee.from, callee.to) !== 'arrange')
    return null;
  const args = node.getChild('ArgList');
  if (!args) return null;
  let total = 0;
  for (let a = args.firstChild; a; a = a.nextSibling) {
    if (a.name === '(' || a.name === ')' || a.name === ',') continue;
    if (a.name !== 'ArrayExpression') return null;
    const first = a.firstChild?.nextSibling;
    if (first?.name !== 'Number') return null;
    const n = Number(state.sliceDoc(first.from, first.to));
    if (!Number.isInteger(n) || n < 1) return null;
    total += n;
  }
  return total > 0 ? total : null;
}

export function laneSpec(state: EditorState, lane: string): LaneSpec {
  const entry = laneEntry(state, lane);
  const clips = entry && laneClips(state, entry);
  if (!clips) return { keys: null, names: new Map() };
  const keys = new Map<string, number>();
  const names = new Map<string, string>();
  for (const clip of clips) {
    if (!KEY.test(clip.key)) continue;
    keys.set(clip.key, clipBars(state, clip) ?? 1);
    names.set(clip.key, clip.name ?? clip.key);
  }
  return { keys, names };
}

/** Whether a lane row's text follows the rule: `-` or the lane's keys, single spaces between. */
export function validLane(text: string, spec: LaneSpec): boolean {
  if (text === '') return true;
  return text
    .split(' ')
    .every((s) => s === REST || (KEY.test(s) && (!spec.keys || spec.keys.has(s))));
}

// ── Bar edits ──────────────────────────────────────────────────────────────────────────────────────

/** The bar right of `pos` in a row (the one typing would set), or the row's length past its end. */
export function barAt(row: Row, pos: number): number {
  const i = row.steps.findIndex((s) => s.to > pos);
  return i < 0 ? row.steps.length : i;
}

/**
 * Sets `steps` from bar `at` of lane `key`. Every row is padded with rests when the song gets longer.
 * The cursor goes to the start of bar `cursor` of that row (its end when past the last bar).
 */
export function setBars(
  state: EditorState,
  section: PlaylistSection,
  key: string,
  at: number,
  steps: string[],
  cursor: number,
): TransactionSpec | null {
  const target = section.rows.find((r) => r.key === key);
  if (!target) return null;
  const total = Math.max(section.bars, at + steps.length);
  const specs: ChangeSpec[] = [];
  const texts = new Map<Row, string[]>();
  for (const row of section.rows) {
    const cur = row.steps.map((s) => s.text);
    if (row === target) {
      while (cur.length < at) cur.push(REST);
      cur.splice(at, steps.length, ...steps);
    }
    if (total > section.bars) while (cur.length < total) cur.push(REST);
    texts.set(row, cur);
    const before = state.sliceDoc(row.content.from, row.content.to);
    const after = cur.join(' ');
    if (before === after) continue;
    const d = diff(before, after);
    specs.push({ from: row.content.from + d.from, to: row.content.from + d.to, insert: d.insert });
  }
  if (!specs.length && cursor === barAt(target, state.selection.main.head)) return null;
  const changes = ChangeSet.of(specs, state.doc.length);
  const cur = texts.get(target)!;
  const start = changes.mapPos(target.content.from, -1);
  const offset =
    cursor >= cur.length
      ? cur.join(' ').length
      : cur.slice(0, cursor).reduce((n, s) => n + s.length + 1, 0);
  return {
    changes,
    selection: EditorSelection.cursor(start + offset),
    userEvent: STEP_EVENT,
    scrollIntoView: true,
  };
}

/** Adds `n` rest bars to every row (the header's + bars). */
export function appendBars(state: EditorState, section: PlaylistSection, n: number) {
  const lane = section.lanes[0];
  if (!lane) return null;
  const spec = setBars(
    state,
    section,
    lane.key,
    section.bars,
    Array<string>(n).fill(REST),
    barAt(lane, state.selection.main.head),
  );
  return spec && { ...spec, selection: state.selection, scrollIntoView: false };
}

/** The lane row whose string holds `pos` (between its quotes), if it can be edited by bar. */
function laneRowAt(section: PlaylistSection, pos: number): Row | null {
  if (!section.editable) return null;
  return section.lanes.find((r) => pos >= r.content.from && pos <= r.content.to) ?? null;
}

/** The last bar starting before `to` in a row (a selection's last bar), or -1. */
function lastBarBefore(row: Row, to: number): number {
  for (let i = row.steps.length - 1; i >= 0; i--) if (row.steps[i]!.from < to) return i;
  return -1;
}

/** The bars a selection covers in `row`, first and last. */
function selectedBars(row: Row, from: number, to: number): [number, number] {
  const first = barAt(row, from);
  const last = Math.max(first, lastBarBefore(row, to));
  return [first, Math.min(last, Math.max(0, row.steps.length - 1))];
}

// ── Notices (refused keys) ─────────────────────────────────────────────────────────────────────────

const setNotice = StateEffect.define<{ pos: number; text: string } | null>();
const noticeField = StateField.define<{ pos: number; text: string } | null>({
  create: () => null,
  update(value, tr) {
    for (const e of tr.effects) if (e.is(setNotice)) return e.value;
    return tr.docChanged || tr.selection ? null : value;
  },
  provide: (f) =>
    showTooltip.from(f, (n): Tooltip | null =>
      n
        ? {
            pos: n.pos,
            above: true,
            create: () => {
              const dom = document.createElement('div');
              dom.className = 'cm-playlistNotice';
              dom.setAttribute('role', 'status');
              dom.textContent = n.text;
              return { dom };
            },
          }
        : null,
    ),
});

function keysText(spec: LaneSpec) {
  const keys = [...(spec.keys?.keys() ?? [])];
  return keys.length
    ? keys.map((k) => `${k} (${spec.names.get(k) ?? k})`).join(', ')
    : 'no clips yet';
}

// ── Typing ─────────────────────────────────────────────────────────────────────────────────────────

/** A key typed in a lane: sets bars instead of inserting text. True when handled (or refused). */
function typeStep(view: EditorView, from: number, to: number, text: string): boolean {
  const { state } = view;
  const section = state.field(playlistField, false);
  if (!section) return false;
  const sel = state.selection.main;
  const row = laneRowAt(section, from);
  if (!row || laneRowAt(section, to) !== row) return false;
  const spec = laneSpec(state, row.key);
  if (text !== REST && !(KEY.test(text) && (!spec.keys || spec.keys.has(text)))) {
    // Spaces, brackets, operators, unknown keys: nothing changes. Say why for a letter.
    if (KEY.test(text))
      view.dispatch({
        effects: setNotice.of({
          pos: sel.head,
          text: `“${text}” isn’t a clip in ${row.key}. It plays ${keysText(spec)}.`,
        }),
      });
    return true;
  }
  let edit: TransactionSpec | null;
  if (!sel.empty) {
    // A selection of bars: each one gets the key.
    const [first, last] = selectedBars(row, sel.from, sel.to);
    edit = setBars(state, section, row.key, first, Array(last - first + 1).fill(text), last + 1);
  } else {
    const at = barAt(row, sel.head);
    // A clip with a length fills its run.
    const n = text === REST ? 1 : (spec.keys?.get(text) ?? 1);
    edit = setBars(state, section, row.key, at, Array(n).fill(text), at + n);
  }
  if (edit) view.dispatch(edit);
  return true;
}

/** Backspace (`dir` -1) or Delete (1) in a lane: rests, not deleted characters. */
function clearStep(dir: -1 | 1) {
  return (view: EditorView): boolean => {
    const { state } = view;
    const section = state.field(playlistField, false);
    const sel = state.selection.main;
    const row = section && laneRowAt(section, sel.head);
    if (!section || !row || laneRowAt(section, sel.anchor) !== row) return false;
    if (!row.steps.length) return true;
    let edit: TransactionSpec | null;
    if (!sel.empty) {
      const [first, last] = selectedBars(row, sel.from, sel.to);
      edit = setBars(state, section, row.key, first, Array(last - first + 1).fill(REST), first);
    } else {
      const at = barAt(row, sel.head) + (dir < 0 ? -1 : 0);
      if (at < 0 || at >= row.steps.length) return true;
      edit = setBars(state, section, row.key, at, [REST], dir < 0 ? at : at + 1);
    }
    if (edit) view.dispatch({ ...edit, userEvent: dir < 0 ? 'delete.backward' : 'delete.forward' });
    return true;
  };
}

/** ←/→ in a lane: from bar to bar, to the end after the last. */
function moveBar(dir: -1 | 1, extend: boolean) {
  return (view: EditorView): boolean => {
    const { state } = view;
    const section = state.field(playlistField, false);
    const sel = state.selection.main;
    const row = section && laneRowAt(section, sel.head);
    if (!row) return false;
    const at = barAt(row, sel.head);
    const onStart = row.steps[at]?.from === sel.head;
    const next = dir > 0 ? (onStart || at >= row.steps.length ? at + 1 : at) : at - 1;
    if (next < 0) return false; // Into the lane name: ordinary movement.
    const pos = next >= row.steps.length ? row.content.to : row.steps[next]!.from;
    if (dir > 0 && sel.head >= row.content.to) return false;
    view.dispatch({
      selection: extend ? EditorSelection.range(sel.anchor, pos) : EditorSelection.cursor(pos),
      scrollIntoView: true,
      userEvent: 'select',
    });
    return true;
  };
}

// ── The rule for every other edit ──────────────────────────────────────────────────────────────────

/**
 * Whether a change edits a row's key (`kick`, `section`), one of its quotes or the comma after it.
 * Removing the whole row, `key: "…",` with its comma, doesn't count.
 */
export function touchesFrame(tr: Transaction, row: Row): boolean {
  const open = row.str.from;
  const close = row.str.to - 1;
  const comma = tr.startState.sliceDoc(row.str.to, row.str.to + 1) === ',' ? row.str.to : null;
  const end = comma === null ? row.prop.to : comma + 1;
  let hit = false;
  tr.changes.iterChanges((fromA, toA) => {
    if (fromA <= row.prop.from && toA >= end) return;
    const overlaps = (from: number, to: number) =>
      fromA === toA ? fromA > from && fromA < to : fromA < to && toA > from;
    // Inside or against the key: typing at either end of it would rename it.
    const key =
      fromA === toA
        ? fromA >= row.keyRange.from && fromA <= row.keyRange.to
        : overlaps(row.keyRange.from, row.keyRange.to);
    // The comma, and the place between the closing quote and it.
    const atComma =
      comma !== null && (fromA === toA ? fromA === comma : overlaps(comma, comma + 1));
    if (key || atComma || overlaps(open, open + 1) || overlaps(close, close + 1)) hit = true;
  });
  return hit;
}

/** Refuses user edits that would make a valid lane row invalid. Rows already invalid stay editable. */
const keepLanesValid = EditorState.transactionFilter.of((tr: Transaction) => {
  if (!tr.docChanged || tr.isUserEvent(STEP_EVENT)) return tr;
  if (!(tr.isUserEvent('input') || tr.isUserEvent('delete') || tr.isUserEvent('move'))) return tr;
  const section = tr.startState.field(playlistField, false);
  if (!section) return tr;
  // Keys and quotes are fixed (2026-12-04, operator): only a whole row may be removed around them.
  if (section.rows.some((row) => touchesFrame(tr, row))) return [];
  if (!section.editable) return tr;
  for (const row of section.lanes) {
    let touched = false;
    let removed = false;
    tr.changes.iterChangedRanges((fromA, toA) => {
      if (toA < row.str.from || fromA > row.str.to) return;
      if (fromA <= row.str.from && toA >= row.str.to) removed = true;
      else touched = true;
    });
    if (!touched || removed) continue;
    const spec = laneSpec(tr.startState, row.key);
    const before = tr.startState.sliceDoc(row.content.from, row.content.to);
    if (!validLane(before, spec)) continue;
    const from = tr.changes.mapPos(row.str.from, 1);
    const to = tr.changes.mapPos(row.str.to, -1);
    const quote = tr.startState.sliceDoc(row.str.from, row.str.from + 1);
    const str = tr.newDoc.sliceString(from, to);
    const ok =
      str.length >= 2 &&
      str[0] === quote &&
      str[str.length - 1] === quote &&
      validLane(str.slice(1, -1), spec);
    if (!ok) return [];
  }
  return tr;
});

// ── Marks: steps that break the rule, runs of the wrong length ─────────────────────────────────────

const badStep = (title: string) =>
  Decoration.mark({ class: 'cm-playlistBadStep', attributes: { title } });
const badRun = (title: string) =>
  Decoration.mark({ class: 'cm-playlistBadRun', attributes: { title } });

export function laneMarks(state: EditorState): DecorationSet {
  const section = state.field(playlistField, false);
  if (!section?.editable) return Decoration.none;
  const out: DecoRange<Decoration>[] = [];
  for (const row of section.lanes) {
    const spec = laneSpec(state, row.key);
    const steps = row.steps;
    for (let i = 0; i < steps.length;) {
      const step = steps[i]!;
      if (
        step.text !== REST &&
        !(KEY.test(step.text) && (!spec.keys || spec.keys.has(step.text)))
      ) {
        out.push(
          badStep(
            KEY.test(step.text)
              ? `“${step.text}” isn’t a clip in ${row.key}`
              : 'A bar is one clip letter or “-”',
          ).range(step.from, step.to),
        );
        i++;
        continue;
      }
      let j = i;
      while (j + 1 < steps.length && steps[j + 1]!.text === step.text) j++;
      const len = spec.keys?.get(step.text) ?? 1;
      const run = j - i + 1;
      if (step.text !== REST && len > 1 && run % len !== 0)
        out.push(
          badRun(
            `${spec.names.get(step.text) ?? step.text} is ${len} bars; this run is ${run}`,
          ).range(step.from, steps[j]!.to),
        );
      i = j + 1;
    }
  }
  return Decoration.set(out, true);
}

const marksField = StateField.define<DecorationSet>({
  create: laneMarks,
  update(value, tr) {
    const before = tr.startState.field(playlistField, false);
    const after = tr.state.field(playlistField, false);
    return tr.docChanged || before !== after ? laneMarks(tr.state) : value;
  },
  provide: (f) => EditorView.decorations.from(f),
});

// ── The number of bars selected ────────────────────────────────────────────────────────────────────

/** "4 bars · 5–8" while the selection covers steps of playlist rows. */
export function selectionBars(state: EditorState): { pos: number; text: string } | null {
  const section = state.field(playlistField, false);
  const sel = state.selection.main;
  if (!section || sel.empty) return null;
  const rowAt = (pos: number) =>
    section.rows.find((r) => pos >= r.content.from && pos <= r.content.to) ?? null;
  const a = rowAt(sel.from);
  const b = rowAt(sel.to);
  if (!a || !b) return null;
  const first = barAt(a, sel.from);
  const last = Math.max(first, lastBarBefore(b, sel.to));
  if (first >= Math.max(a.steps.length, 1)) return null;
  const count = last - first + 1;
  return {
    pos: sel.head,
    text: `${count} ${count === 1 ? 'bar' : 'bars'} · ${count === 1 ? first + 1 : `${first + 1}–${last + 1}`}`,
  };
}

const selectionField = StateField.define<{ pos: number; text: string } | null>({
  create: selectionBars,
  update: (value, tr) => (tr.selection || tr.docChanged ? selectionBars(tr.state) : value),
  provide: (f) =>
    showTooltip.from(f, (s): Tooltip | null =>
      s
        ? {
            pos: s.pos,
            above: true,
            create: () => {
              const dom = document.createElement('div');
              dom.className = 'cm-playlistSelectionBars';
              dom.textContent = s.text;
              return { dom };
            },
          }
        : null,
    ),
});

// ── The cursor's bar number in the header ──────────────────────────────────────────────────────────

/** The bar the cursor is on in a playlist row, or null. */
export function cursorBar(state: EditorState): number | null {
  const section = state.field(playlistField, false);
  if (!section) return null;
  const head = state.selection.main.head;
  const row = section.rows.find((r) => head >= r.content.from && head <= r.content.to);
  if (!row) return null;
  const at = barAt(row, head);
  return at < section.bars ? at : null;
}

class CursorBarPlugin {
  constructor(readonly view: EditorView) {
    this.mark();
  }
  update(u: ViewUpdate) {
    if (u.selectionSet || u.docChanged || u.viewportChanged) this.mark();
  }
  docViewUpdate() {
    this.mark();
  }
  mark() {
    const bar = cursorBar(this.view.state);
    for (const el of this.view.contentDOM.querySelectorAll<HTMLElement>('.cm-playlistHeader-bar'))
      el.classList.toggle('cm-playlistBarCursor', el.dataset.bar === String(bar));
  }
}

// ── Extension ──────────────────────────────────────────────────────────────────────────────────────

export function playlistSteps(): Extension {
  return [
    keepLanesValid,
    marksField,
    noticeField,
    selectionField,
    ViewPlugin.fromClass(CursorBarPlugin),
    Prec.highest(
      EditorView.inputHandler.of((view, from, to, text) =>
        text.length === 1 ? typeStep(view, from, to, text) : false,
      ),
    ),
    Prec.highest(
      keymap.of([
        { key: 'Backspace', run: clearStep(-1) },
        { key: 'Delete', run: clearStep(1) },
        { key: 'ArrowRight', run: moveBar(1, false), shift: moveBar(1, true) },
        { key: 'ArrowLeft', run: moveBar(-1, false), shift: moveBar(-1, true) },
      ]),
    ),
    EditorView.theme({
      '.cm-playlistBadStep': {
        textDecoration: 'underline wavy var(--destructive)',
        textUnderlineOffset: '3px',
      },
      '.cm-playlistBadRun': {
        textDecoration: 'underline wavy var(--playlist-warning)',
        textUnderlineOffset: '3px',
      },
      '.cm-playlistHeader-bar.cm-playlistBarCursor': {
        fontWeight: '700',
        color: 'var(--playlist-cursor-bar)',
      },
      '.cm-tooltip.cm-playlistNotice, .cm-tooltip.cm-playlistSelectionBars': {
        padding: '1px 6px',
        fontSize: '11px',
        fontFamily: 'system-ui, sans-serif',
        border: '1px solid var(--border)',
        borderRadius: '4px',
        backgroundColor: 'var(--card)',
        color: 'var(--foreground)',
      },
    }),
  ];
}
