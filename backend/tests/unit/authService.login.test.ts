import bcrypt from 'bcryptjs';
import { AuthService } from '../../src/services/auth.service';
import { UnauthorizedError } from '../../src/errors/AppError';
import { IUserRepository, UserRecord } from '../../src/repositories/user.repository';

class FakeUserRepository implements IUserRepository {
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

describe('AuthService.login (unit)', () => {
  const jwtSecret = 'unit-test-jwt-secret-key-at-least-32-chars';

  it('should authenticate valid credentials case-insensitively and return user without hash + token', async () => {
    const repo = new FakeUserRepository();
    const service = new AuthService(repo, jwtSecret, '1h');
    const hash = await bcrypt.hash('SecretPass1', 10);
    repo.users.push({
      id: 'user-1',
      name: 'Alice',
      email: 'alice@example.com',
      passwordHash: hash,
      role: 'USER',
      createdAt: new Date('2026-06-01T00:00:00.000Z'),
    });

    const result = await service.login({ email: '  ALICE@Example.com ', password: 'SecretPass1' });

    expect(result.user).toEqual({
      id: 'user-1',
      name: 'Alice',
      email: 'alice@example.com',
      role: 'USER',
      createdAt: new Date('2026-06-01T00:00:00.000Z'),
    });
    expect(typeof result.token).toBe('string');
  });

  it('should throw identical UnauthorizedError for unknown email and wrong password', async () => {
    const repo = new FakeUserRepository();
    const service = new AuthService(repo, jwtSecret, '1h');
    const hash = await bcrypt.hash('SecretPass1', 10);
    repo.users.push({
      id: 'user-1',
      name: 'Alice',
      email: 'alice@example.com',
      passwordHash: hash,
      role: 'USER',
      createdAt: new Date('2026-06-01T00:00:00.000Z'),
    });

    let unknownErr: unknown;
    let wrongPassErr: unknown;

    try {
      await service.login({ email: 'nobody@example.com', password: 'SecretPass1' });
    } catch (e) {
      unknownErr = e;
    }

    try {
      await service.login({ email: 'alice@example.com', password: 'WrongPassword1' });
    } catch (e) {
      wrongPassErr = e;
    }

    expect(unknownErr).toBeInstanceOf(UnauthorizedError);
    expect(wrongPassErr).toBeInstanceOf(UnauthorizedError);
    expect((unknownErr as UnauthorizedError).message).toBe('Invalid credentials');
    expect((wrongPassErr as UnauthorizedError).message).toBe('Invalid credentials');
    expect((unknownErr as UnauthorizedError).code).toBe((wrongPassErr as UnauthorizedError).code);
  });
});
