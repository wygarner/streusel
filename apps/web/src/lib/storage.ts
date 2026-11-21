// localStorage that never throws (private windows, blocked storage). Values the app keeps here:
// configuration-and-secrets.md § Browser storage.

export const STORAGE_KEYS = {
  operatorToken: 'streusel.operatorToken',
  /** Side nav collapsed ('1') or expanded ('0'). A UI preference: not sensitive. */
  navCollapsed: 'streusel.navCollapsed',
  /** Create's side panel width, a percentage (20–50). A UI preference: not sensitive (#46). */
  createPanelSize: 'streusel.createPanelSize',
  /** Create's side panel shown ('1') or hidden ('0'). A UI preference: not sensitive (#46). */
  createPanelOpen: 'streusel.createPanelOpen',
} as const;

/**
 * Values earlier versions kept and this one must not: the browser-held Anthropic key (#8), replaced by
 * the server's key (#57). Removed at startup so an old key doesn't linger in this browser.
 */
export const RETIRED_KEYS = ['streusel.anthropicKey'] as const;

export function removeRetired(): void {
  for (const key of RETIRED_KEYS) removeStored(key);
}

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
