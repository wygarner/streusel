import { loadConfig } from './config.js';
import { buildServer } from './server.js';

const config = loadConfig();
const app = buildServer(config);

// Last-resort handlers (bootstrap guide §6.2): log, then exit and let the platform restart us.
for (const event of ['uncaughtException', 'unhandledRejection'] as const) {
  process.on(event, (err) => {
    app.log.fatal({ err, event }, 'Process-level error');
    process.exit(1);
  });
}

try {
  await app.listen({ host: config.host, port: config.port });
} catch (err) {
  app.log.fatal({ err }, 'Failed to start');
  process.exit(1);
}
