import { z } from 'zod';

/** Drum hits the worker can report. Maps to Strudel sample names in pattern-gen. */
export const DRUM_HITS = [
  'kick',
  'snare',
  'hihat',
  'openhat',
  'clap',
  'tom',
  'crash',
  'ride',
] as const;
export const DrumHit = z.enum(DRUM_HITS);
export type DrumHit = z.infer<typeof DrumHit>;

const seconds = z.number().nonnegative();
const velocity = z.number().min(0).max(1);

/** A pitched note from a melodic stem (bass, vocals, other). */
export const PitchedNoteEvent = z
  .object({
    kind: z.literal('pitched'),
    stem: z.enum(['bass', 'vocals', 'other']),
    startSec: seconds,
    endSec: seconds,
    midi: z.number().int().min(0).max(127),
    velocity,
  })
  .refine((n) => n.endSec > n.startSec, { message: 'endSec must be after startSec' });

/** A percussive hit from the drums stem. */
export const DrumHitEvent = z.object({
  kind: z.literal('drum'),
  stem: z.literal('drums'),
  startSec: seconds,
  hit: DrumHit,
  velocity,
});

export const NoteEvent = z.union([PitchedNoteEvent, DrumHitEvent]);
export type NoteEvent = z.infer<typeof NoteEvent>;

/** What the worker writes to the job record on success. No audio, no file names. */
export const ConversionResult = z.object({
  durationSec: seconds,
  tempoBpm: z.number().positive().nullable(),
  notes: z.array(NoteEvent),
});
export type ConversionResult = z.infer<typeof ConversionResult>;
