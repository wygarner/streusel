import {
  ApiErrorResponse,
  CreateJobResponse,
  JobStatusResponse,
  type ApiErrorCode,
  type JobId,
} from '@streusel/shared';
import { readStored, removeStored, STORAGE_KEYS, writeStored } from '../lib/storage';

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

/** The API answered 401: the installation has an operator token and ours is missing or wrong. */
export class OperatorTokenRequired extends Error {
  override name = 'OperatorTokenRequired';
}

export const API_BASE = import.meta.env.VITE_API_BASE ?? '/api';

/** The browser sends this name in the multipart header instead of the user's filename. */
export const UPLOAD_FILENAME = 'audio';

export const operatorToken = {
  get: () => readStored(STORAGE_KEYS.operatorToken),
  set: (token: string) => writeStored(STORAGE_KEYS.operatorToken, token),
  clear: () => removeStored(STORAGE_KEYS.operatorToken),
};

/** Headers every API call sends: the operator token, if any, and the ngrok header. */
export function apiHeaders(init?: HeadersInit): Headers {
  const headers = new Headers(init);
  const token = operatorToken.get();
  if (token) headers.set('x-operator-token', token);
  // The hosted instance sits behind ngrok: never get its HTML interstitial instead of JSON.
  headers.set('ngrok-skip-browser-warning', '1');
  return headers;
}

/** Turns a failed (non-2xx) response into its error. 401 is the operator gate, never the AI provider. */
export async function failure(res: Response): Promise<Error> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // Non-JSON body: bad_response.
  }
  if (res.status === 401) return new OperatorTokenRequired();
  const parsed = ApiErrorResponse.safeParse(body);
  return new ApiError(parsed.success ? parsed.data.error : 'bad_response', res.status);
}

/** One API call: operator token, ngrok header, JSON error codes, and schema-checked success body. */
export async function request<T>(
  path: string,
  init: RequestInit,
  schema: { safeParse(v: unknown): { success: true; data: T } | { success: false } },
): Promise<T> {
  const headers = apiHeaders(init.headers);

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  } catch {
    throw new ApiError('network');
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // Non-JSON body: handled below.
  }
  if (res.status === 401) throw new OperatorTokenRequired();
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
