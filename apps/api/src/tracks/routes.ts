import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  CreateImportTrackRequest,
  CreateLibraryTrackRequest,
  CreatePatternRequest,
  MAX_TRACK_BYTES,
  OverwriteTrackRequest,
  RenameTrackRequest,
  TrackName,
  TrackSection,
  type ApiErrorCode,
  type ApiErrorResponse,
} from '@streusel/shared';
import type { JobsRepo } from '../jobs/repo.js';
import { TrackStorageError, type TrackStorage } from './storage.js';

export interface TrackRoutesDeps {
  repo: JobsRepo;
  tracks: TrackStorage;
}

type Action = 'list' | 'read' | 'create' | 'overwrite' | 'import' | 'rename' | 'delete';

const BODY_LIMIT = MAX_TRACK_BYTES + 4 * 1024;
const err = (error: ApiErrorCode): ApiErrorResponse => ({ error });

function parseSection(value: string) {
  return TrackSection.safeParse(value);
}

function parseName(value: string) {
  return TrackName.safeParse(value);
}

function reject(
  request: FastifyRequest,
  action: Action,
  section: string | undefined,
  error: ApiErrorCode,
  jobId?: string,
) {
  request.log.info(
    { action, ...(section ? { section } : {}), error, ...(jobId ? { jobId } : {}) },
    'Track action rejected',
  );
}

function storageFailure(
  request: FastifyRequest,
  action: Action,
  section: string,
  error: unknown,
): { status: number; body: ApiErrorResponse } | undefined {
  if (!(error instanceof TrackStorageError)) return undefined;
  if (error.code === 'tracks_unavailable') {
    request.log.error({ action, section, errCode: error.errCode }, 'Track action failed');
    return { status: 503, body: err('tracks_unavailable') };
  }
  const status = error.code === 'not_found' ? 404 : error.code === 'name_taken' ? 409 : 507;
  reject(request, action, section, error.code);
  return { status, body: err(error.code) };
}

function invalidName(body: unknown): boolean {
  if (!body || typeof body !== 'object' || !('name' in body)) return false;
  return !TrackName.safeParse((body as { name: unknown }).name).success;
}

function codeTooLarge(body: unknown): boolean {
  if (!body || typeof body !== 'object' || !('code' in body)) return false;
  const code = (body as { code: unknown }).code;
  return typeof code === 'string' && Buffer.byteLength(code) > MAX_TRACK_BYTES;
}

