import type { ConversionResult, NoteEvent } from '@streusel/shared';

export interface SectionOccurrence {
  startSec: number;
  endSec: number;
  originSec: number;
  bars: number;
  group: number;
}

export function sectionOccurrences(result: ConversionResult, bpm: number): SectionOccurrence[] {
  const barSec = (60 / bpm) * 4;
  const cellSec = barSec / 16;
  const source = result.sections?.length
    ? result.sections
    : [{ startSec: 0, endSec: result.durationSec, group: 0 }];
  return source.map((section, index) => {
    let originSec = section.startSec;
    let startSec = section.startSec;
    if (index === 0 && result.downbeatSec && result.downbeatSec >= section.startSec) {
      // The first downbeat begins bar 1. A pickup occupies the partial bar immediately before it.
      originSec = result.downbeatSec - barSec;
      startSec = 0;
    }
    return {
      ...section,
      startSec,
      originSec,
      bars: Math.max(1, Math.ceil(Math.round((section.endSec - originSec) / cellSec) / 16)),
    };
  });
}

/** A content-only bar signature used to decide whether a repeated group needs B2/C2… */
export function sectionSignature(
  notes: NoteEvent[],
  section: SectionOccurrence,
  bpm: number,
): string[] {
  const cellSec = 60 / bpm / 4;
  const bars = Array.from({ length: section.bars }, () => [] as string[]);
  for (const note of notes) {
    if (note.startSec < section.startSec || note.startSec >= section.endSec) continue;
    const cell = Math.max(0, Math.round((note.startSec - section.originSec) / cellSec));
    const bar = Math.min(section.bars - 1, Math.floor(cell / 16));
    bars[bar]!.push(
      note.kind === 'drum'
        ? `${cell % 16}:d:${note.hit}`
        : `${cell % 16}:p:${note.stem}:${note.midi}`,
    );
  }
  return bars.map((items) => items.sort().join('|'));
}

function difference(a: string[], b: string[]): number {
  const length = Math.max(a.length, b.length);
  if (length === 0) return 0;
  let changed = 0;
  for (let index = 0; index < length; index++) if (a[index] !== b[index]) changed++;
  return changed / length;
}

/** Letters groups in first-appearance order and names materially changed repeats as variants. */
export function sectionNames(occurrences: SectionOccurrence[], signatures: string[][]): string[] {
  const letters = new Map<number, string>();
  const variants = new Map<number, { name: string; signature: string[] }[]>();
  return occurrences.map((occurrence, index) => {
    if (!letters.has(occurrence.group)) {
      const letter = String.fromCharCode(65 + letters.size);
      letters.set(occurrence.group, letter);
      variants.set(occurrence.group, [{ name: letter, signature: signatures[index]! }]);
      return letter;
    }
    const known = variants.get(occurrence.group)!;
    const match = known.find(
      (variant) => difference(variant.signature, signatures[index]!) <= 0.25,
    );
    if (match) return match.name;
    const name = `${letters.get(occurrence.group)!}${known.length + 1}`;
    known.push({ name, signature: signatures[index]! });
    return name;
  });
}
