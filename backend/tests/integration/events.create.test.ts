import request from 'supertest';
import { createApp } from '../../src/app';
import { prisma } from '../../src/config/prisma';
import { FixedClock } from '../../src/domain/clock';
import { resetDatabase } from '../helpers/db';
import { createTestUser } from '../helpers/auth';

describe('POST /api/events', () => {
  const jwtSecret = 'integration-test-secret-at-least-32-chars';
  const clock = new FixedClock(new Date('2026-06-01T10:00:00.000Z'));
  const app = createApp({ prisma, clock, jwtSecret, jwtExpiresIn: '1h' });

  let adminToken: string;
  let userToken: string;

  beforeEach(async () => {
    await resetDatabase(prisma);
    const admin = await createTestUser(prisma, jwtSecret, {
      email: 'admin@example.com',
      role: 'ADMIN',
    });
    const user = await createTestUser(prisma, jwtSecret, {
      email: 'user@example.com',
      role: 'USER',
    });
    adminToken = admin.token;
    userToken = user.token;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const validPayload = {
    eventCode: 'jazz-2026',
    name: 'Midnight Jazz Festival',
    venue: 'Blue Note Hall',
    category: 'CONCERT',
    startsAt: '2026-07-15T19:30:00.000Z',
    ticketPrice: 120000,
    totalSeats: 150,
  };

  it('should return 401 when unauthenticated and 403 when called by normal USER', async () => {
    const unauth = await request(app).post('/api/events').send(validPayload);
    expect(unauth.status).toBe(401);

    const forbidden = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${userToken}`)
      .send(validPayload);
    expect(forbidden.status).toBe(403);
  });

  it('should create event as ADMIN with normalized eventCode and seatsAvailable = totalSeats', async () => {
    const res = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ...validPayload, eventCode: '  jazz-2026  ' });

    expect(res.status).toBe(201);
    expect(res.body.event).toEqual(
      expect.objectContaining({
        eventCode: 'JAZZ-2026',
        name: 'Midnight Jazz Festival',
        venue: 'Blue Note Hall',
        category: 'CONCERT',
        ticketPrice: 120000,
        totalSeats: 150,
        seatsAvailable: 150,
        soldOut: false,
        started: false,
      }),
    );
  });

  it('should return 409 DUPLICATE_EVENT_CODE for case/whitespace variant of existing eventCode', async () => {
    await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(validPayload);

    const dup = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ...validPayload, eventCode: ' JAZZ-2026 ' });

    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_EVENT_CODE');
  });

  it('should return 400 for invalid eventCode, negative/float ticketPrice, 0 seats, or past startsAt', async () => {
    const badCode = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ...validPayload, eventCode: 'a!' });
    expect(badCode.status).toBe(400);

    const floatPrice = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ...validPayload, ticketPrice: 12.5 });
    expect(floatPrice.status).toBe(400);

    const zeroSeats = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ...validPayload, totalSeats: 0 });
    expect(zeroSeats.status).toBe(400);

    const pastDate = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ...validPayload, startsAt: '2026-05-01T10:00:00.000Z' });
    expect(pastDate.status).toBe(400);
  });
});
