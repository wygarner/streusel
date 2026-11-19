import { timingSafeEqual } from 'node:crypto';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import Fastify, { LogController, type FastifyInstance } from 'fastify';
import type { ApiErrorResponse, HealthResponse } from '@streusel/shared';
import type { ApiConfig } from './config.js';
import type { JobsRepo } from './jobs/repo.js';
import { jobRoutes } from './jobs/routes.js';
import type { UploadStorage } from './jobs/storage.js';
import { trackRoutes } from './tracks/routes.js';
import { TrackStorageError, type TrackStorage } from './tracks/storage.js';

const SERVICE = 'api';

export interface ServerDeps {
  config: ApiConfig;
  repo: JobsRepo;
  storage: UploadStorage;
  tracks: TrackStorage;
  /** Tests capture log output here. */
  logStream?: NodeJS.WritableStream;
}

function tokenMatches(given: unknown, expected: string): boolean {
  if (typeof given !== 'string') return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function buildServer({ config, repo, storage, tracks, logStream }: ServerDeps) {
  const app: FastifyInstance = Fastify({
    logger: {
      level: config.logLevel,
      base: { service: SERVICE, env: config.env, release: config.release },
      // Safety net only (bootstrap guide §6.1): bind specific fields, never whole requests.
      redact: [
        'req.headers.authorization',
        'req.headers.cookie',
        'req.headers["x-operator-token"]',
      ],
      ...(logStream ? { stream: logStream } : {}),
    },
    trustProxy: config.trustProxy,
    requestIdHeader: false,
    genReqId: () => crypto.randomUUID(),
    logController: new LogController({ disableRequestLogging: true }),
  });

  app.addHook('onResponse', async (request, reply) => {
    request.log.info(
      {
        method: request.method,
        route: request.routeOptions.url,
        statusCode: reply.statusCode,
        responseTime: reply.elapsedTime,
      },
      'request completed',
    );
  });

  app.addHook('onSend', async (request, reply) => {
    reply.header('x-request-id', request.id);
  });

  // Operator gate: optional shared token for deployments without an edge login (architecture.md § Auth).
  const token = config.settings.OPERATOR_TOKEN;
  if (token) {
    app.addHook('onRequest', async (request, reply) => {
      if (request.url.split('?')[0] === '/health') return;
      if (!tokenMatches(request.headers['x-operator-token'], token)) {
        return reply.code(401).send({ error: 'unauthorized' } satisfies ApiErrorResponse);
      }
    });
  }

  await app.register(rateLimit, {
    global: false,
    errorResponseBuilder: (_req, ctx) => ({
      statusCode: ctx.statusCode,
      error: 'rate_limited',
    }),
  });
  await app.register(multipart, {
    limits: {
      fileSize: config.settings.MAX_UPLOAD_MB * 1024 * 1024,
      files: 1,
      fields: 0,
      parts: 1,
    },
  });

  app.get('/health', async (request, reply): Promise<HealthResponse> => {
    try {
      await repo.ping();
    } catch {
      request.log.warn({ errCode: 'DATABASE_UNAVAILABLE' }, 'Health check: database unreachable');
      reply.code(503);
      return { status: 'unavailable', service: SERVICE, release: config.release };
    }
    try {
      await tracks.ensureReady();
    } catch (error) {
      const errCode = error instanceof TrackStorageError ? error.errCode : 'UNKNOWN';
      request.log.warn({ errCode }, 'Tracks folder unavailable');
      reply.code(503);
      return { status: 'unavailable', service: SERVICE, release: config.release };
    }
    return { status: 'ok', service: SERVICE, release: config.release };
  });

  await app.register(jobRoutes, { config, repo, storage });
  await app.register(trackRoutes, { repo, tracks });

  return app;
}
