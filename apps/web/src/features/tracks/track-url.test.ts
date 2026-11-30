import type { TrackSummary } from '@streusel/shared';
import { describe, expect, it } from 'vitest';
import { resolveTrackToken, sectionFromTrackToken, trackToken } from './track-url';

const summary = (section: 'library' | 'imports', name: string): TrackSummary => ({
  section,
  name,
  savedAt: '2026-11-30T12:00:00.000Z',
});

describe('track URL tokens', () => {
  it('is deterministic, section-specific, content-free and base64url-safe', async () => {
    const name = 'My Artist – Secret Track';
    const library = await trackToken('library', name);
    expect(library).toBe(await trackToken('library', name));
    expect(library).not.toBe(await trackToken('imports', name));
    expect(library).toMatch(/^l_[A-Za-z0-9_-]{43}$/);
    expect(library).not.toContain('Artist');
    expect(sectionFromTrackToken(library)).toBe('library');
  });

  it('normalizes equivalent Unicode names', async () => {
    expect(await trackToken('library', 'Cafe\u0301')).toBe(await trackToken('library', 'Café'));
  });

  it('rejects malformed tokens and resolves only an exact match in its section', async () => {
    const tracks = [summary('library', 'One'), summary('library', 'Two')];
    const token = await trackToken('library', 'Two');
    expect(await resolveTrackToken(token, tracks)).toEqual(tracks[1]);
    expect(await resolveTrackToken(await trackToken('imports', 'Two'), tracks)).toBeNull();
    expect(await resolveTrackToken(`${token.slice(0, -1)}x`, tracks)).toBeNull();
    expect(sectionFromTrackToken('l_not-a-digest')).toBeNull();
  });
});
