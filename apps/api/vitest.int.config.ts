import { defineConfig } from 'vitest/config';

// Integration tests: need DATABASE_URL pointing at a disposable Postgres (deploy/compose.dev.yml or CI service).
export default defineConfig({
  test: { include: ['src/**/*.int.test.ts'], fileParallelism: false },
});
