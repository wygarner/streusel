import { timingSafeEqual } from 'node:crypto';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import type { ApiErrorResponse, HealthResponse } from '@streusel/shared';
import type { ApiConfig } from './config.js';
import type { JobsRepo } from './jobs/repo.js';
import { jobRoutes } from './jobs/routes.js';
import type { UploadStorage } from './jobs/storage.js';

const SERVICE = 'api';

export interface ServerDeps {
  config: ApiConfig;
  repo: JobsRepo;
  storage: UploadStorage;
  /** Tests capture log output here. */
  logStream?: NodeJS.WritableStream;
}

function tokenMatches(given: unknown, expected: string): boolean {
  if (typeof given !== 'string') return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function buildServer({ config, repo, storage, logStream }: ServerDeps) {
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
      return { status: 'ok', service: SERVICE, release: config.release };
    } catch (err) {
      request.log.warn({ err }, 'Health check: database unreachable');
      reply.code(503);
      return { status: 'unavailable', service: SERVICE, release: config.release };
    }
  });

  await app.register(jobRoutes, { config, repo, storage });

  return app;
}
