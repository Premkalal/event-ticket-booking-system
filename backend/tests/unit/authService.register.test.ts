import bcrypt from 'bcryptjs';
import { AuthService } from '../../src/services/auth.service';
import { ConflictError } from '../../src/errors/AppError';
import { IUserRepository, UserRecord } from '../../src/repositories/user.repository';

class InMemoryUserRepository implements IUserRepository {
  public users: UserRecord[] = [];

  async findByEmail(email: string): Promise<UserRecord | null> {
    return this.users.find((u) => u.email === email) ?? null;
  }

  async findById(id: string): Promise<UserRecord | null> {
    return this.users.find((u) => u.id === id) ?? null;
  }

  async create(data: { name: string; email: string; passwordHash: string }): Promise<UserRecord> {
    const user: UserRecord = {
      id: `user-${this.users.length + 1}`,
      name: data.name,
      email: data.email,
      passwordHash: data.passwordHash,
      role: 'USER',
      createdAt: new Date('2026-06-01T00:00:00.000Z'),
    };
    this.users.push(user);
    return user;
  }
}

describe('AuthService.register (unit)', () => {
  const jwtSecret = 'unit-test-jwt-secret-key-at-least-32-chars';

  it('should normalize email to lowercase, hash password with cost >= 10, assign USER role, and return token', async () => {
    const repo = new InMemoryUserRepository();
    const service = new AuthService(repo, jwtSecret, '1h');

    const result = await service.register({
      name: '  Alice Craft  ',
      email: '  Alice.Craft@Example.COM ',
      password: 'Password123',
    });

    expect(result.user.email).toBe('alice.craft@example.com');
    expect(result.user.name).toBe('Alice Craft');
    expect(result.user.role).toBe('USER');
    expect('passwordHash' in result.user).toBe(false);
    expect(typeof result.token).toBe('string');
    expect(result.token.split('.')).toHaveLength(3);

    const stored = repo.users[0]!;
    expect(stored.passwordHash).not.toBe('Password123');
    expect(bcrypt.getRounds(stored.passwordHash)).toBeGreaterThanOrEqual(10);
    expect(await bcrypt.compare('Password123', stored.passwordHash)).toBe(true);
  });

  it('should throw ConflictError when normalized email already exists', async () => {
    const repo = new InMemoryUserRepository();
    const service = new AuthService(repo, jwtSecret, '1h');

    await service.register({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Password123',
    });

    await expect(
      service.register({
        name: 'Alice Two',
        email: 'ALICE@EXAMPLE.COM',
        password: 'Password123',
      }),
    ).rejects.toThrow(ConflictError);
  });
});
