// localStorage that never throws (private windows, blocked storage). Values the app keeps here:
// configuration-and-secrets.md § Browser storage.

export const STORAGE_KEYS = {
  /** Side nav collapsed ('1') or expanded ('0'). A UI preference: not sensitive. */
  navCollapsed: 'streusel.navCollapsed',
  /** Create's side panel width, a percentage (20–50). A UI preference: not sensitive (#46). */
  createPanelSize: 'streusel.createPanelSize',
  /** Create's side panel shown ('1') or hidden ('0'). A UI preference: not sensitive (#46). */
  createPanelOpen: 'streusel.createPanelOpen',
  /** Create's Keys drawer shown ('1') or hidden ('0'). A UI preference: not sensitive (#100). */
  keysOpen: 'streusel.keysOpen',
  /** The Keys drawer's height in px (clamped on read). A UI preference: not sensitive (#100). */
  keysHeight: 'streusel.keysHeight',
  /**
   * Keys settings as JSON: sound, root, scale, chord mode, octave (and, from PR 4, recording settings).
   * UI preferences only: never notes, takes or code (#100).
   */
  keysSettings: 'streusel.keysSettings',
  /** Create's editor hover docs on ('1') or off ('0'); anything else is on. A UI preference (#178). */
  hoverDocs: 'streusel.hoverDocs',
} as const;

/**
 * Secrets earlier versions kept and this one must not (#57): the browser-held Anthropic key (#8), replaced
 * by the server's key, and the operator token, removed with authentication. Removed at startup so an
 * old secret doesn't linger in this browser.
 */
export const RETIRED_KEYS = ['streusel.anthropicKey', 'streusel.operatorToken'] as const;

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
