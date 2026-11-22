import { parseOperatorSettings, type OperatorSettings } from '@streusel/shared';

export interface ApiConfig {
  /** Bind address. Loopback by default (#57); Compose sets `0.0.0.0` inside its private network only. */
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
  /** Operator-fetched model files and their readiness manifest (#76). */
  modelsDir: string;
  /** Trust X-Forwarded-For from the reverse proxy (Caddy) so rate limits key on the real client IP. */
  trustProxy: boolean;
  settings: OperatorSettings;
  /**
   * Server-only Anthropic key for Create AI (#57). Unset or empty means AI is not configured. Secret:
   * never log this object, return it, or pass it to the web, worker or a request decoration.
   */
  anthropicApiKey?: string;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): ApiConfig {
  return {
    host: env.HOST ?? '127.0.0.1',
    port: Number(env.PORT ?? 3000),
    logLevel: env.LOG_LEVEL ?? 'info',
    release: env.RELEASE ?? 'dev',
    env: env.NODE_ENV ?? 'development',
    databaseUrl: env.DATABASE_URL ?? 'postgres://streusel:streusel@localhost:54320/streusel',
    storageDir: env.STORAGE_DIR ?? './data',
    tracksDir: env.TRACKS_DIR ?? './tracks',
    modelsDir: env.MODELS_DIR ?? './models',
    trustProxy: env.TRUST_PROXY === 'true',
    settings: parseOperatorSettings(env),
    anthropicApiKey: env.ANTHROPIC_API_KEY?.trim() || undefined,
  };
}
