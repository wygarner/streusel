import { javascript } from '@codemirror/lang-javascript';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it } from 'vitest';
import { playlistField } from './playlist-section';
import { PLAYLIST_DOC } from './playlist-section.fixture';
import { layoutField, playlistLayout, playlistScroll } from './playlist-scroll';
import { playheadAt, playlistMap, positionText } from './playlist-transport';

describe('the playlist as a song map (#173)', () => {
  it('takes its bars and sections from the section row', () => {
    const state = EditorState.create({
      doc: PLAYLIST_DOC,
      extensions: [javascript(), playlistField],
    });
    ensureSyntaxTree(state, state.doc.length, 5000);
    const map = playlistMap(state.update({}).state.field(playlistField));
    expect(map).toEqual({
      bars: 8,
      sections: [
        { name: 'intro', start: 0, bars: 4 },
        { name: 'verse', start: 4, bars: 4 },
      ],
    });
    expect(positionText(map!, 5)).toBe('Bar 6 of 8 · verse');
    expect(playlistMap(null)).toBeNull();
  });

  it('puts the playhead inside its bar’s column, wrapping past the end', () => {
    const state = EditorState.create({
      doc: PLAYLIST_DOC,
      extensions: [javascript(), playlistField, layoutField],
    });
    ensureSyntaxTree(state, state.doc.length, 5000);
    const layout = playlistLayout(state.update({}).state)!;
    const { columns } = layout;
    expect(playheadAt(layout, 0)).toBe(columns[0]);
    expect(playheadAt(layout, 2.5)).toBe(columns[2]! + (columns[3]! - columns[2]!) / 2);
    expect(playheadAt(layout, 8 + 1)).toBe(columns[1]);
  });
});

describe('bar guides and the cursor row (#221)', () => {
  let view: EditorView | null = null;
  afterEach(() => view?.destroy());

  const make = (cursor: number) => {
    const state = EditorState.create({
      doc: PLAYLIST_DOC,
      selection: { anchor: cursor },
      extensions: [javascript(), playlistScroll()],
    });
    ensureSyntaxTree(state, state.doc.length, 5000);
    view = new EditorView({ state, parent: document.body });
    view.dispatch({});
    return view;
  };

  it('marks the start of every bar after the first, in rows and header', () => {
    const v = make(0);
    const kick = [...v.contentDOM.querySelectorAll('.cm-line')].find((l) =>
      l.textContent?.startsWith('  kick:'),
    )!;
    expect(kick.querySelectorAll('.cm-playlistBarStart')).toHaveLength(7);
    expect(
      v.contentDOM.querySelectorAll('.cm-playlistHeader-bar.cm-playlistBarStart'),
    ).toHaveLength(7);
  });

  it('borders the row holding the cursor, and only inside the playlist', () => {
    const v = make(PLAYLIST_DOC.indexOf('x x x'));
    const marked = () =>
      [...v.contentDOM.querySelectorAll('.cm-playlistCursorRow')].map((l) => l.textContent);
    expect(marked()).toEqual([expect.stringMatching(/^ {2}kick:/)]);
    v.dispatch({ selection: { anchor: PLAYLIST_DOC.indexOf('- - s t') } });
    expect(marked()).toEqual([expect.stringMatching(/^ {2}fills:/)]);
    v.dispatch({ selection: { anchor: PLAYLIST_DOC.indexOf('stack(') } });
    expect(marked()).toEqual([]);
  });
});
