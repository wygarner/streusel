// localStorage that never throws (private windows, blocked storage). Values the app keeps here:
// configuration-and-secrets.md § Browser storage.

export const STORAGE_KEYS = {
  operatorToken: 'streusel.operatorToken',
  /** The user's own AI provider key (#8). Read only by features/ai/keyStore.ts. */
  anthropicKey: 'streusel.anthropicKey',
  /** Side nav collapsed ('1') or expanded ('0'). A UI preference: not sensitive. */
  navCollapsed: 'streusel.navCollapsed',
} as const;

export function readStored(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function writeStored(key: string, value: string): void {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    // Storage unavailable: the value lasts for this page only.
  }
}

export function removeStored(key: string): void {
  try {
    globalThis.localStorage?.removeItem(key);
  } catch {
    // Nothing to remove.
  }
}
