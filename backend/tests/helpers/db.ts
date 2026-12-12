import { PrismaClient } from '@prisma/client';

/**
 * Truncates all domain tables in dependency order for isolated integration tests.
 */
export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.$executeRawUnsafe('TRUNCATE TABLE "bookings", "events", "users" RESTART IDENTITY CASCADE');
}
