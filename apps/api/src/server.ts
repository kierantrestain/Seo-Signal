import { createDatabase, seedPilotWorkspaces } from '@signal/db';
import { buildApiServer } from './app.js';

const PORT = Number(process.env.PORT ?? 4000);
const HOST = process.env.HOST ?? '0.0.0.0';

async function main() {
  const dbHandle = await createDatabase({
    databaseUrl: process.env.DATABASE_URL,
    pglitePath: process.env.SIGNAL_PGLITE_PATH ?? '.signal-data/pglite',
  });
  await seedPilotWorkspaces(dbHandle.db);

  const app = await buildApiServer({
    db: dbHandle.db,
    enableLogger: true,
  });

  await app.listen({ port: PORT, host: HOST });
  console.log(`[SIGNAL API] Listening on http://${HOST}:${PORT} (driver=${dbHandle.driver})`);

  const shutdown = async () => {
    await app.close();
    await dbHandle.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[SIGNAL API] Fatal startup error:', err);
  process.exit(1);
});
