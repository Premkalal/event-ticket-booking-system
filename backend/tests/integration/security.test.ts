import request from 'supertest';
import { createApp } from '../../src/app';
import { prisma } from '../../src/config/prisma';
import { resetDatabase } from '../helpers/db';

describe('Security hardening: helmet, cors, and auth rate limiting', () => {
  const app = createApp({
    prisma,
    jwtSecret: 'security-test-secret-at-least-32-chars',
    corsOrigin: 'http://localhost:5173',
    enableRateLimit: true,
    authRateLimitMax: 3,
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('should include Helmet security headers and configured CORS headers', async () => {
    const res = await request(app)
      .get('/api/health')
      .set('Origin', 'http://localhost:5173');

    expect(res.status).toBe(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });

  it('should rate limit excessive auth requests with 429 JSON error envelope', async () => {
    for (let i = 0; i < 3; i++) {
      await request(app).post('/api/auth/login').send({
        email: 'nobody@example.com',
        password: 'Password123',
      });
    }

    const limited = await request(app).post('/api/auth/login').send({
      email: 'nobody@example.com',
      password: 'Password123',
    });

    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
  });
});
