import type { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import {
  addLane,
  copyBars,
  insertBars,
  LANE_COLOURS,
  nextLaneColour,
  validateLaneName,
} from './playlist-edit';
import { playlistSection } from './playlist-section';
import { PLAYLIST_DOC, stateOf } from './playlist-section.fixture';

const section = (s: EditorState) => playlistSection(s)!;
const apply = (s: EditorState, spec: Parameters<EditorState['update']>[0]) => s.update(spec).state;
const row = (s: EditorState, key: string) =>
  section(s)
    .rows.find((r) => r.key === key)!
    .steps.map((x) => x.text)
    .join(' ');

describe('copyBars', () => {
  it('copies every row for the range, padding short rows with rests', () => {
    const p = section(stateOf(PLAYLIST_DOC));
    const c = copyBars(p, 3, 5);
    expect(c.bars).toBe(3);
    expect(c.rows.get('section')).toEqual(['-', 'verse', '-']);
    expect(c.rows.get('bass')).toEqual(['i', '[i i]', 'i']);
    expect(c.rows.get('fills')).toEqual(['t', '-', '-']);
  });
});

describe('insertBars', () => {
  it('inserts before a bar in every row, moving later bars right', () => {
    const s = stateOf(PLAYLIST_DOC);
    const c = copyBars(section(s), 4, 5);
    const t = s.update(insertBars(section(s), 2, c));
    expect(t.isUserEvent('input.paste')).toBe(true);
    const next = stateOf(t.state.doc.toString());
    expect(row(next, 'section')).toBe('intro - verse - - - verse - - -');
    expect(row(next, 'kick')).toBe('x x x x x x x x x x');
    expect(row(next, 'bass')).toBe('- - [i i] i i i [i i] i <i j> i');
    // fills had 4 bars: bars 4–5 were rests; it now has 6.
    expect(row(next, 'fills')).toBe('- - - - s t');
    expect(section(next).bars).toBe(10);
  });

  it('appends at the end, padding rows shorter than the playlist first', () => {
    const s = stateOf(PLAYLIST_DOC);
    const c = copyBars(section(s), 0, 1);
    const next = stateOf(apply(s, insertBars(section(s), 8, c)).doc.toString());
    expect(row(next, 'fills')).toBe('- - s t - - - - - -');
    expect(row(next, 'kick')).toBe('x x x x x x x x x x');
    expect(row(next, 'section')).toBe('intro - - - verse - - - intro -');
    const counts = section(next).rows.map((r) => r.steps.length);
    expect(new Set(counts)).toEqual(new Set([10]));
  });

  it('gives missing lanes rests and drops lanes that no longer exist', () => {
    const s = stateOf(PLAYLIST_DOC);
    const c = copyBars(section(s), 0, 0);
    c.rows.delete('kick');
    c.rows.set('ghost', ['g']);
    const next = stateOf(apply(s, insertBars(section(s), 0, c)).doc.toString());
    expect(row(next, 'kick')).toBe('- x x x x x x x x');
    expect(next.doc.toString()).not.toContain('g ');
  });

  it('is one transaction: one undo step', () => {
    const s = stateOf(PLAYLIST_DOC);
    const spec = insertBars(section(s), 1, copyBars(section(s), 0, 0));
    expect(Array.isArray(spec.changes)).toBe(true);
    expect(s.update(spec).changes.empty).toBe(false);
  });

  it('pastes into an empty row without a leading space', () => {
    const s = stateOf(PLAYLIST_DOC.replace('"- - s t"', '""'));
    const next = apply(s, insertBars(section(s), 0, copyBars(section(s), 0, 1)));
    expect(next.doc.toString()).toContain('fills:   "- -",');
  });
});

describe('validateLaneName', () => {
  const p = () => section(stateOf(PLAYLIST_DOC));
  it('accepts a new lowerCamelCase name', () => {
    expect(validateLaneName(p(), 'leadSynth')).toBeNull();
  });
  it('rejects empty, invalid, reserved and duplicate names', () => {
    expect(validateLaneName(p(), '')).toMatch(/Enter/);
    expect(validateLaneName(p(), 'Lead')).toMatch(/lowerCamelCase/);
    expect(validateLaneName(p(), 'lead-2')).toMatch(/lowerCamelCase/);
    expect(validateLaneName(p(), 'section')).toMatch(/reserved/);
    expect(validateLaneName(p(), 'const')).toMatch(/reserved/);
    expect(validateLaneName(p(), 'bass')).toMatch(/already/);
  });
});

describe('addLane', () => {
  it('adds a row of rests after the last row and a lanes entry, in one change', () => {
    const s = stateOf(PLAYLIST_DOC);
    const tr = s.update(addLane(s, section(s), 'pad'));
    const doc = tr.state.doc.toString();
    expect(doc).toContain('  fills:   "- - s t",\n  pad:     "- - - - - - - -",\n}');
    expect(doc).toContain(
      "  fills: { color: 'orange', clips: { s: snareBuild, t: tomFill } },\n  pad:   { color: 'green', clips: {} },\n}",
    );
    // The cursor is on the new row's first step.
    const head = tr.state.selection.main.head;
    expect(tr.state.sliceDoc(head - 1, head + 3)).toBe('"- -');
    const next = stateOf(doc);
    expect(section(next).lanes.map((r) => r.key)).toEqual(['kick', 'bass', 'fills', 'pad']);
    expect(row(next, 'pad').split(' ')).toHaveLength(8);
  });

  it('adds after a given lane', () => {
    const s = stateOf(PLAYLIST_DOC);
    const doc = apply(s, addLane(s, section(s), 'pad', 'kick')).doc.toString();
    expect(doc).toContain('  kick:    "x x x x x x x x",\n  pad:     "- - - - - - - -",\n  bass:');
    expect(doc).toContain(
      "clips: { x: kick } },\n  pad:   { color: 'green', clips: {} },\n  bass:",
    );
  });

  it('adds missing trailing commas', () => {
    const s = stateOf(
      PLAYLIST_DOC.replace('"- - s t",', '"- - s t"').replace('tomFill } },\n}', 'tomFill } }\n}'),
    );
    const doc = apply(s, addLane(s, section(s), 'pad')).doc.toString();
    expect(doc).toContain('"- - s t",\n  pad:');
    expect(doc).toContain('tomFill } },\n  pad:');
    expect(section(stateOf(doc)).lanes).toHaveLength(4);
  });

  it('picks the next unused colour, then gray', () => {
    const p = section(stateOf(PLAYLIST_DOC));
    expect(nextLaneColour(p)).toBe('green');
    const all = {
      ...p,
      table: {
        ...p.table,
        entries: LANE_COLOURS.map((c) => ({ name: c, prop: { from: 0, to: 0 }, color: c })),
      },
    };
    expect(nextLaneColour(all)).toBe('gray');
  });
});
