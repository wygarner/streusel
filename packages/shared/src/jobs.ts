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
 * Stems the worker can report. `guitar` and `piano` come from Demucs htdemucs_6s (#66). `vocals` is
 * separated but never transcribed since #66; results from older workers may still carry vocal notes.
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
