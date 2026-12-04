// The typed postMessage protocol between the app (parent) and the sandboxed player iframe.
// Shared by both sides; imports nothing that can evaluate code. See player-sandbox.md.
import {
  GRID_STEPS,
  GRIDS,
  MAX_BPM,
  MAX_CLIP_BARS,
  MAX_CLIP_STEPS,
  MIN_BPM,
  ROOTS,
  SCALE_IDS,
} from '@streusel/pattern-gen';
import { z } from 'zod';
import { GROUP_IDS } from '../sounds/sources';

const v = z.literal(1);
const id = z.string().min(1).max(64);
// The explicit escaped hyphen mirrors the reviewed wire-contract expression.
// eslint-disable-next-line no-useless-escape
export const SoundName = z.string().regex(/^[A-Za-z0-9_.\-]{1,64}$/);
export type SoundName = z.infer<typeof SoundName>;
export const GroupId = z.enum(GROUP_IDS);
export type GroupId = z.infer<typeof GroupId>;

export const CatalogEntry = z.object({
  name: SoundName,
  variants: z.number().int().min(1).max(1000).optional(),
  drums: z.array(SoundName).max(32).optional(),
});
export type CatalogEntry = z.infer<typeof CatalogEntry>;

export const CatalogGroup = z.discriminatedUnion('status', [
  z.object({ id: GroupId, status: z.literal('ok'), entries: z.array(CatalogEntry).max(3000) }),
  z.object({ id: GroupId, status: z.literal('unavailable') }),
]);
export type CatalogGroup = z.infer<typeof CatalogGroup>;

/** The id the transpiler gives a `slider(...)`: `slider_` plus its first argument's offset in the code. */
export const SliderId = z.string().regex(/^slider_\d{1,7}$/);
export type SliderId = z.infer<typeof SliderId>;
const finite = z.number().finite();
export const MAX_SLIDERS = 64;
const MAX_CODE_CHARS = 1_000_000;

/** A `slider(value, min, max, step?)` in the evaluated code. `from`/`to` are the value literal's offsets. */
export const SliderSpec = z
  .object({
    sliderId: SliderId,
    from: z.number().int().min(0).max(MAX_CODE_CHARS),
    to: z.number().int().min(1).max(MAX_CODE_CHARS),
    value: finite,
    min: finite,
    max: finite,
    step: finite.positive().optional(),
  })
  .refine((s) => s.from < s.to && s.min < s.max, { message: 'bad slider range' });
export type SliderSpec = z.infer<typeof SliderSpec>;

/** The most code ranges one `highlight` message may carry. */
export const MAX_HIGHLIGHTS = 256;
const offset = z.number().int().min(0).max(MAX_CODE_CHARS);
/** A `[from, to)` range of the evaluated code that is sounding now (#97). */
export const HighlightRange = z
  .tuple([offset, offset])
  .refine(([from, to]) => from < to, { message: 'bad range' });
export type HighlightRange = z.infer<typeof HighlightRange>;

/** Naturally pitched groups: Keys offers all of these, while curated sample exceptions live below. */
export const PITCHED_GROUP_IDS = [
  'synths',
  'zzfx',
  'piano',
  'vcsl',
  'uzu-wavetables',
  'gm',
] as const;
export const PitchedGroupId = z.enum(PITCHED_GROUP_IDS);
export type PitchedGroupId = z.infer<typeof PitchedGroupId>;

/**
 * An exact sound Keys may use: every bounded name in a naturally pitched group, plus explicitly
 * curated sample instruments. Do not widen a whole sample group to add one instrument (#113).
 */
export const KeysSound = z.union([
  z.object({ group: PitchedGroupId, name: SoundName }),
  z.object({ group: z.literal('dirt-samples'), name: z.literal('jvbass') }),
]);
export type KeysSound = z.infer<typeof KeysSound>;
export const KeysGroupId = z.enum([...PITCHED_GROUP_IDS, 'dirt-samples']);
export type KeysGroupId = z.infer<typeof KeysGroupId>;

/** Uses the wire-contract schema as the one eligibility source for the picker and player. */
export function isKeysSound(sound: { group: GroupId; name: string }): sound is KeysSound {
  return KeysSound.safeParse(sound).success;
}

/** Keys voices (one per held note) the player keeps at once; a new one beyond this steals the oldest. */
export const MAX_KEYS_VOICES = 64;
export const KeysVoice = z
  .number()
  .int()
  .min(0)
  .max(MAX_KEYS_VOICES - 1);
