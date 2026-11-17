import Fastify, { type FastifyInstance } from 'fastify';
import type { HealthResponse } from '@streusel/shared';
import type { ApiConfig } from './config.js';

const SERVICE = 'api';

export function buildServer(config: ApiConfig): FastifyInstance {
  const app = Fastify({
    logger: {
      level: config.logLevel,
      base: { service: SERVICE, env: config.env, release: config.release },
      // Safety net only (bootstrap guide §6.1): bind specific fields, never whole requests.
      redact: [
        'req.headers.authorization',
        'req.headers.cookie',
        'req.headers["x-operator-token"]',
      ],
    },
    requestIdHeader: false,
    genReqId: () => crypto.randomUUID(),
  });

  app.addHook('onSend', async (request, reply) => {
    reply.header('x-request-id', request.id);
  });

  app.get('/health', async (): Promise<HealthResponse> => ({
    status: 'ok',
    service: SERVICE,
    release: config.release,
  }));

  return app;
}
