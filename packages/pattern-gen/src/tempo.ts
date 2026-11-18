import type { NoteEvent } from '@streusel/shared';

export const FALLBACK_BPM = 120;

/** Derived tempos are folded into one octave so each interval maps to exactly one candidate. */
const MIN_BPM = 80;
const MAX_BPM = 160;
const MIN_ONSETS = 8;
const MIN_PEAK_SHARE = 0.25;
const MIN_IOI_SEC = 0.1;
const MAX_IOI_SEC = 2;

export interface TempoChoice {
  bpm: number;
  source: 'result' | 'derived' | 'fallback';
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function chooseTempo(tempoBpm: number | null, notes: readonly NoteEvent[]): TempoChoice {
  if (tempoBpm !== null) return { bpm: round2(tempoBpm), source: 'result' };
  const derived = deriveTempo(notes);
  return derived === null
    ? { bpm: FALLBACK_BPM, source: 'fallback' }
    : { bpm: round2(derived), source: 'derived' };
}

function fold(bpm: number): number {
  let b = bpm;
  while (b >= MAX_BPM) b /= 2;
  while (b < MIN_BPM) b *= 2;
  return b;
}

/**
 * Estimates a tempo from inter-onset intervals: each interval between distinct onsets becomes a BPM
 * candidate folded into [80, 160), and the densest 1-BPM neighbourhood wins. Returns null when there is
 * too little timing information for the estimate to mean anything.
 */
export function deriveTempo(notes: readonly NoteEvent[]): number | null {
  const onsets = [...new Set(notes.map((n) => Math.round(n.startSec * 1000)))]
    .sort((a, b) => a - b)
    .map((ms) => ms / 1000);
  if (onsets.length < MIN_ONSETS) return null;

  const candidates: number[] = [];
  for (let i = 1; i < onsets.length; i++) {
    const ioi = onsets[i]! - onsets[i - 1]!;
    if (ioi >= MIN_IOI_SEC && ioi <= MAX_IOI_SEC) candidates.push(fold(60 / ioi));
  }
  if (candidates.length === 0) return null;

  let best: { center: number; members: number[] } | null = null;
  for (let center = MIN_BPM; center < MAX_BPM; center++) {
    const members = candidates.filter((c) => Math.abs(c - center) <= 1.5);
    if (!best || members.length > best.members.length) best = { center, members };
  }
  if (!best || best.members.length / candidates.length < MIN_PEAK_SHARE) return null;
  return best.members.reduce((a, b) => a + b, 0) / best.members.length;
}
