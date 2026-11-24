// The typed postMessage protocol between the app (parent) and the sandboxed player iframe.
// Shared by both sides; imports nothing that can evaluate code. See player-sandbox.md.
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

/** Parent → player. Only editor text, and numbers taken from it, ever cross: never keys, tokens, or app state. */
export const ParentToPlayer = z.discriminatedUnion('type', [
  z.object({ v, type: z.literal('evaluate'), id, code: z.string().max(MAX_CODE_CHARS) }),
  z.object({ v, type: z.literal('preview'), id, group: GroupId, name: SoundName }),
  z.object({ v, type: z.literal('stop') }),
  /** A dragged slider's new value. Create's player only; the preview players ignore it. */
  z.object({ v, type: z.literal('slider'), sliderId: SliderId, value: finite }),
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
  /** `visual`: the evaluated code draws a Strudel visual, so Create shows the player below the editor. */
  z.object({ v, type: z.literal('playing'), id, visual: z.boolean().optional() }),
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
