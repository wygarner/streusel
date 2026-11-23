import type { NoteEvent } from '@streusel/shared';

export type PitchedNote = Extract<NoteEvent, { kind: 'pitched' }>;

export interface OnsetCluster {
  startSec: number;
  notes: PitchedNote[];
  pitchClasses: Set<number>;
  chordal: boolean;
}

/** Groups a physical strum or keyboard attack whose notes arrived within 40 ms. */
export function onsetClusters(notes: PitchedNote[], toleranceSec = 0.04): OnsetCluster[] {
  const sorted = [...notes].sort((a, b) => a.startSec - b.startSec || a.midi - b.midi);
  const groups: PitchedNote[][] = [];
  for (const note of sorted) {
    const group = groups.at(-1);
    if (!group || note.startSec - group[0]!.startSec > toleranceSec) groups.push([note]);
    else group.push(note);
  }
  return groups.map((group) => {
    const pitchClasses = new Set(group.map((note) => note.midi % 12));
    return {
      startSec: Math.min(...group.map((note) => note.startSec)),
      notes: group,
      pitchClasses,
      chordal: pitchClasses.size >= 3,
    };
  });
}

export function chordalShare(notes: PitchedNote[]): number {
  if (notes.length === 0) return 0;
  const chordal = onsetClusters(notes)
    .filter((cluster) => cluster.chordal)
    .reduce((sum, cluster) => sum + cluster.notes.length, 0);
  return chordal / notes.length;
}

export type GuitarRoles =
  | { kind: 'split'; rhythmGuitar: PitchedNote[]; leadGuitar: PitchedNote[] }
  | { kind: 'single'; guitar: PitchedNote[] };

/** Deterministic #66 E8 split. Low-confidence material deliberately stays one `guitar` part. */
export function splitGuitar(notes: PitchedNote[]): GuitarRoles {
  if (notes.length === 0) return { kind: 'single', guitar: [] };
  const clusters = onsetClusters(notes);
  const rhythmGuitar = clusters.filter((cluster) => cluster.chordal).flatMap((c) => c.notes);
  const leadGuitar = clusters.filter((cluster) => !cluster.chordal).flatMap((c) => c.notes);
  if (rhythmGuitar.length / notes.length < 0.1 || leadGuitar.length / notes.length < 0.1) {
    return { kind: 'single', guitar: notes };
  }

  // A lead is a single sounding line, not arpeggiated chord spill.
  const lead = [...leadGuitar].sort((a, b) => a.startSec - b.startSec);
  const overlapping = lead.filter(
    (note, index) => index > 0 && note.startSec < lead[index - 1]!.endSec - 0.01,
  ).length;
  const chordRegister = [...rhythmGuitar].sort((a, b) => a.midi - b.midi)[
    Math.floor(rhythmGuitar.length / 2)
  ]!.midi;
  const above = leadGuitar.filter((note) => note.midi >= chordRegister).length / leadGuitar.length;
  if (overlapping / lead.length > 0.3 || above < 0.6) return { kind: 'single', guitar: notes };
  return { kind: 'split', rhythmGuitar, leadGuitar };
}