export async function trackRoutes(app: FastifyInstance, { repo, tracks }: TrackRoutesDeps) {
  app.setErrorHandler((error, request, reply) => {
    if ((error as { code?: string }).code === 'FST_ERR_CTP_BODY_TOO_LARGE') {
      reject(request, 'create', undefined, 'too_large');
      return reply.code(413).send(err('too_large'));
    }
    const errCode = (error as { code?: string }).code ?? 'UNKNOWN';
    request.log.error({ errCode }, 'Track action failed');
    return reply.code(503).send(err('tracks_unavailable'));
  });

  app.get<{ Params: { section: string } }>('/tracks/:section', async (request, reply) => {
    const section = parseSection(request.params.section);
    if (!section.success) return reply.code(400).send(err('bad_request'));
    try {
      if (section.data === 'patterns') {
        const { tracks: patterns, unreadable } = await tracks.listPatterns();
        if (unreadable > 0) {
          request.log.warn(
            { action: 'list', section: 'patterns', unreadable },
            'Pattern previews unreadable',
          );
        }
        return { tracks: patterns };
      }
      return { tracks: await tracks.list(section.data) };
    } catch (error) {
      const failure = storageFailure(request, 'list', section.data, error);
      if (failure) return reply.code(failure.status).send(failure.body);
      throw error;
    }
  });

  app.get<{ Params: { section: string; name: string } }>(
    '/tracks/:section/:name',
    async (request, reply) => {
      const section = parseSection(request.params.section);
      const name = parseName(request.params.name);
      if (!section.success || !name.success) return reply.code(404).send(err('not_found'));
      try {
        return await tracks.read(section.data, name.data);
      } catch (error) {
        const failure = storageFailure(request, 'read', section.data, error);
        if (failure) return reply.code(failure.status).send(failure.body);
        throw error;
      }
    },
  );

  // Library and Patterns create the same way: a user-chosen name, never suffixed (C2).
  for (const section of ['library', 'patterns'] as const) {
    const schema = section === 'library' ? CreateLibraryTrackRequest : CreatePatternRequest;
    app.post(`/tracks/${section}`, { bodyLimit: BODY_LIMIT }, async (request, reply) => {
      const body = schema.safeParse(request.body);
      if (!body.success) {
        if (codeTooLarge(request.body)) {
          reject(request, 'create', section, 'too_large');
          return reply.code(413).send(err('too_large'));
        }
        const error = invalidName(request.body) ? 'invalid_name' : 'bad_request';
        reject(request, 'create', section, error);
        return reply.code(400).send(err(error));
      }
      try {
        const result = await tracks.create(section, body.data.name, body.data.code);
        request.log.info(
          { action: 'create', section, bytes: Buffer.byteLength(body.data.code) },
          'Track saved',
        );
        return reply.code(201).send(result);
      } catch (error) {
        const failure = storageFailure(request, 'create', section, error);
        if (failure) return reply.code(failure.status).send(failure.body);
        throw error;
      }
    });
  }

  app.put<{ Params: { name: string } }>(
    '/tracks/library/:name',
    { bodyLimit: BODY_LIMIT },
    async (request, reply) => {
      const name = parseName(request.params.name);
      if (!name.success) return reply.code(404).send(err('not_found'));
      const body = OverwriteTrackRequest.safeParse(request.body);
      if (!body.success) {
        if (codeTooLarge(request.body)) return reply.code(413).send(err('too_large'));
        return reply.code(400).send(err('bad_request'));
      }
      try {
        const result = await tracks.overwrite('library', name.data, body.data.code);
        request.log.info(
          { action: 'overwrite', section: 'library', bytes: Buffer.byteLength(body.data.code) },
          'Track saved',
        );
        return result;
      } catch (error) {
        const failure = storageFailure(request, 'overwrite', 'library', error);
        if (failure) return reply.code(failure.status).send(failure.body);
        throw error;
      }
    },
  );

  // Imports (E8) and patterns (C2) are never overwritten.
  for (const section of ['imports', 'patterns'] as const) {
    app.put<{ Params: { name: string } }>(
      `/tracks/${section}/:name`,
      { bodyLimit: BODY_LIMIT },
      async (request, reply) => {
        reject(request, 'overwrite', section, 'read_only');
        return reply.code(405).send(err('read_only'));
      },
    );
  }

  app.post('/tracks/imports', { bodyLimit: BODY_LIMIT }, async (request, reply) => {
    const body = CreateImportTrackRequest.safeParse(request.body);
    if (!body.success) {
      if (codeTooLarge(request.body)) {
        reject(request, 'import', 'imports', 'too_large');
        return reply.code(413).send(err('too_large'));
      }
      const error = invalidName(request.body) ? 'invalid_name' : 'bad_request';
      reject(request, 'import', 'imports', error);
      return reply.code(400).send(err(error));
    }
    const job = await repo.get(body.data.jobId);
    if (!job) {
      reject(request, 'import', 'imports', 'not_found', body.data.jobId);
      return reply.code(404).send(err('not_found'));
    }
    if (job.status !== 'succeeded') {
      reject(request, 'import', 'imports', 'not_ready', body.data.jobId);
      return reply.code(409).send(err('not_ready'));
    }
    if (job.imported_at) {
      reject(request, 'import', 'imports', 'already_imported', body.data.jobId);
      return reply.code(409).send(err('already_imported'));
    }

    try {
      const created = await tracks.create('imports', body.data.name, body.data.code, {
        uniqueName: true,
      });
      const marked = await repo.markImported(body.data.jobId);
      if (marked !== 'ok') {
        await tracks.delete('imports', created.name);
        const error =
          marked === 'not_found'
            ? 'not_found'
            : marked === 'not_ready'
              ? 'not_ready'
              : 'already_imported';
        reject(request, 'import', 'imports', error, body.data.jobId);
        return reply.code(error === 'not_found' ? 404 : 409).send(err(error));
      }
      request.log.info(
        {
          action: 'import',
          section: 'imports',
          bytes: Buffer.byteLength(body.data.code),
          jobId: body.data.jobId,
        },
        'Track saved',
      );
      return reply.code(201).send(created);
    } catch (error) {
      const failure = storageFailure(request, 'import', 'imports', error);
      if (failure) return reply.code(failure.status).send(failure.body);
      throw error;
    }
  });

  app.patch<{ Params: { section: string; name: string } }>(
    '/tracks/:section/:name',
    { bodyLimit: 4 * 1024 },
    async (request, reply) => {
      const section = parseSection(request.params.section);
      const name = parseName(request.params.name);
      if (!section.success || !name.success) return reply.code(404).send(err('not_found'));
      const body = RenameTrackRequest.safeParse(request.body);
      if (!body.success) {
        const error = invalidName(request.body) ? 'invalid_name' : 'bad_request';
        reject(request, 'rename', section.data, error);
        return reply.code(400).send(err(error));
      }
      try {
        const result = await tracks.rename(section.data, name.data, body.data.name);
        request.log.info({ action: 'rename', section: section.data }, 'Track renamed');
        return result;
      } catch (error) {
        const failure = storageFailure(request, 'rename', section.data, error);
        if (failure) return reply.code(failure.status).send(failure.body);
        throw error;
      }
    },
  );

  app.delete<{ Params: { section: string; name: string } }>(
    '/tracks/:section/:name',
    async (request, reply) => {
      const section = parseSection(request.params.section);
      const name = parseName(request.params.name);
      if (!section.success || !name.success) return reply.code(404).send(err('not_found'));
      try {
        await tracks.delete(section.data, name.data);
        request.log.info({ action: 'delete', section: section.data }, 'Track deleted');
        return reply.code(204).send();
      } catch (error) {
        const failure = storageFailure(request, 'delete', section.data, error);
        if (failure) return reply.code(failure.status).send(failure.body);
        throw error;
      }
    },
  );
}
