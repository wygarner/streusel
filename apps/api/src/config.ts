import { parseOperatorSettings, type OperatorSettings } from '@streusel/shared';

export interface ApiConfig {
  host: string;
  port: number;
  logLevel: string;
  release: string;
  env: string;
  databaseUrl: string;
  /** Directory shared with the worker. Uploads live under `uploads/` for at most an hour. */
  storageDir: string;
  /** Directory containing user-readable Library and Imports `.js` files. */
  tracksDir: string;
  /** Trust X-Forwarded-For from the reverse proxy (Caddy) so rate limits key on the real client IP. */
  trustProxy: boolean;
  settings: OperatorSettings;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): ApiConfig {
  return {
    host: env.HOST ?? '0.0.0.0',
    port: Number(env.PORT ?? 3000),
    logLevel: env.LOG_LEVEL ?? 'info',
    release: env.RELEASE ?? 'dev',
    env: env.NODE_ENV ?? 'development',
    databaseUrl: env.DATABASE_URL ?? 'postgres://streusel:streusel@localhost:54320/streusel',
    storageDir: env.STORAGE_DIR ?? './data',
    tracksDir: env.TRACKS_DIR ?? './tracks',
    trustProxy: env.TRUST_PROXY === 'true',
    settings: parseOperatorSettings(env),
  };
}
