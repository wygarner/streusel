import { javascript } from '@codemirror/lang-javascript';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView, runScopeHandlers } from '@codemirror/view';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BAR_SELECTED,
  barsField,
  clearCopiedBars,
  copySelectedBars,
  hasCopiedBars,
  pasteBarsAt,
  playlistBars,
  setBars,
} from './playlist-bars';
import { PLAYLIST_DOC } from './playlist-section.fixture';
import { playlistField } from './playlist-section';
import { ZEBRA } from './playlist-scroll';

function viewOf(doc = PLAYLIST_DOC) {
  const handlers = { openMenu: vi.fn(), addLane: vi.fn() };
  const state = EditorState.create({
    doc,
    extensions: [javascript(), playlistField, playlistBars(handlers)],
  });
  ensureSyntaxTree(state, state.doc.length, 5000);
  const view = new EditorView({ state, parent: document.body });
  view.dispatch({}); // picks up the full parse
  return { view, handlers };
}
const key = (view: EditorView, k: string, mod = false) =>
  runScopeHandlers(
    view,
    new KeyboardEvent('keydown', { key: k, ctrlKey: mod, metaKey: false }),
    'editor',
  );
const rowText = (view: EditorView, lane: string) =>
  view.state
    .field(playlistField)!
    .rows.find((r) => r.key === lane)!
    .steps.map((s) => s.text)
    .join(' ');

afterEach(() => {
  clearCopiedBars();
  document.body.innerHTML = '';
});

describe('bar selection', () => {
  it('copies and paste-inserts the selected bars, selecting the pasted ones', () => {
    const { view } = viewOf();
    view.dispatch({ effects: setBars.of({ from: 2, to: 3, anchor: 2 }) });
    expect(copySelectedBars(view)).toBe(true);
    expect(hasCopiedBars()).toBe(true);
    expect(pasteBarsAt(view, 0)).toBe(true);
    view.dispatch({}); // reparse
    expect(rowText(view, 'bass')).toBe('i i - - i i [i i] i <i j> i');
    expect(view.state.field(barsField)).toEqual({ from: 0, to: 1, anchor: 0 });
  });

  it('is cleared by any edit or caret move, and kept by other transactions', () => {
    const { view } = viewOf();
    const select = () => view.dispatch({ effects: setBars.of({ from: 1, to: 1, anchor: 1 }) });
    select();
    view.dispatch({}); // e.g. playback highlights: no edit, no caret move
    expect(view.state.field(barsField)).not.toBeNull();
    const kick = view.state.field(playlistField)!.rows[1]!;
    // An edit that keeps the number of bars still ends bar mode.
    view.dispatch({ changes: { from: kick.steps[0]!.from, to: kick.steps[0]!.to, insert: 'y' } });
    expect(view.state.field(barsField)).toBeNull();
    select();
    view.dispatch({ selection: { anchor: 0 } });
    expect(view.state.field(barsField)).toBeNull();
  });
});

describe('keys', () => {
  it('Mod-c and Mod-v fall through to text copy and paste when no bars are selected', () => {
    const { view } = viewOf();
    expect(key(view, 'c', true)).toBe(false);
    expect(key(view, 'v', true)).toBe(false);
    expect(hasCopiedBars()).toBe(false);
  });

  it('Mod-c copies selected bars, Mod-v pastes them before the selection, Escape clears', () => {
    const { view } = viewOf();
    view.dispatch({ effects: setBars.of({ from: 0, to: 0, anchor: 0 }) });
    expect(key(view, 'c', true)).toBe(true);
    expect(hasCopiedBars()).toBe(true);
    const before = view.state.doc.length;
    expect(key(view, 'v', true)).toBe(true);
    expect(view.state.doc.length).toBeGreaterThan(before);
    expect(key(view, 'Escape')).toBe(true);
    expect(view.state.field(barsField)).toBeNull();
    expect(key(view, 'Escape')).toBe(false);
  });

  it('does not paste into rows with ${…}', () => {
    const { view } = viewOf(PLAYLIST_DOC.replace('"- - s t"', '`- - ${fill} t`'));
    view.dispatch({ effects: setBars.of({ from: 0, to: 0, anchor: 0 }) });
    expect(copySelectedBars(view)).toBe(false);
    expect(pasteBarsAt(view, 0)).toBe(false);
  });
});

// Same method as highlight-style.test.ts: tints must keep code text readable (spec §6).
const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');
const darkStart = css.indexOf('@media (prefers-color-scheme: dark)');
function token(name: string, theme: 'light' | 'dark'): string {
  const block = theme === 'light' ? css.slice(0, darkStart) : css.slice(darkStart);
  const match = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(block);
  if (!match?.[1]) throw new Error(`no --${name} in ${theme}`);
  return match[1].toLowerCase();
}
const rgb = (hex: string) => [0, 1, 2].map((i) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16));
const mix = (top: string, pct: number, under: string) => {
  const a = rgb(top);
  const b = rgb(under);
  return `#${a
    .map((c, i) =>
      Math.round((c * pct + b[i]! * (100 - pct)) / 100)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
};
function luminance(hex: string) {
  return rgb(hex)
    .map((v) => v / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i]!, 0);
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

describe('tints keep code readable', () => {
  const tokens = ['foreground', 'code-comment', 'code-definition', 'code-string', 'code-number'];
  for (const theme of ['light', 'dark'] as const)
    it(`${theme}: ≥ 4.5:1 on zebra rows and selected bars`, () => {
      const card = token('card', theme);
      const odd = mix(token('foreground', theme), ZEBRA.odd, card);
      // The active line (#181) adds 5% of the text colour on top.
      const active = mix(token('foreground', theme), 5, odd);
      const selected = mix(token('primary', theme), BAR_SELECTED, active);
      for (const bg of [odd, active, selected])
        for (const t of tokens) expect(contrast(token(t, theme), bg)).toBeGreaterThanOrEqual(4.5);
    });
});
