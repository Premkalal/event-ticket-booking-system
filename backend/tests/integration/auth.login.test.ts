import request from 'supertest';
import { createApp } from '../../src/app';
import { prisma } from '../../src/config/prisma';
import { resetDatabase } from '../helpers/db';

describe('POST /api/auth/login', () => {
  const app = createApp({
    prisma,
    jwtSecret: 'integration-test-secret-at-least-32-chars',
    jwtExpiresIn: '1h',
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await request(app).post('/api/auth/register').send({
      name: 'Bob Builder',
      email: 'bob@example.com',
      password: 'Password123',
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('should return 200 with user (no hash) and JWT token for valid credentials', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: 'BOB@example.com',
      password: 'Password123',
    });

    expect(res.status).toBe(200);
    expect(res.body.user).toEqual(
      expect.objectContaining({
        name: 'Bob Builder',
        email: 'bob@example.com',
        role: 'USER',
      }),
    );
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(typeof res.body.token).toBe('string');
  });

  it('should return identical 401 response for wrong password and unknown email', async () => {
    const wrongPass = await request(app).post('/api/auth/login').send({
      email: 'bob@example.com',
      password: 'WrongPassword1',
    });
    const unknownEmail = await request(app).post('/api/auth/login').send({
      email: 'unknown@example.com',
      password: 'Password123',
    });

    expect(wrongPass.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPass.body).toEqual(unknownEmail.body);
    expect(wrongPass.body.error.message).toBe('Invalid credentials');
  });

  it('should return 400 for malformed email or empty password', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: 'invalid-email',
      password: '',
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
