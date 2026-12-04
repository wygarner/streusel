import { z } from 'zod';
import { AI_FAILURE_CODES } from './ai.js';
import { JOB_ERROR_CODES, JobErrorCode, JobStage, JobStatus } from './jobs.js';
import { ConversionResult } from './notes.js';

export const JobId = z.uuid();
export type JobId = z.infer<typeof JobId>;

/** `POST /jobs` (multipart upload) response. */
export const CreateJobResponse = z.object({ jobId: JobId });
export type CreateJobResponse = z.infer<typeof CreateJobResponse>;

/** `GET /jobs/:id` response. `result` is present only when `status` is `succeeded`. */
export const JobStatusResponse = z.object({
  jobId: JobId,
  status: JobStatus,
  stage: JobStage.nullable(),
  error: JobErrorCode.nullable(),
  result: ConversionResult.nullable(),
});
export type JobStatusResponse = z.infer<typeof JobStatusResponse>;

/**
 * `GET /health` on every service. `release` is the deployed commit SHA, checked by deploy verification.
 * `unavailable` (HTTP 503) means a dependency such as the database is unreachable.
 */
export const HealthResponse = z.object({
  status: z.enum(['ok', 'unavailable']),
  service: z.string(),
  release: z.string(),
});
export type HealthResponse = z.infer<typeof HealthResponse>;

/** Error codes any API route can return, on top of the job error codes. */
export const API_ERROR_CODES = [
  ...JOB_ERROR_CODES,
  'bad_request',
  'not_found',
  'unauthorized',
  'rate_limited',
  'invalid_name',
  'name_taken',
  'read_only',
  'not_ready',
  'already_imported',
  'tracks_full',
  'tracks_unavailable',
  'conversion_not_set_up',
  ...AI_FAILURE_CODES,
] as const;
export const ApiErrorCode = z.enum(API_ERROR_CODES);
export type ApiErrorCode = z.infer<typeof ApiErrorCode>;

/** Body of every non-2xx API response. */
export const ApiErrorResponse = z.object({ error: ApiErrorCode });
export type ApiErrorResponse = z.infer<typeof ApiErrorResponse>;
