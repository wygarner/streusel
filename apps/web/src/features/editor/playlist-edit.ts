import type { ChangeSpec, EditorState, TransactionSpec } from '@codemirror/state';
import type { PlaylistSection, Row } from './playlist-section';

/**
 * The playlist section's edits (#221, spec §4–§5), as pure functions of the editor state. Each returns
 * one transaction: one undo step. Nothing is evaluated.
 */

/** Copied bars: each row's steps for those bars, by row key (lanes and `section`). */
export interface CopiedBars {
  bars: number;
  rows: Map<string, string[]>;
}

const REST = '-';

/** Copies bars `from` to `to` (inclusive) of every row. Rows shorter than the range give rests. */
export function copyBars(section: PlaylistSection, from: number, to: number): CopiedBars {
  const rows = new Map<string, string[]>();
  for (const row of section.rows) {
    const steps: string[] = [];
    for (let i = from; i <= to; i++) steps.push(row.steps[i]?.text ?? REST);
    rows.set(row.key, steps);
  }
  return { bars: to - from + 1, rows };
}

/** Where a row's text ends: after its last step, or at the start of an empty row. */
const rowEnd = (row: Row) => row.steps[row.steps.length - 1]?.to ?? row.content.from;

/**
 * Inserts copied bars before bar `at` (0-based; `section.bars` appends) in every row. Rows shorter
 * than `at` are padded with rests first; lanes missing from the copy get rests; copied lanes that no
 * longer exist are dropped. Later bars move right.
 */
export function insertBars(
  section: PlaylistSection,
  at: number,
  copied: CopiedBars,
): TransactionSpec {
  const changes: ChangeSpec[] = [];
  for (const row of section.rows) {
    const pasted = copied.rows.get(row.key) ?? Array<string>(copied.bars).fill(REST);
    const n = row.steps.length;
    if (at < n) {
      changes.push({ from: row.steps[at]!.from, insert: `${pasted.join(' ')} ` });
      continue;
    }
    const steps = [...Array<string>(at - n).fill(REST), ...pasted];
    changes.push({ from: rowEnd(row), insert: (n > 0 ? ' ' : '') + steps.join(' ') });
  }
  return { changes, userEvent: 'input.paste.bars', scrollIntoView: false };
}

// ── Add lane ─────────────────────────────────────────────────────────────────────────────────────

export const LANE_COLOURS = ['orange', 'blue', 'green', 'purple', 'red', 'cyan', 'yellow', 'pink'];
const FALLBACK_COLOUR = 'gray';

const RESERVED = new Set(
  (
    'section break case catch class const continue debugger default delete do else enum export ' +
    'extends false finally for function if import in instanceof new null return super switch this ' +
    'throw true try typeof var void while with yield let static implements interface package ' +
    'private protected public await arguments eval undefined NaN Infinity'
  ).split(' '),
);

/** Why `name` can't be a new lane, or null when it can. Messages are fixed strings. */
export function validateLaneName(section: PlaylistSection, name: string): string | null {
  if (!name) return 'Enter a lane name.';
  if (!/^[a-z][A-Za-z0-9]*$/.test(name))
    return 'Use lowerCamelCase: a lowercase letter, then letters or digits.';
  if (RESERVED.has(name)) return 'That name is reserved.';
  if (
    section.table.entries.some((e) => e.name === name) ||
    section.rows.some((r) => r.key === name)
  )
    return 'There is already a lane with that name.';
  return null;
}

/** The first palette colour the lanes table doesn't use yet. */
export function nextLaneColour(section: PlaylistSection): string {
  const used = new Set(section.table.entries.map((e) => e.color));
  return LANE_COLOURS.find((c) => !used.has(c)) ?? FALLBACK_COLOUR;
}

/** A comma after `pos` (spaces allowed between), or the change that adds one at `pos`. */
function commaAfter(state: EditorState, pos: number): ChangeSpec[] {
  const rest = state.sliceDoc(pos, state.doc.lineAt(pos).to);
  return /^\s*,/.test(rest) ? [] : [{ from: pos, insert: ',' }];
}

/**
 * Adds lane `name`: a row of rests (one per bar) after `afterLane`'s row, or after the last row, and
 * an entry `name: { color, clips: {} }` after `afterLane`'s lanes-table entry, or after the last one.
 * The cursor goes to the new row's first step. Call `validateLaneName` first.
 */
export function addLane(
  state: EditorState,
  section: PlaylistSection,
  name: string,
  afterLane?: string,
): TransactionSpec {
  const { doc } = state;
  const changes: ChangeSpec[] = [];

  // The playlist row, laid out like its neighbour: same indent, string at the same column.
  const anchor =
    section.rows.find((r) => r.key === afterLane) ?? section.rows[section.rows.length - 1]!;
  const rowLine = doc.lineAt(anchor.prop.to);
  const indent = /^\s*/.exec(doc.lineAt(anchor.prop.from).text)![0];
  const quoteColumn = anchor.str.from - doc.lineAt(anchor.prop.from).from;
  const head = `${indent}${name}:`;
  const quote = doc.sliceString(anchor.str.from, anchor.str.from + 1);
  const rests = Array<string>(section.bars).fill(REST).join(' ');
  const row = `${head}${' '.repeat(Math.max(1, quoteColumn - head.length))}${quote}${rests}${quote},`;
  changes.push(...commaAfter(state, anchor.prop.to));
  changes.push({ from: rowLine.to, insert: `\n${row}` });
  // In the inserted text: the newline, the key and padding, the opening quote.
  const firstStep = 1 + head.length + Math.max(1, quoteColumn - head.length) + 1;

  // The lanes-table entry, laid out like its neighbour.
  const entries = section.table.entries;
  const entry = entries.find((e) => e.name === afterLane) ?? entries[entries.length - 1]!;
  const entryFirst = doc.lineAt(entry.prop.from);
  const entryLast = doc.lineAt(entry.prop.to);
  const entryIndent = /^\s*/.exec(entryFirst.text)![0];
  const brace = entryFirst.text.indexOf('{', entryIndent.length + entry.name.length);
  const entryHead = `${entryIndent}${name}:`;
  const pad = Math.max(1, (brace > 0 ? brace : entryHead.length + 1) - entryHead.length);
  const line = `${entryHead}${' '.repeat(pad)}{ color: '${nextLaneColour(section)}', clips: {} },`;
  changes.push(...commaAfter(state, entry.prop.to));
  changes.push({ from: entryLast.to, insert: `\n${line}` });

  const set = state.changes(changes);
  // The new row is the line after the anchor row's (a comma may have been added to that line).
  const next = set.apply(doc);
  const newRow = next.line(next.lineAt(set.mapPos(rowLine.from, -1)).number + 1);
  return {
    changes: set,
    selection: { anchor: newRow.from + firstStep - 1 },
    userEvent: 'input.lane',
    scrollIntoView: true,
  };
}
