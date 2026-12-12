import { loadConfig } from './config/env';
import { prisma } from './config/prisma';
import { logger } from './config/logger';
import { SystemClock } from './domain/clock';
import { createApp } from './app';

const config = loadConfig();
const app = createApp({
  prisma,
  clock: new SystemClock(),
  jwtSecret: config.JWT_SECRET,
  jwtExpiresIn: config.JWT_EXPIRES_IN,
  corsOrigin: config.CORS_ORIGIN,
});

const server = app.listen(config.PORT, () => {
  logger.info({ port: config.PORT }, 'Server listening');
});

async function shutdown(): Promise<void> {
  server.close();
  await prisma.$disconnect();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
