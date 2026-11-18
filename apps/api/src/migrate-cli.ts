// Pre-release step: `node dist/migrate-cli.js`. Runs before new code takes traffic (bootstrap guide §4).
import { loadConfig } from './config.js';
import { createDb } from './db.js';
import { migrateToLatest } from './migrate.js';

const config = loadConfig();
const db = createDb(config.databaseUrl);
const { error, applied } = await migrateToLatest(db);
await db.destroy();
console.log(
  JSON.stringify({ service: 'api-migrate', release: config.release, applied, ok: !error }),
);
if (error) {
  console.error(error);
  process.exit(1);
}
