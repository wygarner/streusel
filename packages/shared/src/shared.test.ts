import { describe, expect, it } from 'vitest';
import {
  ConversionResult,
  CreateImportTrackRequest,
  CreateLibraryTrackRequest,
  NoteEvent,
  parseOperatorSettings,
  RenameTrackRequest,
  Track,
  TrackListResponse,
  TrackName,
} from './index.js';

describe('NoteEvent', () => {
  it('accepts a pitched note and a drum hit', () => {
    expect(
      NoteEvent.parse({
        kind: 'pitched',
        stem: 'bass',
        startSec: 0,
        endSec: 0.5,
        midi: 36,
        velocity: 0.8,
      }),
    ).toMatchObject({ midi: 36 });
    expect(
      NoteEvent.parse({ kind: 'drum', stem: 'drums', startSec: 1, hit: 'kick', velocity: 1 }),
    ).toMatchObject({ hit: 'kick' });
  });

  it('rejects a pitched note that ends before it starts', () => {
    expect(() =>
      NoteEvent.parse({
        kind: 'pitched',
        stem: 'bass',
        startSec: 1,
        endSec: 0.5,
        midi: 36,
        velocity: 1,
      }),
    ).toThrow();
  });

  it('rejects out-of-range MIDI pitches', () => {
    expect(() =>
      NoteEvent.parse({
        kind: 'pitched',
        stem: 'other',
        startSec: 0,
        endSec: 1,
        midi: 128,
        velocity: 1,
      }),
    ).toThrow();
  });

  it('parses an empty conversion result', () => {
    expect(ConversionResult.parse({ durationSec: 0, tempoBpm: null, notes: [] }).notes).toEqual([]);
  });
});

describe('track contracts', () => {
  it('normalizes safe track names', () => {
    expect(TrackName.parse('  Cafe\u0301 loop  ')).toBe('Caf\u00e9 loop');
  });

  it.each([
    '',
    '.hidden',
    'trailing.',
    'a/b',
    'a\\b',
    'bad:name',
    'bad*name',
    'bad?name',
    'bad"name',
    'bad<name',
    'bad>name',
    'bad|name',
    'bad\u0000name',
    'x'.repeat(101),
  ])('rejects unsafe name %j', (name) => {
    expect(TrackName.safeParse(name).success).toBe(false);
  });

  it('round-trips every track request and response shape', () => {
    expect(CreateLibraryTrackRequest.parse({ name: 'Loop', code: 's("bd")' })).toEqual({
      name: 'Loop',
      code: 's("bd")',
    });
    expect(
      CreateImportTrackRequest.parse({
        jobId: '3f1c1b3e-8a1e-4c55-9d43-1b2f5d6e7a8b',
        name: 'Import',
        code: 'note("c3")',
      }),
    ).toMatchObject({ name: 'Import' });
    expect(RenameTrackRequest.parse({ name: 'Renamed' })).toEqual({ name: 'Renamed' });
    const summary = {
      section: 'library' as const,
      name: 'Loop',
      savedAt: '2026-11-19T12:00:00.000Z',
    };
    expect(TrackListResponse.parse({ tracks: [summary] }).tracks).toEqual([summary]);
    expect(Track.parse({ ...summary, code: 's("bd")' }).code).toBe('s("bd")');
  });
});

describe('parseOperatorSettings', () => {
  it('applies defaults when nothing is set', () => {
    const s = parseOperatorSettings({});
    expect(s.CONVERSION_ENABLED).toBe(true);
    expect(s.MAX_UPLOAD_MB).toBe(50);
    expect(s.ACCEPTED_FORMATS).toEqual(['wav', 'mp3', 'flac', 'ogg']);
    expect(s.WORKER_DEVICE).toBe('auto');
    expect(s.OPERATOR_TOKEN).toBeUndefined();
  });

  it('turns conversion off with the string "false"', () => {
    expect(parseOperatorSettings({ CONVERSION_ENABLED: 'false' }).CONVERSION_ENABLED).toBe(false);
  });

  it('rejects a short operator token', () => {
    expect(() => parseOperatorSettings({ OPERATOR_TOKEN: 'short' })).toThrow();
  });
});
