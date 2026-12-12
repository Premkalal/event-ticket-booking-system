import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { PrismaClient, UserRole } from '@prisma/client';

export interface SeededUser {
  id: string;
  email: string;
  role: UserRole;
  token: string;
}

/**
 * Inserts a user directly via Prisma and signs a matching JWT for integration tests.
 */
export async function createTestUser(
  prisma: PrismaClient,
  jwtSecret: string,
  opts: {
    name?: string;
    email: string;
    password?: string;
    role?: UserRole;
  },
): Promise<SeededUser> {
  const passwordHash = await bcrypt.hash(opts.password ?? 'Password123', 10);
  const user = await prisma.user.create({
    data: {
      name: opts.name ?? 'Test User',
      email: opts.email.toLowerCase(),
      passwordHash,
      role: opts.role ?? 'USER',
    },
  });

  const token = jwt.sign({ sub: user.id, role: user.role }, jwtSecret, { expiresIn: '1h' });
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    token,
  };
}
