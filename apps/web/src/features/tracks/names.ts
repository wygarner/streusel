// Generated track names (saved-tracks task brief E6). Built from the local clock only, never from an
// uploaded file. `:` isn't allowed in names (E5), so times read 14.32.

const pad = (n: number) => String(n).padStart(2, '0');

function stamp(now: Date): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}.${pad(now.getMinutes())}`;
}

/** The name an auto-saved conversion gets, e.g. `Import 2026-11-18 14.32`. */
export const importName = (now = new Date()) => `Import ${stamp(now)}`;

/** The name suggested the first time a new track is saved, e.g. `Track 2026-11-18 14.32`. */
export const trackName = (now = new Date()) => `Track ${stamp(now)}`;

/** The name suggested when saving a copy of an import, e.g. `Import 2026-11-18 14.32 edit`. */
export const importCopyName = (importName: string) => `${importName} edit`.slice(0, 100).trimEnd();
