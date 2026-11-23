import type { NamedChord } from './chords.js';

const STEPS = 16;

const bar = (tokens: string[]) => `[${tokens.join(' ')}]`;

function sequence(bars: string[], compress = true): string {
  const elements: string[] = [];
  for (let index = 0; index < bars.length;) {
    let run = 1;
    while (compress && bars[index + run] === bars[index]) run++;
    elements.push(run > 1 ? `${bars[index]}!${run}` : bars[index]!);
    index += run;
  }
  return `"<${elements.join(' ')}>"`;
}

/** Renders named harmony with a separate 16th-grid onset mask; unreadable masks hold each chord. */
export function renderChords(
  chords: NamedChord[],
  originSec: number,
  bars: number,
  cellSec: number,
  sound: string,
  compress: boolean,
): string {
  const changes = new Map<number, NamedChord>();
  const onsets = new Set<number>();
  let offGrid = 0;
  let onsetCount = 0;
  for (const chord of chords) {
    const change = Math.max(
      0,
      Math.min(bars * STEPS - 1, Math.round((chord.startSec - originSec) / cellSec)),
    );
    changes.set(change, chord);
    for (const onset of chord.onsets) {
      const raw = (onset - originSec) / cellSec;
      if (Math.abs(raw - Math.round(raw)) > 0.25) offGrid++;
      onsets.add(Math.max(0, Math.min(bars * STEPS - 1, Math.round(raw))));
      onsetCount++;
    }
  }

  const harmonicBars: string[] = [];
  const rhythmBars: string[] = [];
  const changeCells = [...changes.keys()].sort((a, b) => a - b);
  for (let b = 0; b < bars; b++) {
    const start = b * STEPS;
    const end = start + STEPS;
    const harmony: string[] = [];
    for (let cell = start; cell < end;) {
      const activeCell = [...changeCells].reverse().find((candidate) => candidate <= cell);
      const chord = activeCell === undefined ? undefined : changes.get(activeCell);
      const next = changeCells.find((candidate) => candidate > cell) ?? end;
      const duration = Math.max(1, Math.min(next, end) - cell);
      // Strudel 1.2.6 cannot voice slash syntax. The separately rendered bass carries the
      // inversion; chord naming still retains the slash for the readable chord catalogue/tests.
      const playableName = chord?.name.split('/')[0];
      harmony.push(playableName ? `${playableName}@${duration}` : `~@${duration}`);
      cell += duration;
    }
    harmonicBars.push(bar(harmony));
    rhythmBars.push(
      bar(Array.from({ length: STEPS }, (_, step) => (onsets.has(start + step) ? 'x' : '~'))),
    );
  }
  const unreadable =
    onsetCount === 0 ||
    chords.every((chord) => chord.onsets.length === 1) ||
    offGrid / onsetCount > 0.25 ||
    rhythmBars.some(
      (_, b) => [...onsets].filter((cell) => Math.floor(cell / STEPS) === b).length > 12,
    );
  const harmony = `chord(${sequence(harmonicBars, compress)}).voicing()`;
  return `${harmony}${unreadable ? '' : `.struct(${sequence(rhythmBars, compress)})`}.s("${sound}")`;
}
