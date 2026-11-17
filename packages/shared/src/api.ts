import { z } from 'zod';
import { JobErrorCode, JobStage, JobStatus } from './jobs.js';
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

/** `GET /health` on every service. `release` is the deployed commit SHA, checked by deploy verification. */
export const HealthResponse = z.object({
  status: z.literal('ok'),
  service: z.string(),
  release: z.string(),
});
export type HealthResponse = z.infer<typeof HealthResponse>;
