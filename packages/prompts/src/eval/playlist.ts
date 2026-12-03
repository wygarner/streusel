// Static playlist-layout checks for prompt v9 (#221). This is eval-only: it parses repository fixture
// output as text with Lezer and never evaluates user code or imports the CodeMirror-dependent web parser.
import { parser } from '@lezer/javascript';

type SyntaxNode = ReturnType<typeof parser.parse>['topNode'];

/** Row values the editor's `playlistSection` accepts: a template row counts but isn't editable there. */
const ROW_STRINGS = new Set(['String', 'TemplateString']);

export interface PlaylistRow {
  key: string;
  steps: string[];
}

export interface PlaylistAnalysis {
  playlistCount: number;
  playlist: { from: number; to: number; rows: PlaylistRow[] } | null;
  lanes: { from: number; to: number } | null;
  marksInOrder: boolean;
  rowsEqual: boolean;
  sectionFirst: boolean;
  functionClips: boolean;
  bars: number;
}

const children = (node: SyntaxNode, name: string): SyntaxNode[] => {
  const out: SyntaxNode[] = [];
  for (let child = node.firstChild; child; child = child.nextSibling)
    if (child.name === name) out.push(child);
  return out;
};

function keyText(code: string, property: SyntaxNode): string | null {
  const key = property.firstChild;
  if (!key) return null;
  if (key.name === 'PropertyDefinition') return code.slice(key.from, key.to);
  if (key.name === 'String') return code.slice(key.from + 1, key.to - 1);
  return null;
}

function property(code: string, object: SyntaxNode, key: string): SyntaxNode | null {
  return children(object, 'Property').find((candidate) => keyText(code, candidate) === key) ?? null;
}

/** One playlist step per bar: whitespace at top level separates steps; bracket groups stay together. */
export function playlistSteps(text: string): string[] {
  const out: string[] = [];
  const stack: string[] = [];
  const close: Record<string, string> = { '[': ']', '<': '>', '{': '}', '(': ')' };
  let start = -1;
  for (let i = 0; i <= text.length; i++) {
    const char = text[i];
    if ((char === undefined || /\s/.test(char)) && stack.length === 0) {
      if (start >= 0) {
        out.push(text.slice(start, i));
        start = -1;
      }
      continue;
    }
    if (char === undefined) break;
    if (start < 0) start = i;
    if (close[char]) stack.push(close[char]!);
    else if (stack.at(-1) === char) stack.pop();
  }
  return out;
}

const markNames = (code: string) =>
  [...code.matchAll(/^\s*\/\/\s*MARK:\s*(PLAYLIST|LANES|CLIPS|ENGINE)\s*$/gm)].map((match) => ({
    name: match[1]!,
    from: match.index,
    to: match.index + match[0].length,
  }));

