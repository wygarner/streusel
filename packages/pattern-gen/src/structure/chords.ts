import type { PitchedNote } from './roles.js';
import { onsetClusters } from './roles.js';

const ROOTS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const TEMPLATES = [
  ['', [0, 4, 7]],
  ['m', [0, 3, 7]],
  ['7', [0, 4, 7, 10]],
  ['maj7', [0, 4, 7, 11]],
  ['m7', [0, 3, 7, 10]],
  ['sus2', [0, 2, 7]],
  ['sus4', [0, 5, 7]],
  ['dim', [0, 3, 6]],
  ['aug', [0, 4, 8]],
] as const;

export interface NamedChord {
  name: string;
  root: number;
  startSec: number;
  endSec: number;
  onsets: number[];
}

function samePitchClasses(a: Set<number>, b: Set<number>): boolean {
  return a.size === b.size && [...a].every((pitch) => b.has(pitch));
}

function identify(pitchClasses: Set<number>): { name: string; root: number } | null {
  let best: {
    score: number;
    completeness: number;
    templateSize: number;
    name: string;
    root: number;
  } | null = null;
  for (let root = 0; root < 12; root++) {
    for (const [suffix, intervals] of TEMPLATES) {
      const template = new Set(intervals.map((interval) => (root + interval) % 12));
      const matches = [...pitchClasses].filter((pitch) => template.has(pitch)).length;
      const score = matches / pitchClasses.size;
      const completeness = matches / template.size;
      const candidate = {
        score,
        completeness,
        templateSize: template.size,
        name: `${ROOTS[root]}${suffix}`,
        root,
      };
      if (
        !best ||
        candidate.score > best.score ||
        (candidate.score === best.score && candidate.completeness > best.completeness) ||
        (candidate.score === best.score &&
          candidate.completeness === best.completeness &&
          candidate.templateSize < best.templateSize)
      ) {
        best = candidate;
      }
    }
  }
  return best && best.score >= 0.6 && best.completeness >= 0.75 ? best : null;
}

/** Names stable chord windows and adds a slash bass when the bass part supplies a non-root low note. */
export function nameChords(
  notes: PitchedNote[],
  bass: PitchedNote[],
  rangeEndSec: number,
): NamedChord[] | null {
  const chordal = onsetClusters(notes).filter((cluster) => cluster.chordal);
  if (chordal.length === 0) return null;
  const windows: { startSec: number; pitchClasses: Set<number>; onsets: number[] }[] = [];
  for (const cluster of chordal) {
    const current = windows.at(-1);
    if (current && samePitchClasses(current.pitchClasses, cluster.pitchClasses)) {
      current.onsets.push(cluster.startSec);
    } else {
      windows.push({
        startSec: cluster.startSec,
        pitchClasses: cluster.pitchClasses,
        onsets: [cluster.startSec],
      });
    }
  }
  const named: NamedChord[] = [];
  for (let index = 0; index < windows.length; index++) {
    const window = windows[index]!;
    const match = identify(window.pitchClasses);
    if (!match) return null;
    const endSec = windows[index + 1]?.startSec ?? rangeEndSec;
    const low = bass
      .filter((note) => note.startSec < endSec && note.endSec > window.startSec)
      .sort((a, b) => a.midi - b.midi)[0];
    const slash = low && low.midi % 12 !== match.root ? `/${ROOTS[low.midi % 12]}` : '';
    named.push({
      name: `${match.name}${slash}`,
      root: match.root,
      startSec: window.startSec,
      endSec,
      onsets: window.onsets,
    });
  }
  return named;
}

export const SUPPORTED_CHORD =
  /^(?:[A-G](?:#)?)(?:m|7|maj7|m7|sus2|sus4|dim|aug)?(?:\/[A-G](?:#)?)?$/;
