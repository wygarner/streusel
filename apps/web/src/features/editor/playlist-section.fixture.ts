// Test fixtures for the playlist section (#221). Imported by tests only.
import { javascript } from '@codemirror/lang-javascript';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';

export const PLAYLIST_DOC = [
  '// MARK: PLAYLIST',
  'const playlist = {',
  '  section: "intro - - - verse - - -",',
  '  kick:    "x x x x x x x x",',
  '  bass:    "- - i i [i i] i <i j> i",',
  '  fills:   "- - s t",',
  '}',
  '// MARK: LANES',
  'const lanes = {',
  "  kick:  { color: 'orange', clips: { x: kick } },",
  "  bass:  { color: 'blue', clips: bassClips },",
  "  fills: { color: 'orange', clips: { s: snareBuild, t: tomFill } },",
  '}',
  '// MARK: CLIPS',
  'const kick = s("bd*4")',
  'const snareBuild = s("sd")',
  'const tomFill = s("ht")',
  'const bassClips = { i: s("jvbass"), j: s("jvbass:2") }',
  '// MARK: ENGINE',
  'const chords = { A: "C^7 Am7", B: "F^7 G7" }',
  'stack(kick)',
].join('\n');

export const stateOf = (doc: string) => {
  const s = EditorState.create({ doc, extensions: javascript() });
  ensureSyntaxTree(s, s.doc.length, 5000);
  return s.update({}).state;
};
