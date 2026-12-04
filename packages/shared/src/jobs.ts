import { z } from 'zod';

/** Lifecycle of a conversion job. `expired` means the result was swept after its retention window. */
export const JOB_STATUSES = ['queued', 'running', 'succeeded', 'failed', 'expired'] as const;
export const JobStatus = z.enum(JOB_STATUSES);
export type JobStatus = z.infer<typeof JobStatus>;

/** Worker stages while a job is `running`. Strudel code generation happens in the browser, not here. */
export const JOB_STAGES = ['separating', 'transcribing'] as const;
export const JobStage = z.enum(JOB_STAGES);
export type JobStage = z.infer<typeof JobStage>;

/**
 * Stems the result contract can report. The current four-stem worker emits drums, bass and other;
 * `guitar` and `piano` are forward-compatible for future workers (#81). `vocals` is retained for
 * older results but is separated without transcription by new workers.
 */
export const STEMS = ['drums', 'bass', 'vocals', 'other', 'guitar', 'piano'] as const;
export const Stem = z.enum(STEMS);
export type Stem = z.infer<typeof Stem>;

/** Why a job failed. Safe to show the user: none of these carry file names or audio details. */
export const JOB_ERROR_CODES = [
  'conversion_disabled',
  'unsupported_format',
  'too_large',
  'too_long',
  'worker_failed',
  'timeout',
] as const;
export const JobErrorCode = z.enum(JOB_ERROR_CODES);
export type JobErrorCode = z.infer<typeof JobErrorCode>;
