import { javascript } from '@codemirror/lang-javascript';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it } from 'vitest';
import { mutedField, muteLanes, playlistMute } from './playlist-mute';
import { playlistScroll } from './playlist-scroll';
import { PLAYLIST_DOC } from './playlist-section.fixture';

let view: EditorView | null = null;
afterEach(() => {
  view?.destroy();
  view = null;
});

describe('muting lanes', () => {
  it('plays muted rows as rests, keeping the code’s length', () => {
    const muted = muteLanes(PLAYLIST_DOC, ['bass', 'fills']);
    expect(muted.length).toBe(PLAYLIST_DOC.length);
    expect(muted).toContain('  bass:    "- - - - [- -] - <- -> -",');
    expect(muted).toContain('  fills:   "- - - -",');
    expect(muted).toContain('  kick:    "x x x x x x x x",');
    // Only the rows: the clips that share letters are untouched.
    expect(muted).toContain('const bassClips = { i: s("jvbass"), j: s("jvbass:2") }');
    expect(muteLanes(PLAYLIST_DOC, [])).toBe(PLAYLIST_DOC);
    expect(muteLanes('s("bd")', ['kick'])).toBe('s("bd")');
  });

  it('shows a speaker before each lane that toggles its mute, without changing the file', () => {
    const state = EditorState.create({
      doc: PLAYLIST_DOC,
      extensions: [javascript(), playlistScroll(), playlistMute()],
    });
    ensureSyntaxTree(state, state.doc.length, 5000);
    view = new EditorView({ state: state.update({}).state, parent: document.body });
    const buttons = () => [
      ...view!.contentDOM.querySelectorAll<HTMLButtonElement>('.cm-playlistMute'),
    ];
    expect(buttons().map((b) => b.getAttribute('aria-label'))).toEqual([
      'Mute kick',
      'Mute bass',
      'Mute fills',
    ]);
    buttons()[1]!.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true }));
    expect([...view.state.field(mutedField)]).toEqual(['bass']);
    expect(buttons()[1]!.getAttribute('aria-pressed')).toBe('true');
    expect(view.contentDOM.querySelectorAll('.cm-playlistMuted')).toHaveLength(1);
    expect(view.state.doc.toString()).toBe(PLAYLIST_DOC);
    // From the keyboard (a click with no pointer detail), it unmutes.
    buttons()[1]!.dispatchEvent(new MouseEvent('click', { detail: 0, bubbles: true }));
    expect(view.state.field(mutedField).size).toBe(0);
  });
});
