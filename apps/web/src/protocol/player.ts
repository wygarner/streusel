// The typed postMessage protocol between the app (parent) and the sandboxed player iframe.
// Shared by both sides; imports nothing that can evaluate code. See player-sandbox.md.
import { z } from 'zod';

const v = z.literal(1);
const id = z.string().min(1).max(64);

/** Parent → player. Only editor text ever crosses: never keys, tokens, or app state. */
export const ParentToPlayer = z.discriminatedUnion('type', [
  z.object({ v, type: z.literal('evaluate'), id, code: z.string().max(1_000_000) }),
  z.object({ v, type: z.literal('stop') }),
]);
export type ParentToPlayer = z.infer<typeof ParentToPlayer>;

export const PLAYER_ERROR_CODES = ['eval', 'audio_blocked', 'internal'] as const;

/** Player → parent. */
export const PlayerToParent = z.discriminatedUnion('type', [
  z.object({ v, type: z.literal('ready') }),
  z.object({ v, type: z.literal('playing'), id }),
  z.object({ v, type: z.literal('stopped') }),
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
