import { chmod } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ApiErrorResponse,
  CreateJobResponse,
  HealthResponse,
  JobStatusResponse,
} from '@streusel/shared';
import { FsUploadStorage } from './jobs/storage.js';
import { buildServer } from './server.js';
import { FsTrackStorage } from './tracks/storage.js';
import {
  captureLogs,
  listUploads,
  MemoryJobsRepo,
  multipart,
  tempStorageDir,
  testConfig,
  wavBytes,
  writeReadyManifest,
} from './test-helpers.js';

async function setup(env: Record<string, string> = {}) {
  const dir = await tempStorageDir();
  if (env.MODELS_READY !== 'false') await writeReadyManifest(dir);
  const repo = new MemoryJobsRepo();
  const logs = captureLogs();
  const tracks = new FsTrackStorage(dir);
  await tracks.ensureReady();
  const app = await buildServer({
    config: testConfig(env, dir),
    repo,
    storage: new FsUploadStorage(dir),
    tracks,
    logStream: logs.stream,
  });
  return { app, repo, dir, logs };
}

describe('GET /health', () => {
  it('reports the release it was started with', async () => {
    const { app } = await setup();
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(HealthResponse.parse(res.json())).toEqual({
      status: 'ok',
      service: 'api',
      release: 'test-sha',
    });
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('returns 503 unavailable when the database is down', async () => {
    const { app, repo } = await setup();
    repo.failPing = true;
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ status: 'unavailable', release: 'test-sha' });
  });

  it('returns 503 unavailable when the tracks folder is not writable', async () => {
    const dir = await tempStorageDir();
    const repo = new MemoryJobsRepo();
    const app = await buildServer({
      config: testConfig({}, dir),
      repo,
      storage: new FsUploadStorage(dir),
      tracks: new FsTrackStorage('/dev/null/not-a-directory'),
    });
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ status: 'unavailable', release: 'test-sha' });
  });
  it.skipIf(process.getuid?.() === 0)(
    'returns 503 unavailable when the patterns folder is not writable',
    async () => {
      const dir = await tempStorageDir();
      const tracks = new FsTrackStorage(dir);
      await tracks.ensureReady();
      await chmod(join(dir, 'patterns'), 0o500);
      const app = await buildServer({
        config: testConfig({}, dir),
        repo: new MemoryJobsRepo(),
        storage: new FsUploadStorage(dir),
        tracks,
      });
      const res = await app.inject({ method: 'GET', url: '/health' });
      await chmod(join(dir, 'patterns'), 0o755);
      expect(res.statusCode).toBe(503);
    },
  );
});

