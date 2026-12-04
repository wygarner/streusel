/**
 * Writing a Keys take as Strudel code (#100): one bar per cycle (as with `setcpm(<bpm>/4)`), note names
 * spelled for the take's key, chords as stacks, `@n` for lengths and `~` for rests. The output plays the
 * snapped take exactly; a test checks it against Strudel.
 */
import { GRID_LABELS, noteCount, type Take, type TakeNote } from './quantize.js';
import { noteName, SCALES, type Root, type ScaleId } from './scales.js';

/** The same rule as the player protocol's `SoundName`. */
const SOUND_NAME = /^[A-Za-z0-9_.-]{1,64}$/;

export interface TakeCodeOptions {
  sound: string;
  bpm: number;
  root: Root;
  scale: ScaleId;
}

const weighted = (token: string, len: number) => (len === 1 ? token : `${token}@${len}`);

/** A slot that starts on one step and lasts `len` steps: a note, or a stack whose layers may be shorter. */
function slotToken(notes: readonly TakeNote[], len: number, opts: TakeCodeOptions): string {
  const names = notes.map((n) => ({ name: noteName(n.midi, opts.root, opts.scale), len: n.len }));
  if (names.length === 1) return weighted(names[0]!.name, len);
  const layers = names.map(({ name, len: own }) =>
    own === len ? name : `${weighted(name, own)} ${weighted('~', len - own)}`,
  );
  return weighted(`[${layers.join(', ')}]`, len);
}

interface Token {
  text: string;
  /** First step (index into `take.steps`). */
  step: number;
  /** Steps it lasts. */
  len: number;
  rest: boolean;
}

/** Tokens for steps `[from, to)`. A rest run is also split at each step in `breaks`. */
function sequence(
  steps: readonly TakeNote[][],
  from: number,
  to: number,
  opts: TakeCodeOptions,
  breaks: ReadonlySet<number>,
): Token[] {
  const tokens: Token[] = [];
  let rest = 0;
  const flushRest = (at: number) => {
    if (rest > 0)
      tokens.push({ text: weighted('~', rest), step: at - rest, len: rest, rest: true });
    rest = 0;
  };
  for (let i = from; i < to;) {
    if (breaks.has(i)) flushRest(i);
    const slot = steps[i]!;
    if (slot.length === 0) {
      rest++;
      i++;
      continue;
    }
    flushRest(i);
    const len = Math.max(...slot.map((n) => n.len));
    tokens.push({ text: slotToken(slot, len, opts), step: i, len, rest: false });
    i += len;
  }
  flushRest(to);
  return tokens;
}

/** True when some note is held across a bar line (the per-bar `<…>` form can't express it). */
function crossesBarLine(take: Take): boolean {
  return take.steps.some((slot, step) => {
    const len = Math.max(0, ...slot.map((n) => n.len));
    return (
      len > 0 &&
      Math.floor(step / take.stepsPerBar) !== Math.floor((step + len - 1) / take.stepsPerBar)
    );
  });
}

/** Where one note, chord or rest token sits in the code: character offsets `[start, end)` and its steps. */
export interface TakeSpan {
  start: number;
  end: number;
  /** First step (index into `take.steps`). */
  step: number;
  len: number;
  rest: boolean;
}

export interface TakeCodeSpanOptions extends TakeCodeOptions {
  /** Steps at which a run of rests is split (so no rest token straddles them). Default: none. */
  breaks?: readonly number[];
  /** Start with the `// Keys: …` comment line. Default: true. */
  comment?: boolean;
}

/** Appends text and tokens while recording each token's offsets. */
class Writer {
  text = '';
  spans: TakeSpan[] = [];
  put(s: string): void {
    this.text += s;
  }
  tokens(tokens: readonly Token[]): void {
    tokens.forEach((t, i) => {
      if (i > 0) this.text += ' ';
      const start = this.text.length;
      this.text += t.text;
      this.spans.push({ start, end: this.text.length, step: t.step, len: t.len, rest: t.rest });
    });
  }
}

/**
 * `takeCode` plus the position of every token in it (#119), so the clip editor can dim, place handles
 * and seek on the code. With no `breaks` and the comment on, `code` is exactly `takeCode`'s output.
 */
export function takeCodeSpans(
  take: Take,
  opts: TakeCodeSpanOptions,
): { code: string; spans: TakeSpan[] } | null {
  if (noteCount(take) === 0) return null;
  if (!SOUND_NAME.test(opts.sound)) throw new Error('Invalid sound name');
  const breaks = new Set(opts.breaks ?? []);
  const per = take.stepsPerBar;
  const w = new Writer();
  if (opts.comment ?? true)
    w.put(
      `// Keys: ${take.bars} ${take.bars === 1 ? 'bar' : 'bars'}, ${opts.bpm} BPM, ${
        GRID_LABELS[take.grid]
      } grid, ${opts.sound}, ${opts.root} ${SCALES[opts.scale].label.toLowerCase()}\n`,
    );
  if (take.bars === 1) {
    w.put('note("');
    w.tokens(sequence(take.steps, 0, per, opts, breaks));
    w.put('")');
  } else if (!crossesBarLine(take)) {
    w.put('note("<');
    for (let b = 0; b < take.bars; b++) {
      w.put(b === 0 ? '[' : ' [');
      w.tokens(sequence(take.steps, b * per, (b + 1) * per, opts, breaks));
      w.put(']');
    }
    w.put('>")');
  } else {
    w.put('note("');
    w.tokens(sequence(take.steps, 0, take.bars * per, opts, breaks));
    w.put(`").slow(${take.bars})`);
  }
  w.put(`.s(${JSON.stringify(opts.sound)})`);
  return { code: w.text, spans: w.spans };
}

/**
 * The code to insert for a take, or null when the take has no notes. Multi-bar takes are written one
 * bar per `<…>` entry; when a note is held across a bar line, the take is written as one sequence slowed
 * to its number of bars instead, so the held note stays one note.
 */
export function takeCode(take: Take, opts: TakeCodeOptions): string | null {
  return takeCodeSpans(take, opts)?.code ?? null;
}
