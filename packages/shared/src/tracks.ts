import { z } from 'zod';

export const TRACK_SECTIONS = ['library', 'imports', 'patterns'] as const;
export const TrackSection = z.enum(TRACK_SECTIONS);
export type TrackSection = z.infer<typeof TrackSection>;

const FORBIDDEN_NAME_CHARACTERS = /[\\/:*?"<>|]|\p{Cc}/u;

export const TrackName = z
  .string()
  .transform((value) => value.normalize('NFC').trim())
  .pipe(
    z
      .string()
      .min(1)
      .max(100)
      .refine((value) => !FORBIDDEN_NAME_CHARACTERS.test(value))
      .refine((value) => !value.startsWith('.'))
      .refine((value) => !/[. ]$/u.test(value)),
  );
export type TrackName = z.infer<typeof TrackName>;

export const MAX_TRACK_BYTES = 256 * 1024;
export const MAX_TRACKS_PER_SECTION = 2_000;

export const TrackCode = z
  .string()
  .refine((value) => new TextEncoder().encode(value).length <= MAX_TRACK_BYTES);

export const TrackSummary = z.object({
  section: TrackSection,
  name: TrackName,
  savedAt: z.iso.datetime(),
});
export type TrackSummary = z.infer<typeof TrackSummary>;

export const Track = TrackSummary.extend({ code: TrackCode });
export type Track = z.infer<typeof Track>;

export const TrackListResponse = z.object({ tracks: z.array(TrackSummary) });
export type TrackListResponse = z.infer<typeof TrackListResponse>;

export const CreateLibraryTrackRequest = z.object({ name: TrackName, code: TrackCode });
export type CreateLibraryTrackRequest = z.infer<typeof CreateLibraryTrackRequest>;

export const CreateImportTrackRequest = z.object({
  jobId: z.uuid(),
  name: TrackName,
  code: TrackCode,
});
export type CreateImportTrackRequest = z.infer<typeof CreateImportTrackRequest>;

export const OverwriteTrackRequest = z.object({ code: TrackCode });
export type OverwriteTrackRequest = z.infer<typeof OverwriteTrackRequest>;

export const RenameTrackRequest = z.object({ name: TrackName });
export type RenameTrackRequest = z.infer<typeof RenameTrackRequest>;

// Patterns (#46): user-saved snippets in their own section. Write-once: create, rename, delete.

/** The pattern list shows at most this many non-blank lines from the start of each pattern. */
export const PATTERN_PREVIEW_LINES = 2;
/** And at most this many characters in total. */
export const PATTERN_PREVIEW_MAX = 160;

export const PatternSummary = TrackSummary.extend({
  section: z.literal('patterns'),
  preview: z.string().max(PATTERN_PREVIEW_MAX),
});
export type PatternSummary = z.infer<typeof PatternSummary>;

export const PatternListResponse = z.object({ tracks: z.array(PatternSummary) });
export type PatternListResponse = z.infer<typeof PatternListResponse>;

export const CreatePatternRequest = z.object({ name: TrackName, code: TrackCode });
export type CreatePatternRequest = z.infer<typeof CreatePatternRequest>;

/** The first non-blank lines of `code`, trimmed at the end, capped at PATTERN_PREVIEW_MAX characters. */
export function patternPreview(code: string): string {
  const lines = code
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0)
    .slice(0, PATTERN_PREVIEW_LINES);
  // Cap by string length (what the schema checks) without splitting a surrogate pair.
  let preview = '';
  for (const char of lines.join('\n')) {
    if (preview.length + char.length > PATTERN_PREVIEW_MAX) break;
    preview += char;
  }
  return preview;
}