export const Midi = z.number().int().min(0).max(127);
/** Ids of Keys requests that get a reply (`keys-load`, `take`), like previews' `p…`. */
export const KEYS_ID = /^k\d{1,12}$/;
const keysId = z.string().regex(KEYS_ID);
/** A bounded run of clicks: count-in plus the longest fixed take (4 + 8 bars × 4 beats). */
export const MAX_METRONOME_BEATS = 36;
/** The longest clip or take, on the finest grid (#119). */
export const MAX_TAKE_STEPS = MAX_CLIP_STEPS;
const bpm = z.number().finite().min(MIN_BPM).max(MAX_BPM);
/** Epoch ms (`performance.timeOrigin + performance.now()`), the clock key events and the metronome share. */
const epochMs = z.number().finite().positive();

/**
 * A Keys take or clip as numbers only: the player writes its code itself (`takeCode`), as it does for
 * previews. `from` starts playback at that step; `loop` repeats it until `stop` or another take (#119).
 */
export const TakeMessage = z
  .object({
    v,
    type: z.literal('take'),
    id: keysId,
    group: KeysGroupId,
    name: SoundName,
    bpm,
    grid: z.enum(GRIDS),
    bars: z.number().int().min(1).max(MAX_CLIP_BARS),
    root: z.enum(ROOTS),
    scale: z.enum(SCALE_IDS),
    steps: z
      .array(
        z.array(z.object({ midi: Midi, len: z.number().int().min(1).max(MAX_TAKE_STEPS) })).max(8),
      )
      .max(MAX_TAKE_STEPS),
    from: z
      .number()
      .int()
      .min(0)
      .max(MAX_TAKE_STEPS - 1)
      .optional(),
    loop: z.boolean().optional(),
  })
  .refine(
    (t) =>
      t.steps.length === t.bars * GRID_STEPS[t.grid] &&
      t.steps.every((slot, i) => slot.every((n) => i + n.len <= t.steps.length)) &&
      (t.from ?? 0) < t.steps.length,
    { message: 'bad take shape' },
  )
  .refine((t) => isKeysSound(t), { message: 'sound is not eligible for Keys' });
export type TakeMessage = z.infer<typeof TakeMessage>;

/** Bounds of the `clock` message and seeks: far beyond any real session, small enough to stay exact. */
export const MAX_CLOCK_CYCLE = 1e7;
export const MAX_CLOCK_CPS = 10;
const cycle = z.number().finite().min(0).max(MAX_CLOCK_CYCLE);
/** A looped section: whole cycles `[start, end)`. */
const loop = z
  .object({ start: cycle.int(), end: cycle.int() })
  .refine((r) => r.start < r.end, { message: 'bad loop' });

/** Parent → player. Only editor text, and numbers taken from it, ever cross: never keys, tokens, or app state. */
export const ParentToPlayer = z.discriminatedUnion('type', [
  /** `from` (#173): the cycle to start at. Ignored when a track is already playing. */
  z.object({
    v,
    type: z.literal('evaluate'),
    id,
    code: z.string().max(MAX_CODE_CHARS),
    from: cycle.optional(),
    /** The section to loop. Like `from`, ignored when a track is already playing. */
    loop: loop.optional(),
    /**
     * Stop when the clock reaches this cycle, answering `stopped` with this id (#219: a clip audition
     * played once). Nothing at or after it starts.
     */
    until: cycle.optional(),
  }),
  /** Holds Create's playing track (#173), answered by `paused`. A player with none ignores it. */
  z.object({ v, type: z.literal('pause') }),
  /** Moves Create's playing track to a cycle, without re-evaluating (#173). */
  z.object({ v, type: z.literal('seek'), cycle, loop: loop.nullable() }),
  /**
   * Loops a section of Create's playing track from where it is, or stops looping. `until` (#219) sets
   * (a cycle) or clears (null) where it stops; left out, it is unchanged.
   */
  z.object({
    v,
    type: z.literal('loop'),
    loop: loop.nullable(),
    until: cycle.nullable().optional(),
  }),
  z.object({ v, type: z.literal('preview'), id, group: GroupId, name: SoundName }),
  z.object({ v, type: z.literal('stop') }),
  /** A dragged slider's new value. Create's player only; the preview players ignore it. */
  z.object({ v, type: z.literal('slider'), sliderId: SliderId, value: finite }),
  /**
   * Keys (#100), sent only to a preview-only player. Start a held note: one catalog sound, one MIDI note.
   * The same `voice` again releases its previous note first.
   */
  z
    .object({
      v,
      type: z.literal('key-on'),
      voice: KeysVoice,
      group: KeysGroupId,
      name: SoundName,
      midi: Midi,
    })
    .refine((m) => isKeysSound(m), { message: 'sound is not eligible for Keys' }),
  /** Release a held Keys note. */
  z.object({ v, type: z.literal('key-off'), voice: KeysVoice }),
  /** Load a Keys sound ahead of the first note. Answered by `loaded` or `error` with the same id. */
  z
    .object({ v, type: z.literal('keys-load'), id: keysId, group: KeysGroupId, name: SoundName })
    .refine((m) => isKeysSound(m), { message: 'sound is not eligible for Keys' }),
  /**
   * Keys metronome clicks at `bpm`, the first heard at `startAt` (epoch ms), accenting each bar's first
   * beat: `beats` clicks, or without `beats` continuously until `metronome-off`, `stop` or another
   * `metronome` (#119).
   */
  z.object({
    v,
    type: z.literal('metronome'),
    id: keysId,
    startAt: epochMs,
    bpm,
    beats: z.number().int().min(1).max(MAX_METRONOME_BEATS).optional(),
  }),
  /** Stops metronome clicks only: held notes and take playback go on (#119). */
  z.object({ v, type: z.literal('metronome-off') }),
  /**
   * Play a take or clip (answered by `playing`, then `stopped` with the same id when it ends; a looping
   * clip ends only on `stop` or another take).
   */
  TakeMessage,
]);
export type ParentToPlayer = z.infer<typeof ParentToPlayer>;

