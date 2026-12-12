import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createAuthMiddleware, requireRole } from '../../src/middleware/auth.middleware';
import { errorHandler } from '../../src/middleware/errorHandler';
import { IUserRepository, UserRecord } from '../../src/repositories/user.repository';

class FakeUserRepo implements IUserRepository {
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
      createdAt: new Date(),
    };
    this.users.push(user);
    return user;
  }
}

describe('Auth & Role Middleware', () => {
  const secret = 'middleware-test-secret-at-least-32-chars';

  function buildApp(repo: FakeUserRepo) {
    const app = express();
    const authenticate = createAuthMiddleware(repo, secret);
    app.get('/protected', authenticate, (req, res) => {
      res.json({ user: req.user });
    });
    app.get('/admin', authenticate, requireRole('ADMIN'), (_req, res) => {
      res.json({ ok: true });
    });
    app.use(errorHandler);
    return app;
  }

  it('should return 401 when Authorization header is missing or malformed', async () => {
    const app = buildApp(new FakeUserRepo());

    const missing = await request(app).get('/protected');
    expect(missing.status).toBe(401);

    const malformed = await request(app).get('/protected').set('Authorization', 'Token abc');
    expect(malformed.status).toBe(401);
  });

  it('should return 401 for invalid, tampered, or expired JWT tokens', async () => {
    const repo = new FakeUserRepo();
    const app = buildApp(repo);

    const tampered = await request(app)
      .get('/protected')
      .set('Authorization', 'Bearer invalid.jwt.token');
    expect(tampered.status).toBe(401);

    const expiredToken = jwt.sign({ sub: 'u-1', role: 'USER' }, secret, { expiresIn: -10 });
    const expired = await request(app)
      .get('/protected')
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(expired.status).toBe(401);
    expect(expired.body.error.code).toBe('TOKEN_EXPIRED');
  });

  it('should return 401 when token is valid but user no longer exists in repository', async () => {
    const repo = new FakeUserRepo();
    const app = buildApp(repo);
    const token = jwt.sign({ sub: 'deleted-user-id', role: 'USER' }, secret, { expiresIn: '1h' });

    const res = await request(app).get('/protected').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  it('should attach user on valid token and enforce ADMIN role with 403 for USER', async () => {
    const repo = new FakeUserRepo();
    repo.users.push(
      {
        id: 'user-1',
        name: 'Regular User',
        email: 'user@example.com',
        passwordHash: 'hash',
        role: 'USER',
        createdAt: new Date(),
      },
      {
        id: 'admin-1',
        name: 'Admin User',
        email: 'admin@example.com',
        passwordHash: 'hash',
        role: 'ADMIN',
        createdAt: new Date(),
      },
    );
    const app = buildApp(repo);

    const userToken = jwt.sign({ sub: 'user-1', role: 'USER' }, secret, { expiresIn: '1h' });
    const adminToken = jwt.sign({ sub: 'admin-1', role: 'ADMIN' }, secret, { expiresIn: '1h' });

    const protectedRes = await request(app)
      .get('/protected')
      .set('Authorization', `Bearer ${userToken}`);
    expect(protectedRes.status).toBe(200);
    expect(protectedRes.body.user.id).toBe('user-1');

    const forbiddenRes = await request(app)
      .get('/admin')
      .set('Authorization', `Bearer ${userToken}`);
    expect(forbiddenRes.status).toBe(403);
    expect(forbiddenRes.body.error.code).toBe('FORBIDDEN');

    const adminRes = await request(app).get('/admin').set('Authorization', `Bearer ${adminToken}`);
    expect(adminRes.status).toBe(200);
    expect(adminRes.body).toEqual({ ok: true });
  });
});
