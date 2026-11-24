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

/** Tokens for steps `[from, to)`. */
function sequence(
  steps: readonly TakeNote[][],
  from: number,
  to: number,
  opts: TakeCodeOptions,
): string {
  const tokens: string[] = [];
  let rest = 0;
  for (let i = from; i < to;) {
    const slot = steps[i]!;
    if (slot.length === 0) {
      rest++;
      i++;
      continue;
    }
    if (rest > 0) tokens.push(weighted('~', rest));
    rest = 0;
    const len = Math.max(...slot.map((n) => n.len));
    tokens.push(slotToken(slot, len, opts));
    i += len;
  }
  if (rest > 0) tokens.push(weighted('~', rest));
  return tokens.join(' ');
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

/**
 * The code to insert for a take, or null when the take has no notes. Multi-bar takes are written one
 * bar per `<…>` entry; when a note is held across a bar line, the take is written as one sequence slowed
 * to its number of bars instead, so the held note stays one note.
 */
export function takeCode(take: Take, opts: TakeCodeOptions): string | null {
  if (noteCount(take) === 0) return null;
  if (!SOUND_NAME.test(opts.sound)) throw new Error('Invalid sound name');
  const comment = `// Keys: ${take.bars} ${take.bars === 1 ? 'bar' : 'bars'}, ${opts.bpm} BPM, ${
    GRID_LABELS[take.grid]
  } grid, ${opts.sound}, ${opts.root} ${SCALES[opts.scale].label.toLowerCase()}`;
  const sound = JSON.stringify(opts.sound);
  const per = take.stepsPerBar;
  let body: string;
  if (take.bars === 1) {
    body = `note("${sequence(take.steps, 0, per, opts)}")`;
  } else if (!crossesBarLine(take)) {
    const bars = Array.from(
      { length: take.bars },
      (_, b) => `[${sequence(take.steps, b * per, (b + 1) * per, opts)}]`,
    );
    body = `note("<${bars.join(' ')}>")`;
  } else {
    body = `note("${sequence(take.steps, 0, take.bars * per, opts)}").slow(${take.bars})`;
  }
  return `${comment}\n${body}.s(${sound})`;
}
