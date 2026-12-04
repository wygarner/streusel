import { javascript } from '@codemirror/lang-javascript';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import {
  laneAt,
  laneClips,
  laneEntry,
  referencedDefinitions,
  stepAt,
  symbolAt,
} from './lane-targets';

const DOC = [
  'const kick = s("bd*4")', // 1
  'const snareBuild = s("sd")', // 2
  'const tomFill = s("ht")', // 3
  'const bassClips = { x: s("jvbass") }', // 4
  'const bars1to28 = {', // 5
  "  kick:  'x x - -',", // 6
  '  bass:  "i i i i",', // 7
  '  fills: `- - s s`,', // 8
  '  ghost: "x - - -",', // 9
  '}', // 10
  'const lanes = {', // 11
  "  kick:  { color: 'orange', clips: { x: kick } },", // 12
  '  bass:  { color: "blue", clips: bassClips },', // 13
  '  fills: { color: "orange", clips: { s: snareBuild, t: tomFill } },', // 14
  '}', // 15
  'const mixed = { kick: 1, bass: "x" }', // 16
].join('\n');

const state = () => {
  const s = EditorState.create({ doc: DOC, extensions: javascript() });
  ensureSyntaxTree(s, s.doc.length, 5000);
  // The state keeps the tree it was created with: an empty transaction picks up the full parse.
  return s.update({}).state;
};
const inLine = (s: EditorState, line: number, word: string) =>
  s.doc.line(line).from + s.doc.line(line).text.indexOf(word) + 1;
const target = (s: EditorState, line: number, word: string) => {
  const sym = symbolAt(s, inLine(s, line, word));
  return sym
    ? {
        line: s.doc.lineAt(sym.target.from).number,
        text: s.sliceDoc(sym.target.from, sym.target.to),
      }
    : null;
};

describe('symbolAt: playlist lane names', () => {
  it('goes from a lane name straight to its clip', () => {
    const s = state();
    expect(target(s, 6, 'kick')).toEqual({ line: 1, text: 'kick' });
    expect(target(s, 7, 'bass')).toEqual({ line: 4, text: 'bassClips' });
  });

  it('goes to the lanes entry when several clips are listed inline', () => {
    expect(target(state(), 8, 'fills')).toEqual({ line: 14, text: 'fills' });
  });

  it('is null for lanes with no entry, lanes-table keys and objects with non-string values', () => {
    const s = state();
    expect(symbolAt(s, inLine(s, 9, 'ghost'))).toBeNull();
    expect(symbolAt(s, inLine(s, 12, 'kick'))).toBeNull();
    expect(symbolAt(s, inLine(s, 16, 'kick'))).toBeNull();
  });
});

describe('symbolAt: variables', () => {
  it('returns the reference range and its definition', () => {
    const s = state();
    const pos = inLine(s, 12, 'x: kick') + 3;
    const sym = symbolAt(s, pos)!;
    expect(s.sliceDoc(sym.from, sym.to)).toBe('kick');
    expect(s.doc.lineAt(sym.target.from).number).toBe(1);
  });
});

// ── #213: step letters, lane clips, referenced names ─────────────────────────────────────────────

const STEPS = [
  'const drums = s("bd sd")', // 1
  'const snareBuild = drums.struct("x*4").gain(drums)', // 2
  'const tomFill = n("0 1").s("tom")', // 3
  'const bassClips = { i: note("c2").s("jv"), j: tomFill }', // 4
  'const notObject = makeClips()', // 5
  'const page = {', // 6
  '  fills: "- - s t s",', // 7
  '  bass:  "i*2 [j ~] _ ab",', // 8
  '  weird: "x y",', // 9
  '  tpl:   `s ${t} -`,', // 10
  '}', // 11
  'const lanes = {', // 12
  '  fills: { clips: { s: snareBuild, t: tomFill } },', // 13
  '  bass:  { clips: bassClips },', // 14
  '  weird: { clips: notObject },', // 15
  "  tpl:   { clips: { s: snareBuild, 'ab': tomFill } },", // 16
  '}', // 17
].join('\n');

const steps = () => {
  const s = EditorState.create({ doc: STEPS, extensions: javascript() });
  ensureSyntaxTree(s, s.doc.length, 5000);
  return s.update({}).state;
};
/** The position of the `nth` occurrence of `word` on `line`, plus `offset`. */
const at = (s: EditorState, line: number, word: string, nth = 0, offset = 0) => {
  const text = s.doc.line(line).text;
  let i = -1;
  for (let k = 0; k <= nth; k++) i = text.indexOf(word, i + 1);
  return s.doc.line(line).from + i + offset;
};
const lineOf = (s: EditorState, pos: number) => s.doc.lineAt(pos).number;

