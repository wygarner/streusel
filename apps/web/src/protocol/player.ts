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

/** Parent → player. Only editor text ever crosses: never keys, tokens, or app state. */
export const ParentToPlayer = z.discriminatedUnion('type', [
  z.object({ v, type: z.literal('evaluate'), id, code: z.string().max(1_000_000) }),
  z.object({ v, type: z.literal('preview'), id, group: GroupId, name: SoundName }),
  z.object({ v, type: z.literal('stop') }),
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
  z.object({ v, type: z.literal('playing'), id }),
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