describe('POST /jobs', () => {
  it('reports model setup state and gives disabled precedence', async () => {
    const missing = await setup({ MODELS_READY: 'false' });
    expect((await missing.app.inject({ method: 'GET', url: '/jobs/status' })).json()).toEqual({
      state: 'not_set_up',
    });
    const disabled = await setup({ MODELS_READY: 'false', CONVERSION_ENABLED: 'false' });
    expect((await disabled.app.inject({ method: 'GET', url: '/jobs/status' })).json()).toEqual({
      state: 'disabled',
    });
    const ready = await setup();
    expect((await ready.app.inject({ method: 'GET', url: '/jobs/status' })).json()).toEqual({
      state: 'ready',
    });
  });

  it('refuses an upload before reading its body when models are not set up', async () => {
    const { app, repo, dir } = await setup({ MODELS_READY: 'false' });
    const res = await app.inject({
      method: 'POST',
      url: '/jobs',
      ...multipart('must-not-be-read.wav', wavBytes()),
    });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ error: 'conversion_not_set_up' });
    expect(repo.rows.size).toBe(0);
    expect(await listUploads(dir)).toEqual([]);
  });

  it('stores the upload and queues a job', async () => {
    const { app, repo, dir } = await setup();
    const res = await app.inject({
      method: 'POST',
      url: '/jobs',
      ...multipart('a.wav', wavBytes(2048)),
    });
    expect(res.statusCode).toBe(201);
    const { jobId } = CreateJobResponse.parse(res.json());
    const row = repo.rows.get(jobId)!;
    expect(row).toMatchObject({
      status: 'queued',
      format: 'wav',
      byte_size: 2060,
      upload_key: `uploads/${jobId}`,
    });
    expect(await listUploads(dir)).toEqual([jobId]);
  });

  it('never logs the filename', async () => {
    const { app, logs } = await setup();
    const res = await app.inject({
      method: 'POST',
      url: '/jobs',
      ...multipart('Some Artist - Secret Song.mp3', wavBytes()),
    });
    expect(res.statusCode).toBe(201);
    const all = logs.lines.join('\n');
    expect(all).toContain('Job created');
    expect(all).not.toMatch(/Some Artist|Secret Song/);
  });

  it('detects the format from the bytes, not the filename', async () => {
    const { app, dir } = await setup();
    const res = await app.inject({
      method: 'POST',
      url: '/jobs',
      ...multipart('song.mp3', Buffer.from('this is not audio at all')),
    });
    expect(res.statusCode).toBe(415);
    expect(ApiErrorResponse.parse(res.json())).toEqual({ error: 'unsupported_format' });
    expect(await listUploads(dir)).toEqual([]);
  });

  it('rejects formats the operator has not enabled', async () => {
    const { app } = await setup({ ACCEPTED_FORMATS: 'flac' });
    const res = await app.inject({
      method: 'POST',
      url: '/jobs',
      ...multipart('a.wav', wavBytes()),
    });
    expect(res.statusCode).toBe(415);
  });

  it('rejects uploads over MAX_UPLOAD_MB and leaves no file behind', async () => {
    const { app, repo, dir } = await setup({ MAX_UPLOAD_MB: '1' });
    const res = await app.inject({
      method: 'POST',
      url: '/jobs',
      ...multipart('big.wav', wavBytes(1.5 * 1024 * 1024)),
    });
    expect(res.statusCode).toBe(413);
    expect(res.json()).toEqual({ error: 'too_large' });
    expect(repo.rows.size).toBe(0);
    expect(await listUploads(dir)).toEqual([]);
  });

  it('returns 503 when conversion is switched off', async () => {
    const { app, dir } = await setup({ CONVERSION_ENABLED: 'false' });
    const res = await app.inject({
      method: 'POST',
      url: '/jobs',
      ...multipart('a.wav', wavBytes()),
    });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ error: 'conversion_disabled' });
    expect(await listUploads(dir)).toEqual([]);
  });

  it('rate-limits uploads per IP', async () => {
    const { app } = await setup({ RATE_LIMIT_PER_IP: '2' });
    const send = () =>
      app.inject({ method: 'POST', url: '/jobs', ...multipart('a.wav', wavBytes()) });
    expect((await send()).statusCode).toBe(201);
    expect((await send()).statusCode).toBe(201);
    const third = await send();
    expect(third.statusCode).toBe(429);
    expect(third.json()).toMatchObject({ error: 'rate_limited' });
  });

  it('rejects a request with no file', async () => {
    const { app } = await setup();
    const res = await app.inject({ method: 'POST', url: '/jobs', payload: {} });
    expect(res.statusCode).toBe(400);
  });
});

describe('GET /jobs/:id', () => {
  it('returns the job status', async () => {
    const { app } = await setup();
    const created = await app.inject({
      method: 'POST',
      url: '/jobs',
      ...multipart('a.wav', wavBytes()),
    });
    const { jobId } = created.json();
    const res = await app.inject({ method: 'GET', url: `/jobs/${jobId}` });
    expect(JobStatusResponse.parse(res.json())).toEqual({
      jobId,
      status: 'queued',
      stage: null,
      error: null,
      result: null,
    });
  });

  it('returns 404 for unknown and malformed ids', async () => {
    const { app } = await setup();
    for (const id of ['3f1c1b3e-8a1e-4c55-9d43-1b2f5d6e7a8b', 'not-a-uuid']) {
      const res = await app.inject({ method: 'GET', url: `/jobs/${id}` });
      expect(res.statusCode).toBe(404);
      expect(res.json()).toEqual({ error: 'not_found' });
    }
  });
});

describe('no authentication (#57)', () => {
  it('serves every route without a token, and ignores a leftover OPERATOR_TOKEN or header', async () => {
    const { app } = await setup({ OPERATOR_TOKEN: 'a-long-operator-token-123' });
    const { payload, headers } = multipart('a.wav', wavBytes());
    const created = await app.inject({ method: 'POST', url: '/jobs', payload, headers });
    expect(created.statusCode).toBe(201);
    const withHeader = await app.inject({
      method: 'GET',
      url: '/jobs/not-a-uuid',
      headers: { 'x-operator-token': 'anything' },
    });
    expect(withHeader.statusCode).toBe(404);
  });
});
