export interface ApiConfig {
  host: string;
  port: number;
  logLevel: string;
  release: string;
  env: string;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): ApiConfig {
  return {
    host: env.HOST ?? '0.0.0.0',
    port: Number(env.PORT ?? 3000),
    logLevel: env.LOG_LEVEL ?? 'info',
    release: env.RELEASE ?? 'dev',
    env: env.NODE_ENV ?? 'development',
  };
}
