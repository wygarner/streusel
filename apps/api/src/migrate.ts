import type { Kysely } from 'kysely';
import { Migrator } from 'kysely/migration';
import type { Database } from './db.js';
import { migrations } from './migrations/index.js';

export async function migrateToLatest(db: Kysely<Database>) {
  const migrator = new Migrator({ db, provider: { getMigrations: async () => migrations } });
  const { error, results } = await migrator.migrateToLatest();
  return {
    error,
    applied: (results ?? []).map((r) => ({ name: r.migrationName, status: r.status })),
  };
}
