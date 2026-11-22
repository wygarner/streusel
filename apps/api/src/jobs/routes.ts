import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import {
  JobId,
  type ApiErrorResponse,
  type ConversionStatusResponse,
  type CreateJobResponse,
  type JobStatusResponse,
} from '@streusel/shared';
import type { ApiConfig } from '../config.js';
import type { JobRow } from '../db.js';
import type { JobsRepo } from './repo.js';
import { detectFormat, SNIFF_BYTES } from './sniff.js';
import { createConversionReadiness } from './readiness.js';
import type { UploadStorage } from './storage.js';

export interface JobRoutesDeps {
  config: ApiConfig;
  repo: JobsRepo;
  storage: UploadStorage;
}

const err = (error: ApiErrorResponse['error']): ApiErrorResponse => ({ error });

export function toStatusResponse(row: JobRow): JobStatusResponse {
  return {
    jobId: row.id,
    status: row.status,
    stage: row.stage,
    error: row.error,
    result: row.status === 'succeeded' ? row.result : null,
  };
}

function isTooLarge(e: unknown): boolean {
  return (e as { code?: string } | null)?.code === 'FST_REQ_FILE_TOO_LARGE';
}

export async function jobRoutes(app: FastifyInstance, { config, repo, storage }: JobRoutesDeps) {
  const { settings } = config;
  const modelState = createConversionReadiness(config.modelsDir);

  app.get('/jobs/status', async (): Promise<ConversionStatusResponse> => ({
    state: !settings.CONVERSION_ENABLED ? 'disabled' : await modelState(),
  }));

  app.post(
    '/jobs',
    { config: { rateLimit: { max: settings.RATE_LIMIT_PER_IP, timeWindow: '1 hour' } } },
    async (request, reply) => {
      // Containment switch (bootstrap guide §5): refuse before reading the body.
      if (!settings.CONVERSION_ENABLED) return reply.code(503).send(err('conversion_disabled'));
      if ((await modelState()) !== 'ready') {
        return reply.code(503).send(err('conversion_not_set_up'));
      }
      if (!request.isMultipart()) return reply.code(400).send(err('bad_request'));

      const jobId = randomUUID();
      const log = request.log.child({ jobId });
      // Never touch part.filename or the part headers: filenames carry artist and track names.
      try {
        const part = await request.file();
        if (!part) return reply.code(400).send(err('bad_request'));

        const iter = part.file[Symbol.asyncIterator]() as AsyncIterator<Buffer>;
        let head = Buffer.alloc(0);
        while (head.length < SNIFF_BYTES) {
          const next = await iter.next();
          if (next.done) break;
          head = Buffer.concat([head, next.value]);
        }
        const format = detectFormat(head);
        if (!format || !settings.ACCEPTED_FORMATS.includes(format)) {
          part.file.resume();
          log.warn({ status: 415 }, 'Upload rejected: unsupported format');
          return reply.code(415).send(err('unsupported_format'));
        }

        const body = Readable.from(
          (async function* () {
            yield head;
            for (;;) {
              const next = await iter.next();
              if (next.done) return;
              yield next.value;
            }
          })(),
        );
        const { key, bytes } = await storage.writeUpload(jobId, body);
        if (part.file.truncated) {
          await storage.delete(key);
          log.warn({ status: 413 }, 'Upload rejected: too large');
          return reply.code(413).send(err('too_large'));
        }

        try {
          await repo.create({ id: jobId, byteSize: bytes, format, uploadKey: key });
        } catch (e) {
          await storage.delete(key);
          throw e;
        }
        log.info({ byteSize: bytes, format, status: 'queued' }, 'Job created');
        return reply.code(201).send({ jobId } satisfies CreateJobResponse);
      } catch (e) {
        if (isTooLarge(e)) {
          log.warn({ status: 413 }, 'Upload rejected: too large');
          return reply.code(413).send(err('too_large'));
        }
        throw e;
      }
    },
  );

  app.get<{ Params: { id: string } }>('/jobs/:id', async (request, reply) => {
    const id = JobId.safeParse(request.params.id);
    if (!id.success) return reply.code(404).send(err('not_found'));
    const row = await repo.get(id.data);
    if (!row) return reply.code(404).send(err('not_found'));
    return toStatusResponse(row);
  });
}
