import { describe, expect, it } from 'vitest';
import { HealthResponse } from '@streusel/shared';
import { loadConfig } from './config.js';
import { buildServer } from './server.js';

describe('GET /health', () => {
  it('reports the release it was started with', async () => {
    const app = buildServer({ ...loadConfig({}), logLevel: 'silent', release: 'abc123' });
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(HealthResponse.parse(res.json())).toEqual({
      status: 'ok',
      service: 'api',
      release: 'abc123',
    });
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    await app.close();
  });
});
