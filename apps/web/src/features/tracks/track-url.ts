import type { TrackSection, TrackSummary } from '@streusel/shared';

export type UrlTrackSection = Extract<TrackSection, 'library' | 'imports'>;

const PREFIX: Record<UrlTrackSection, 'l' | 'i'> = {
  library: 'l',
  imports: 'i',
};

const TOKEN = /^(l|i)_[A-Za-z0-9_-]{43}$/;

export function sectionFromTrackToken(token: string): UrlTrackSection | null {
  const match = TOKEN.exec(token);
  if (!match) return null;
  return match[1] === 'l' ? 'library' : 'imports';
}

function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** A content-free, deterministic navigation handle. It is not an authorization capability. */
export async function trackToken(section: UrlTrackSection, name: string): Promise<string> {
  const input = new TextEncoder().encode(`${section}\0${name.normalize('NFC')}`);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', input);
  return `${PREFIX[section]}_${base64url(new Uint8Array(digest))}`;
}

/** Finds an exact token match without ever putting the track name into the URL. */
export async function resolveTrackToken(
  token: string,
  tracks: readonly TrackSummary[],
): Promise<TrackSummary | null> {
  const section = sectionFromTrackToken(token);
  if (!section) return null;
  for (const track of tracks) {
    if (track.section === section && (await trackToken(section, track.name)) === token)
      return track;
  }
  return null;
}