describe('stepAt', () => {
  it('finds a clip key in a playlist row and its clip', () => {
    const s = steps();
    const step = stepAt(s, at(s, 7, ' s', 0, 1), 1)!;
    expect(step.word).toBe('s');
    expect(step.lane).toBe('fills');
    expect(step.clip?.name).toBe('snareBuild');
    expect(step.clips?.map((c) => c.key)).toEqual(['s', 't']);
    expect(stepAt(s, at(s, 7, 't'), 1)?.clip?.name).toBe('tomFill');
    // From either side of a one-letter word.
    expect(stepAt(s, at(s, 7, ' s', 0, 2))?.word).toBe('s');
  });

  it('ignores rests, mini-notation and words that are not clip keys', () => {
    const s = steps();
    expect(stepAt(s, at(s, 7, '-'), 1)).toBeNull();
    expect(stepAt(s, at(s, 8, '2'), 1)).toBeNull(); // operator argument
    expect(stepAt(s, at(s, 8, '~'), 1)).toBeNull();
    expect(stepAt(s, at(s, 8, '_'), 1)).toBeNull();
    expect(stepAt(s, at(s, 8, 'ab'), 1)).toBeNull(); // not a key of bassClips
    expect(stepAt(s, at(s, 8, 'j'), 1)?.clip?.name).toBe('tomFill');
  });

  it('reads multi-character and quoted keys, and skips ${} in template rows', () => {
    const s = steps();
    expect(stepAt(s, at(s, 10, '`s', 0, 1), 1)?.clip?.name).toBe('snareBuild');
    expect(stepAt(s, at(s, 10, 't}'), 1)).toBeNull();
  });

  it('is null outside playlist rows: lanes tables and ordinary strings', () => {
    const s = steps();
    expect(stepAt(s, at(s, 13, 's:'), 1)).toBeNull();
    expect(stepAt(s, at(s, 1, 'bd'), 1)).toBeNull();
  });

  it('accepts any word when the clips variable is not an object literal', () => {
    const s = steps();
    const step = stepAt(s, at(s, 9, 'x'), 1)!;
    expect(step.clips).toBeNull();
    expect(step.clip).toBeNull();
  });
});

describe('laneAt (#219)', () => {
  it('is a lane card target for a lane name whose clips can be listed', () => {
    const s = steps();
    const fills = laneAt(s, at(s, 7, 'fills'), 1)!;
    expect(fills).toMatchObject({ lane: 'fills', word: 'fills', clip: null, onLane: true });
    expect(fills.clips!.map((c) => c.key)).toEqual(['s', 't']);
    expect(s.sliceDoc(fills.from, fills.to)).toBe('fills');
    expect(laneAt(s, at(s, 8, 'bass'), 1)?.clips?.map((c) => c.key)).toEqual(['i', 'j']);
  });

  it('is null for unlistable clips, lanes-table keys and step letters', () => {
    const s = steps();
    expect(laneAt(s, at(s, 9, 'weird'), 1)).toBeNull();
    expect(laneAt(s, at(s, 13, 'fills'), 1)).toBeNull();
    expect(laneAt(s, at(s, 7, ' s ', 0, 1), 1)).toBeNull();
  });
});

describe('laneClips', () => {
  it('lists a clips variable, with inline clips by key and first line', () => {
    const s = steps();
    const clips = laneClips(s, laneEntry(s, 'bass')!)!;
    expect(clips.map((c) => [c.key, c.name])).toEqual([
      ['i', null],
      ['j', 'tomFill'],
    ]);
    expect(s.sliceDoc(clips[0]!.target.from, clips[0]!.target.to)).toBe('i');
    expect(s.sliceDoc(clips[0]!.value.from, clips[0]!.value.to)).toBe('note("c2").s("jv")');
    expect(lineOf(s, clips[1]!.target.from)).toBe(3);
  });

  it('is null when the clips variable is not an object literal', () => {
    const s = steps();
    expect(laneClips(s, laneEntry(s, 'weird')!)).toBeNull();
  });
});

describe('referencedDefinitions', () => {
  const names = (s: EditorState, line: number, word: string) => {
    const from = at(s, line, word);
    return referencedDefinitions(s, { from, to: from + word.length }).map((d) => d.name);
  };

  it('lists file-defined names in order of first use, each once', () => {
    expect(names(steps(), 2, 'snareBuild')).toEqual(['drums']);
    expect(names(steps(), 4, 'bassClips')).toEqual(['tomFill']);
  });

  it('leaves out Strudel names, properties, parameters and the definition itself', () => {
    const s = EditorState.create({
      doc: 'const a = 1\nconst f = (x) => x.add(a).add(f).s(a)',
      extensions: javascript(),
    });
    ensureSyntaxTree(s, s.doc.length, 5000);
    expect(names(s.update({}).state, 2, 'f')).toEqual(['a']);
  });
});

describe('symbolAt: step letters', () => {
  it('is a step that leads to its clip, or to the clips variable when they cannot be listed', () => {
    const s = steps();
    const sym = symbolAt(s, at(s, 7, 't'), 1)!;
    expect(sym.kind).toBe('step');
    expect(lineOf(s, sym.target.from)).toBe(3);
    const weird = symbolAt(s, at(s, 9, 'y'), 1)!;
    expect(s.sliceDoc(weird.target.from, weird.target.to)).toBe('notObject');
  });

  it('keeps lane names and variables as before', () => {
    const s = steps();
    expect(symbolAt(s, at(s, 7, 'fills'), 1)?.kind).toBe('lane');
    expect(symbolAt(s, at(s, 2, 'drums'), 1)?.kind).toBe('variable');
  });
});
