import { createAnthropicProvider } from './ai/provider.js';
import { loadConfig } from './config.js';
import { createDb } from './db.js';
import { PostgresJobsRepo } from './jobs/repo.js';
import { FsUploadStorage } from './jobs/storage.js';
import { sweepUploads } from './jobs/sweep.js';
import { buildServer } from './server.js';
import { FsTrackStorage, TrackStorageError } from './tracks/storage.js';

const config = loadConfig();
const db = createDb(config.databaseUrl);
const repo = new PostgresJobsRepo(db);
const tracks = new FsTrackStorage(config.tracksDir);
const app = await buildServer({
  config,
  repo,
  storage: new FsUploadStorage(config.storageDir),
  tracks,
  ai: config.anthropicApiKey ? createAnthropicProvider(config.anthropicApiKey) : undefined,
});
// Whether Create AI is available: a boolean only, never the key (#57).
app.log.info(
  { feature: 'ai', configured: Boolean(config.anthropicApiKey) },
  'Create AI configuration',
);
// Authentication was removed (#57). Say so if an old setting is still there, without its value.
if (process.env.OPERATOR_TOKEN) {
  app.log.warn(
    { feature: 'auth', setting: 'OPERATOR_TOKEN', outcome: 'ignored' },
    'OPERATOR_TOKEN is no longer supported and is ignored: Streusel has no authentication and must stay on localhost',
  );
}

try {
  await tracks.ensureReady();
  const removed = await tracks.cleanTemp();
  app.log.info({ removed }, 'Track temp cleanup');
} catch (error) {
  const errCode = error instanceof TrackStorageError ? error.errCode : 'UNKNOWN';
  app.log.error({ errCode }, 'Tracks folder unavailable');
}

// Upload sweep, every 5 minutes (architecture.md § No audio retention). The worker runs its own.
const sweep = setInterval(
  () => {
    sweepUploads(config.storageDir, repo)
      .then((removed) => removed && app.log.info({ removed }, 'Upload sweep removed stale files'))
      .catch((err) => app.log.error({ err }, 'Upload sweep failed'));
  },
  5 * 60 * 1000,
);
sweep.unref();

// Last-resort handlers (bootstrap guide §6.2): log, then exit and let the platform restart us.
for (const event of ['uncaughtException', 'unhandledRejection'] as const) {
  process.on(event, (err) => {
    app.log.fatal({ err, event }, 'Process-level error');
    process.exit(1);
  });
}
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, async () => {
    clearInterval(sweep);
    await app.close();
    await db.destroy();
    process.exit(0);
  });
}

try {
  await app.listen({ host: config.host, port: config.port });
} catch (err) {
  app.log.fatal({ err }, 'Failed to start');
  process.exit(1);
}
