import request from 'supertest';
import { createApp } from '../../src/app';
import { prisma } from '../../src/config/prisma';
import { resetDatabase } from '../helpers/db';

describe('POST /api/auth/register', () => {
  const app = createApp({
    prisma,
    jwtSecret: 'integration-test-secret-at-least-32-chars',
    jwtExpiresIn: '1h',
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('should register a new user, omit passwordHash, and return a JWT token', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Jane Doe',
      email: 'Jane.Doe@Example.com',
      password: 'Password123',
    });

    expect(res.status).toBe(201);
    expect(res.body.user).toEqual(
      expect.objectContaining({
        name: 'Jane Doe',
        email: 'jane.doe@example.com',
        role: 'USER',
      }),
    );
    expect(res.body.user.id).toBeDefined();
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(typeof res.body.token).toBe('string');
  });

  it('should ignore role: ADMIN in request body and always assign USER', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Sneaky User',
      email: 'sneaky@example.com',
      password: 'Password123',
      role: 'ADMIN',
    });

    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('USER');
  });

  it('should reject duplicate email regardless of case with 409', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Jane',
      email: 'jane@example.com',
      password: 'Password123',
    });

    const dup = await request(app).post('/api/auth/register').send({
      name: 'Jane Duplicate',
      email: 'JANE@example.COM',
      password: 'Password123',
    });

    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_EMAIL');
  });

  it('should reject weak passwords and invalid emails with 400', async () => {
    const weakShort = await request(app).post('/api/auth/register').send({
      name: 'User',
      email: 'user@example.com',
      password: 'Ab1',
    });
    expect(weakShort.status).toBe(400);

    const weakNoNumber = await request(app).post('/api/auth/register').send({
      name: 'User',
      email: 'user@example.com',
      password: 'OnlyLettersPassword',
    });
    expect(weakNoNumber.status).toBe(400);

    const weakNoLetter = await request(app).post('/api/auth/register').send({
      name: 'User',
      email: 'user@example.com',
      password: '1234567890',
    });
    expect(weakNoLetter.status).toBe(400);

    const badEmail = await request(app).post('/api/auth/register').send({
      name: 'User',
      email: 'not-an-email',
      password: 'Password123',
    });
    expect(badEmail.status).toBe(400);
  });
});
