import { describe, expect, it } from 'vitest';
import {
  MAX_TRACK_BYTES,
  PatternListResponse,
  Track,
  TrackListResponse,
  TrackSummary,
} from '@streusel/shared';
import { FsUploadStorage } from '../jobs/storage.js';
import { buildServer } from '../server.js';
import { captureLogs, MemoryJobsRepo, tempStorageDir, testConfig } from '../test-helpers.js';
import { FsTrackStorage } from './storage.js';

async function setup(env: Record<string, string> = {}) {
  const dir = await tempStorageDir();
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
  return { app, repo, tracks, logs };
}

describe('track routes', () => {
  it('creates, lists, reads, overwrites, renames and deletes a Library track', async () => {
    const { app } = await setup();
    const created = await app.inject({
      method: 'POST',
      url: '/tracks/library',
      payload: { name: 'Loop', code: 's("bd")' },
    });
    expect(created.statusCode).toBe(201);
    expect(TrackSummary.parse(created.json()).name).toBe('Loop');
    expect(
      TrackListResponse.parse((await app.inject({ method: 'GET', url: '/tracks/library' })).json())
        .tracks,
    ).toHaveLength(1);
    expect(
      Track.parse((await app.inject({ method: 'GET', url: '/tracks/library/Loop' })).json()).code,
    ).toBe('s("bd")');
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: '/tracks/library/Loop',
          payload: { code: 's("sd")' },
        })
      ).statusCode,
    ).toBe(200);
    const renamed = await app.inject({
      method: 'PATCH',
      url: '/tracks/library/Loop',
      payload: { name: 'Renamed' },
    });
    expect(renamed.json()).toMatchObject({ name: 'Renamed' });
    expect(
      (await app.inject({ method: 'DELETE', url: '/tracks/library/Renamed' })).statusCode,
    ).toBe(204);
    expect((await app.inject({ method: 'GET', url: '/tracks/library/Renamed' })).statusCode).toBe(
      404,
    );
  });

  it('returns contract errors for invalid names, collisions and oversized code', async () => {
    const { app } = await setup();
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/tracks/library',
          payload: { name: '../bad', code: '' },
        })
      ).json(),
    ).toEqual({ error: 'invalid_name' });
    await app.inject({
      method: 'POST',
      url: '/tracks/library',
      payload: { name: 'Loop', code: 'one' },
    });
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/tracks/library',
          payload: { name: 'loop', code: 'two' },
        })
      ).json(),
    ).toEqual({ error: 'name_taken' });
    const large = await app.inject({
      method: 'POST',
      url: '/tracks/library',
      payload: { name: 'Large', code: 'x'.repeat(MAX_TRACK_BYTES + 1) },
    });
    expect(large.statusCode).toBe(413);
    expect(large.json()).toEqual({ error: 'too_large' });
  });

  it('rejects unknown sections and makes imports read-only', async () => {
    const { app } = await setup();
    expect((await app.inject({ method: 'GET', url: '/tracks/unknown' })).statusCode).toBe(400);
    const readOnly = await app.inject({
      method: 'PUT',
      url: '/tracks/imports/Import',
      payload: { code: 'changed' },
    });
    expect(readOnly.statusCode).toBe(405);
    expect(readOnly.json()).toEqual({ error: 'read_only' });
  });

  it('creates one import only for a succeeded job and suffixes a name collision', async () => {
    const { app, repo, tracks } = await setup();
    const unknown = '3f1c1b3e-8a1e-4c55-9d43-1b2f5d6e7a8b';
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/tracks/imports',
          payload: { jobId: unknown, name: 'Import', code: 'one' },
        })
      ).json(),
    ).toEqual({ error: 'not_found' });

    await repo.create({ id: unknown, byteSize: 1, format: 'wav', uploadKey: `uploads/${unknown}` });
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/tracks/imports',
          payload: { jobId: unknown, name: 'Import', code: 'one' },
        })
      ).json(),
    ).toEqual({ error: 'not_ready' });

    repo.rows.get(unknown)!.status = 'succeeded';
    await tracks.create('imports', 'Import', 'existing');
    const created = await app.inject({
      method: 'POST',
      url: '/tracks/imports',
      payload: { jobId: unknown, name: 'Import', code: 'one' },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ name: 'Import (2)' });
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/tracks/imports',
          payload: { jobId: unknown, name: 'Again', code: 'two' },
        })
      ).json(),
    ).toEqual({ error: 'already_imported' });
    expect((await tracks.list('imports')).map((track) => track.name)).toEqual([
      'Import (2)',
      'Import',
    ]);
  });

  it('requires the operator token on track routes', async () => {
    const token = 'a-long-operator-token-123';
    const { app } = await setup({ OPERATOR_TOKEN: token });
    expect((await app.inject({ method: 'GET', url: '/tracks/library' })).statusCode).toBe(401);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/tracks/library',
          headers: { 'x-operator-token': token },
        })
      ).statusCode,
    ).toBe(200);
  });

  it('never logs track names, code or paths and logs the route pattern', async () => {
    const { app, logs } = await setup();
    await app.inject({
      method: 'POST',
      url: '/tracks/library',
      payload: { name: 'My Artist - Secret Song', code: 'SECRET_CODE_MARKER' },
    });
    await app.inject({ method: 'GET', url: '/tracks/library/My%20Artist%20-%20Secret%20Song' });
    const output = logs.lines.join('\n');
    expect(output).not.toContain('My Artist');
    expect(output).not.toContain('Secret Song');
    expect(output).not.toContain('SECRET_CODE_MARKER');
    expect(output).not.toContain('/tracks/library/My');
    expect(output).toContain('/tracks/:section/:name');
  });

  it('creates, lists with preview, reads, renames and deletes a pattern', async () => {
    const { app } = await setup();
    const created = await app.inject({
      method: 'POST',
      url: '/tracks/patterns',
      payload: { name: 'Groove', code: '\ns("bd*4")\n.gain(0.8)\n.room(1)' },
    });
    expect(created.statusCode).toBe(201);
    expect(TrackSummary.parse(created.json())).toMatchObject({
      section: 'patterns',
      name: 'Groove',
    });
    const list = PatternListResponse.parse(
      (await app.inject({ method: 'GET', url: '/tracks/patterns' })).json(),
    );
    expect(list.tracks).toEqual([
      expect.objectContaining({ name: 'Groove', preview: 's("bd*4")\n.gain(0.8)' }),
    ]);
    expect(
      Track.parse((await app.inject({ method: 'GET', url: '/tracks/patterns/Groove' })).json())
        .code,
    ).toBe('\ns("bd*4")\n.gain(0.8)\n.room(1)');
    const renamed = await app.inject({
      method: 'PATCH',
      url: '/tracks/patterns/Groove',
      payload: { name: 'Beat' },
    });
    expect(renamed.json()).toMatchObject({ section: 'patterns', name: 'Beat' });
    expect((await app.inject({ method: 'DELETE', url: '/tracks/patterns/Beat' })).statusCode).toBe(
      204,
    );
    expect(
      PatternListResponse.parse(
        (await app.inject({ method: 'GET', url: '/tracks/patterns' })).json(),
      ).tracks,
    ).toEqual([]);
  });

  it('makes patterns write-once and returns contract errors', async () => {
    const { app, tracks } = await setup();
    await app.inject({
      method: 'POST',
      url: '/tracks/patterns',
      payload: { name: 'Groove', code: 'one' },
    });
    const taken = await app.inject({
      method: 'POST',
      url: '/tracks/patterns',
      payload: { name: 'GROOVE', code: 'two' },
    });
    expect(taken.statusCode).toBe(409);
    expect(taken.json()).toEqual({ error: 'name_taken' });
    const overwrite = await app.inject({
      method: 'PUT',
      url: '/tracks/patterns/Groove',
      payload: { code: 'changed' },
    });
    expect(overwrite.statusCode).toBe(405);
    expect(overwrite.json()).toEqual({ error: 'read_only' });
    expect((await tracks.read('patterns', 'Groove')).code).toBe('one');
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/tracks/patterns',
          payload: { name: 'a/b', code: '' },
        })
      ).json(),
    ).toEqual({ error: 'invalid_name' });
    const large = await app.inject({
      method: 'POST',
      url: '/tracks/patterns',
      payload: { name: 'Huge', code: 'x'.repeat(MAX_TRACK_BYTES + 1) },
    });
    expect(large.statusCode).toBe(413);
    // Library and Patterns never see each other's files.
    await app.inject({
      method: 'POST',
      url: '/tracks/library',
      payload: { name: 'Song', code: 's("bd")' },
    });
    expect(
      TrackListResponse.parse(
        (await app.inject({ method: 'GET', url: '/tracks/library' })).json(),
      ).tracks.map((t) => t.name),
    ).toEqual(['Song']);
    expect(
      PatternListResponse.parse(
        (await app.inject({ method: 'GET', url: '/tracks/patterns' })).json(),
      ).tracks.map((t) => t.name),
    ).toEqual(['Groove']);
  });

  it('never logs pattern names, code or previews', async () => {
    const { app, logs } = await setup();
    const name = 'My Artist - Secret Song';
    const encoded = encodeURIComponent(name);
    await app.inject({
      method: 'POST',
      url: '/tracks/patterns',
      payload: { name, code: 'SECRET_CODE_MARKER\nSECRET_PREVIEW_LINE' },
    });
    await app.inject({ method: 'POST', url: '/tracks/patterns', payload: { name, code: 'x' } });
    await app.inject({ method: 'GET', url: '/tracks/patterns' });
    await app.inject({ method: 'GET', url: `/tracks/patterns/${encoded}` });
    await app.inject({ method: 'PUT', url: `/tracks/patterns/${encoded}`, payload: { code: 'y' } });
    await app.inject({
      method: 'PATCH',
      url: `/tracks/patterns/${encoded}`,
      payload: { name: 'Another Secret Name' },
    });
    await app.inject({ method: 'DELETE', url: '/tracks/patterns/Another%20Secret%20Name' });
    const output = logs.lines.join('\n');
    for (const secret of [
      'My Artist',
      'Secret Song',
      'Another Secret',
      'SECRET_CODE_MARKER',
      'SECRET_PREVIEW_LINE',
      '/tracks/patterns/My',
    ]) {
      expect(output).not.toContain(secret);
    }
    expect(output).toContain('"section":"patterns"');
  });
});