export const PLAYER_ERROR_CODES = [
  'eval',
  'audio_blocked',
  'internal',
  'sound_unavailable',
  'unknown_sound',
] as const;

/** Player → parent. */
export const PlayerToParent = z.discriminatedUnion('type', [
  z.object({ v, type: z.literal('ready') }),
  z.object({ v, type: z.literal('catalog'), groups: z.array(CatalogGroup).max(16) }),
  /**
   * `visual`: the evaluated code draws a Strudel visual, so Create shows the player below the editor.
   * `at` (Keys takes, #119): epoch ms when the take's first step is heard, for the clip editor's playhead.
   */
  z.object({
    v,
    type: z.literal('playing'),
    id,
    visual: z.boolean().optional(),
    at: epochMs.optional(),
  }),
  /**
   * Where Create's playing track is (#119), sent only by Create's player while an evaluation plays:
   * `cycle` is heard at epoch ms `at`, at `cps` cycles per second. A loop doesn't reset it. Untrusted numbers: Keys uses them only
   * to place a clip's default start on the track's bar line.
   */
  z.object({
    v,
    type: z.literal('clock'),
    id,
    at: epochMs,
    cycle,
    cps: z.number().finite().positive().max(MAX_CLOCK_CPS),
  }),
  /** The sliders in the code just evaluated (empty when there are none). Untrusted: rendered as numbers only. */
  z.object({
    v,
    type: z.literal('sliders'),
    id,
    sliders: z.array(SliderSpec).max(MAX_SLIDERS),
  }),
  /**
   * The ranges of the evaluated code that are sounding now, sent when they change (at most once per
   * frame). Untrusted numbers: the editor marks only text that still matches the evaluated code.
   */
  z.object({
    v,
    type: z.literal('highlight'),
    id,
    ranges: z.array(HighlightRange).max(MAX_HIGHLIGHTS),
  }),
  z.object({ v, type: z.literal('stopped'), id: id.optional() }),
  /** Create's track is held at `cycle` (#173). Untrusted: only where it is shown and resumes. */
  z.object({ v, type: z.literal('paused'), id, cycle }),
  /** A `keys-load` finished: the sound is ready to play without a wait (#100). */
  z.object({ v, type: z.literal('loaded'), id: keysId }),
  z.object({
    v,
    type: z.literal('error'),
    id: id.optional(),
    code: z.enum(PLAYER_ERROR_CODES),
    message: z.string().max(500),
  }),
]);
export type PlayerToParent = z.infer<typeof PlayerToParent>;

/**
 * The only way the parent sends to the player. Validates the message, then posts with targetOrigin '*'
 * (the only target that reaches an opaque origin), which is why nothing but editor text may be sent.
 */
export function sendToPlayer(target: Window, message: ParentToPlayer): void {
  target.postMessage(ParentToPlayer.parse(message), '*');
}

/** Accepts a message only from the given player window, with the opaque origin, and a valid shape. */
export function readFromPlayer(event: MessageEvent, player: Window | null): PlayerToParent | null {
  if (!player || event.source !== player || event.origin !== 'null') return null;
  const parsed = PlayerToParent.safeParse(event.data);
  return parsed.success ? parsed.data : null;
}

/** Player side: accepts a message only from the embedding parent, with a valid shape. */
export function readFromParent(event: MessageEvent, parent: Window): ParentToPlayer | null {
  if (event.source !== parent) return null;
  const parsed = ParentToPlayer.safeParse(event.data);
  return parsed.success ? parsed.data : null;
}

export function truncate(message: string, max = 500): string {
  return message.length > max ? `${message.slice(0, max - 1)}…` : message;
}