/** The v9 layout's static shape. Headless evaluation is scored separately. */
export function analyzePlaylist(code: string): PlaylistAnalysis {
  const top = parser.parse(code).topNode;
  const declarations = children(top, 'VariableDeclaration').filter(
    (node) => node.firstChild?.name === 'const',
  );
  let lanesNode: SyntaxNode | null = null;
  const laneNames = new Set<string>();
  const clipRefs: string[] = [];
  let clipMapsAreObjects = true;

  for (const declaration of declarations) {
    const object = declaration.getChild('ObjectExpression');
    if (!object) continue;
    const entries = children(object, 'Property').filter((entry) => {
      const value = entry.lastChild;
      return value?.name === 'ObjectExpression' && property(code, value, 'clips') !== null;
    });
    if (!entries.length) continue;
    lanesNode = object;
    for (const entry of entries) {
      const name = keyText(code, entry);
      const lane = entry.lastChild!;
      const clips = property(code, lane, 'clips')?.lastChild;
      if (name) laneNames.add(name);
      if (clips?.name !== 'ObjectExpression') {
        clipMapsAreObjects = false;
        continue;
      }
      for (const mapping of children(clips, 'Property')) {
        const value = mapping.lastChild;
        if (value?.name === 'VariableName') clipRefs.push(code.slice(value.from, value.to));
        else clipMapsAreObjects = false;
      }
    }
    break;
  }

  const playlists: { node: SyntaxNode; rows: PlaylistRow[] }[] = [];
  if (lanesNode) {
    for (const declaration of declarations) {
      const object = declaration.getChild('ObjectExpression');
      if (!object || object.from === lanesNode.from) continue;
      const props = children(object, 'Property');
      if (!props.length) continue;
      const rows: PlaylistRow[] = [];
      let valid = true;
      for (const prop of props) {
        const key = keyText(code, prop);
        const value = prop.lastChild;
        if (
          !key ||
          !value ||
          !ROW_STRINGS.has(value.name) ||
          (key !== 'section' && !laneNames.has(key))
        ) {
          valid = false;
          break;
        }
        rows.push({
          key,
          steps: playlistSteps(code.slice(value.from + 1, value.to - 1)),
        });
      }
      if (valid && rows.some((row) => row.key !== 'section'))
        playlists.push({ node: object, rows });
    }
  }

  const marks = markNames(code);
  const expected = ['PLAYLIST', 'LANES', 'CLIPS', 'ENGINE'];
  const marksInOrder =
    marks.length === expected.length && marks.every((mark, i) => mark.name === expected[i]);
  const clipsMark = marks.find((mark) => mark.name === 'CLIPS');
  const engineMark = marks.find((mark) => mark.name === 'ENGINE');
  const functions = new Map<string, number>();
  for (const declaration of children(top, 'FunctionDeclaration')) {
    const name = declaration.getChild('VariableDefinition');
    if (name) functions.set(code.slice(name.from, name.to), declaration.from);
  }
  const functionClips =
    clipMapsAreObjects &&
    clipRefs.every((name) => {
      const at = functions.get(name);
      return (
        at !== undefined && !!clipsMark && !!engineMark && at > clipsMark.to && at < engineMark.from
      );
    });

  const found = playlists.length === 1 ? playlists[0]! : null;
  const lengths = found?.rows.map((row) => row.steps.length) ?? [];
  const bars = lengths.length ? Math.max(...lengths) : 0;
  return {
    playlistCount: playlists.length,
    playlist: found ? { from: found.node.from, to: found.node.to, rows: found.rows } : null,
    lanes: lanesNode ? { from: lanesNode.from, to: lanesNode.to } : null,
    marksInOrder,
    rowsEqual: lengths.length > 0 && lengths.every((length) => length === bars),
    sectionFirst:
      !!found &&
      (!found.rows.some((row) => row.key === 'section') || found.rows[0]?.key === 'section'),
    functionClips,
    bars,
  };
}

function objectInsertion(code: string, range: { from: number; to: number }, line: string): string {
  const body = code.slice(range.from + 1, range.to - 1).trimEnd();
  return `${body && !body.endsWith(',') ? ',' : ''}\n  ${line},`;
}

/** Adds the empty lane required by check 27 without changing any clip or engine code. */
export function withEmptyLane(code: string): string | null {
  const analysis = analyzePlaylist(code);
  if (!analysis.playlist || !analysis.lanes || analysis.bars < 1) return null;
  let name = 'evalEmptyLane';
  while (new RegExp(`\\b${name}\\b`).test(code)) name += 'X';
  const edits = [
    {
      at: analysis.playlist.to - 1,
      text: objectInsertion(
        code,
        analysis.playlist,
        `${name}: "${Array.from({ length: analysis.bars }, () => '-').join(' ')}"`,
      ),
    },
    {
      at: analysis.lanes.to - 1,
      text: objectInsertion(code, analysis.lanes, `${name}: { color: "silver", clips: {} }`),
    },
  ].sort((a, b) => b.at - a.at);
  let out = code;
  for (const edit of edits) out = out.slice(0, edit.at) + edit.text + out.slice(edit.at);
  return out;
}

/** Check 28: an arrangement-only edit leaves everything outside the one playlist object byte-identical. */
export function outsidePlaylistUnchanged(before: string, after: string): boolean {
  const normalize = (code: string) => {
    const playlist = analyzePlaylist(code).playlist;
    return playlist
      ? `${code.slice(0, playlist.from)}{<playlist rows>}${code.slice(playlist.to)}`
      : null;
  };
  const left = normalize(before);
  return left !== null && left === normalize(after);
}
