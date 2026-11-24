import { loadConfig, loadDotEnv } from './config.js';
import { createProductionServices } from './composition.js';
import { buildApp } from './http/app.js';

async function main() {
  loadDotEnv();
  const config = loadConfig();

  // Logger mínimo para a fase de bootstrap (antes do Fastify existir).
  const bootLogger = { warn: (obj: unknown, msg?: string) => console.warn(msg ?? '', obj) };
  const { client, placeService } = await createProductionServices(config, bootLogger);
  const app = await buildApp({ config, placeService });

  const shutdown = async (signal: string) => {
    app.log.info(`${signal} received, shutting down`);
    await app.close();
    await client.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ host: config.HOST, port: config.PORT });
  app.log.info(`API docs: http://localhost:${config.PORT}/docs`);
}

main().catch((error) => {
  console.error('Failed to start the API:', error instanceof Error ? error.message : error);
  process.exit(1);
});
