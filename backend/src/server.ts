import { loadConfig } from './config/env';
import { prisma } from './config/prisma';
import { createApp } from './app';

const config = loadConfig();
const app = createApp({ prisma });

const server = app.listen(config.PORT, () => {
  // eslint-disable-next-line no-console
  console.info(`Server listening on port ${config.PORT}`);
});

async function shutdown(): Promise<void> {
  server.close();
  await prisma.$disconnect();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
