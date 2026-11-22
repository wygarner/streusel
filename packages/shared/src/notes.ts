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

/** A pitched note from a melodic stem. `vocals` only appears in results from workers before #66. */
export const PitchedNoteEvent = z
  .object({
    kind: z.literal('pitched'),
    stem: z.enum(['bass', 'vocals', 'other', 'guitar', 'piano']),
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

/** Most sections a result may carry, and the highest repeat group (letters A–Z). */
export const MAX_SECTIONS = 64;
export const MAX_SECTION_GROUP = 25;

/**
 * One stretch of the song (#66). Sections that repeat share a `group`; pattern-gen letters groups in
 * order of first appearance. Never a role such as "chorus".
 */
export const SongSection = z
  .object({
    startSec: seconds,
    endSec: seconds,
    group: z.number().int().min(0).max(MAX_SECTION_GROUP),
  })
  .refine((s) => s.endSec > s.startSec, { message: 'endSec must be after startSec' });
export type SongSection = z.infer<typeof SongSection>;

/**
 * What the worker writes to the job record on success. No audio, no file names. `downbeatSec` and
 * `sections` are optional (#66): results from older workers have neither, which means one section
 * with bar 1 at 0 s. JSON Schema can't express the ordering rule, so the worker checks it too
 * (`workers/convert/src/streusel_convert/contract.py`).
 */
export const ConversionResult = z
  .object({
    durationSec: seconds,
    tempoBpm: z.number().positive().nullable(),
    notes: z.array(NoteEvent),
    /** The first downbeat (bar 1, beat 1), or null when it couldn't be found. */
    downbeatSec: seconds.nullable().optional(),
    /** In song order, not overlapping. */
    sections: z.array(SongSection).max(MAX_SECTIONS).optional(),
  })
  .refine(
    (r) => (r.sections ?? []).every((s, i, all) => i === 0 || s.startSec >= all[i - 1]!.endSec),
    { message: 'sections must be in order and must not overlap' },
  );
export type ConversionResult = z.infer<typeof ConversionResult>;
