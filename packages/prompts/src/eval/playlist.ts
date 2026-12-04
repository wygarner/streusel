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
  /** Each lane's clip keys, when its `clips` is an inline object (v10, check 29). */
  laneKeys: Record<string, string[]>;
  /** Every lane's `clips` is an inline object. */
  inlineClips: boolean;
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
  let inlineClips = true;
  const laneKeys: Record<string, string[]> = {};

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
        inlineClips = false;
        continue;
      }
      if (name)
        laneKeys[name] = children(clips, 'Property').flatMap((p) => {
          const k = keyText(code, p);
          return k === null ? [] : [k];
        });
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
    laneKeys,
    inlineClips,
  };
}

/**
 * Check 29 (v10): clips are written inline in every lane, with standard letters, and every lane step
 * is `-` or one of its lane's letters.
 */
export function standardClips(
  analysis: PlaylistAnalysis,
  isLetter: (k: string) => boolean,
): boolean {
  if (!analysis.inlineClips || !analysis.playlist) return false;
  const keysOk = Object.values(analysis.laneKeys).every((keys) => keys.every(isLetter));
  const stepsOk = analysis.playlist.rows
    .filter((row) => row.key !== 'section')
    .every((row) => {
      const keys = new Set(analysis.laneKeys[row.key] ?? []);
      return row.steps.every((step) => step === '-' || keys.has(step));
    });
  return keysOk && stepsOk;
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

type Region = 'header' | 'PLAYLIST' | 'LANES' | 'CLIPS' | 'ENGINE';

interface LaneDetail {
  name: string;
  /** The entry's text with its clips map's contents removed. */
  shape: string;
  clips: Map<string, string>;
}

/** The lanes table's entries: name, the entry without its clip map, and the clip map itself. */
function laneDetails(code: string, range: { from: number; to: number }): LaneDetail[] | null {
  const top = parser.parse(code).topNode;
  let object: SyntaxNode | null = null;
  for (const declaration of children(top, 'VariableDeclaration')) {
    const candidate = declaration.getChild('ObjectExpression');
    if (candidate?.from === range.from) object = candidate;
  }
  if (!object) return null;
  const out: LaneDetail[] = [];
  for (const entry of children(object, 'Property')) {
    const name = keyText(code, entry);
    const lane = entry.lastChild;
    if (!name || lane?.name !== 'ObjectExpression') return null;
    const map = property(code, lane, 'clips')?.lastChild;
    const clips = new Map<string, string>();
    let shape = code.slice(entry.from, entry.to);
    if (map?.name === 'ObjectExpression') {
      for (const mapping of children(map, 'Property')) {
        const key = keyText(code, mapping);
        const value = mapping.lastChild;
        if (key && value) clips.set(key, code.slice(value.from, value.to));
      }
      shape = `${code.slice(entry.from, map.from)}{}${code.slice(map.to, entry.to)}`;
    }
    out.push({ name, shape: shape.replace(/\s+/g, ''), clips });
  }
  return out;
}

/** The top-level function declarations inside a span, by name, with their text. */
function functionsIn(
  code: string,
  from: number,
  to: number,
): Map<string, { from: number; to: number }> {
  const out = new Map<string, { from: number; to: number }>();
  for (const declaration of children(parser.parse(code).topNode, 'FunctionDeclaration')) {
    const name = declaration.getChild('VariableDefinition');
    if (name && declaration.from >= from && declaration.to <= to)
      out.set(code.slice(name.from, name.to), { from: declaration.from, to: declaration.to });
  }
  return out;
}

/** The code between each MARK heading and the next (header: before the first). */
function regions(code: string): Map<Region, { from: number; to: number }> | null {
  const marks = markNames(code);
  if (marks.map((mark) => mark.name).join() !== 'PLAYLIST,LANES,CLIPS,ENGINE') return null;
  const out = new Map<Region, { from: number; to: number }>([
    ['header', { from: 0, to: marks[0]!.from }],
  ]);
  marks.forEach((mark, i) =>
    out.set(mark.name as Region, { from: mark.to, to: marks[i + 1]?.from ?? code.length }),
  );
  return out;
}

const squash = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * Check 28 (task brief E11): an arrangement edit changes only the playlist's rows, plus the clips the
 * request needs. New clip functions may be added in CLIPS and new entries in a lane's clip map; the
 * header, the rest of PLAYLIST, existing lanes and clips, and the engine must stay as they were.
 * Returns the regions that changed outside that allowance (empty: the check passes). The names are
 * fixed words, safe for the report: no code is returned.
 */
export function playlistEditScope(before: string, after: string): string[] {
  const a = analyzePlaylist(before);
  const b = analyzePlaylist(after);
  const ra = regions(before);
  const rb = regions(after);
  if (!a.playlist || !b.playlist || !a.lanes || !b.lanes || !ra || !rb) return ['layout'];
  const text = (code: string, r: { from: number; to: number }) => code.slice(r.from, r.to);
  const changed: string[] = [];

  if (text(before, ra.get('header')!) !== text(after, rb.get('header')!)) changed.push('header');
  if (text(before, ra.get('ENGINE')!) !== text(after, rb.get('ENGINE')!)) changed.push('ENGINE');

  const outsideObject = (
    code: string,
    r: { from: number; to: number },
    inner: { from: number; to: number },
  ) => `${code.slice(r.from, inner.from)}{}${code.slice(inner.to, r.to)}`;
  if (
    outsideObject(before, ra.get('PLAYLIST')!, a.playlist) !==
    outsideObject(after, rb.get('PLAYLIST')!, b.playlist)
  )
    changed.push('PLAYLIST');

  const la = laneDetails(before, a.lanes);
  const lb = laneDetails(after, b.lanes);
  const lanesKept =
    outsideObject(before, ra.get('LANES')!, a.lanes) ===
      outsideObject(after, rb.get('LANES')!, b.lanes) &&
    !!la &&
    !!lb &&
    la.length === lb.length &&
    la.every((lane, i) => {
      const next = lb[i]!;
      return (
        lane.name === next.name &&
        lane.shape === next.shape &&
        [...lane.clips].every(([key, value]) => next.clips.get(key) === value)
      );
    });
  if (!lanesKept) changed.push('LANES');

  const ca = ra.get('CLIPS')!;
  const cb = rb.get('CLIPS')!;
  const fa = functionsIn(before, ca.from, ca.to);
  const fb = functionsIn(after, cb.from, cb.to);
  const rest = (
    code: string,
    r: { from: number; to: number },
    fns: Map<string, { from: number; to: number }>,
  ) => {
    let out = '';
    let at = r.from;
    for (const span of [...fns.values()].sort((x, y) => x.from - y.from)) {
      out += code.slice(at, span.from);
      at = span.to;
    }
    return squash(out + code.slice(at, r.to));
  };
  const clipsKept =
    rest(before, ca, fa) === rest(after, cb, fb) &&
    [...fa].every(([name, span]) => {
      const next = fb.get(name);
      return !!next && text(before, span) === text(after, next);
    });
  if (!clipsKept) changed.push('CLIPS');
  return changed;
}
