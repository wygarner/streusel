import {
  ApiErrorResponse,
  CreateJobResponse,
  ConversionStatusResponse,
  JobStatusResponse,
  type ApiErrorCode,
  type JobId,
} from '@streusel/shared';

/** Errors the client can surface, on top of the API's own codes. */
export type ClientErrorCode = ApiErrorCode | 'network' | 'bad_response';

export class ApiError extends Error {
  override name = 'ApiError';
  constructor(
    readonly code: ClientErrorCode,
    readonly status?: number,
  ) {
    super(code);
  }
}

export const API_BASE = import.meta.env.VITE_API_BASE ?? '/api';

/** The browser sends this name in the multipart header instead of the user's filename. */
export const UPLOAD_FILENAME = 'audio';

/** Turns a failed (non-2xx) response into its error code. There is no authentication (#57). */
export async function failure(res: Response): Promise<Error> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // Non-JSON body: bad_response.
  }
  const parsed = ApiErrorResponse.safeParse(body);
  return new ApiError(parsed.success ? parsed.data.error : 'bad_response', res.status);
}

/** One same-origin API call: JSON error codes and a schema-checked success body. */
export async function request<T>(
  path: string,
  init: RequestInit,
  schema: { safeParse(v: unknown): { success: true; data: T } | { success: false } },
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, init);
  } catch {
    throw new ApiError('network');
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // Non-JSON body: handled below.
  }
  if (res.status === 204) {
    // No content (DELETE): the schema must accept `undefined`.
    const empty = schema.safeParse(undefined);
    if (!empty.success) throw new ApiError('bad_response', 204);
    return empty.data;
  }
  if (!res.ok) {
    const parsed = ApiErrorResponse.safeParse(body);
    throw new ApiError(parsed.success ? parsed.data.error : 'bad_response', res.status);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new ApiError('bad_response', res.status);
  return parsed.data;
}

/** Uploads audio. The original filename never leaves the page: the part is always named `audio`. */
export async function createJob(file: Blob): Promise<JobId> {
  const form = new FormData();
  form.append('file', file, UPLOAD_FILENAME);
  const { jobId } = await request('/jobs', { method: 'POST', body: form }, CreateJobResponse);
  return jobId;
}

export function getJob(jobId: JobId): Promise<JobStatusResponse> {
  return request(`/jobs/${encodeURIComponent(jobId)}`, { method: 'GET' }, JobStatusResponse);
}

export function getConversionStatus() {
  return request('/jobs/status', { method: 'GET' }, ConversionStatusResponse);
}
