import request from 'supertest';
import { createApp } from '../../src/app';
import { prisma } from '../../src/config/prisma';
import { FixedClock } from '../../src/domain/clock';
import { resetDatabase } from '../helpers/db';
import { createTestUser } from '../helpers/auth';

describe('POST /api/events/:id/book & GET /api/bookings/me', () => {
  const jwtSecret = 'integration-test-secret-at-least-32-chars';
  const fixedNow = new Date('2026-06-01T10:00:00.000Z');
  const clock = new FixedClock(fixedNow);
  const app = createApp({ prisma, clock, jwtSecret, jwtExpiresIn: '1h' });

  let userToken: string;
  let adminToken: string;
  let userId: string;

  beforeEach(async () => {
    await resetDatabase(prisma);
    clock.setNow(fixedNow);

    const user = await createTestUser(prisma, jwtSecret, {
      email: 'buyer@example.com',
      role: 'USER',
    });
    const admin = await createTestUser(prisma, jwtSecret, {
      email: 'admin@example.com',
      role: 'ADMIN',
    });
    userToken = user.token;
    userId = user.id;
    adminToken = admin.token;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('should reject unauthenticated requests with 401 and malformed UUIDs with 400', async () => {
    const unauth = await request(app).post('/api/events/00000000-0000-4000-8000-000000000000/book').send({ tickets: 1 });
    expect(unauth.status).toBe(401);

    const badUuid = await request(app)
      .post('/api/events/not-a-uuid/book')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 1 });
    expect(badUuid.status).toBe(400);
  });

  it('should enforce 404 for nonexistent/deleted events and 409 for already-started events', async () => {
    const missing = await request(app)
      .post('/api/events/00000000-0000-4000-8000-000000000000/book')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 1 });
    expect(missing.status).toBe(404);

    const deletedEvt = await prisma.event.create({
      data: {
        eventCode: 'DEL-BK',
        name: 'Deleted Show',
        venue: 'Hall',
        category: 'THEATRE',
        startsAt: new Date('2026-07-01T18:00:00.000Z'),
        ticketPrice: 50000,
        totalSeats: 20,
        seatsAvailable: 20,
        deletedAt: new Date('2026-05-20T10:00:00.000Z'),
      },
    });
    const deletedRes = await request(app)
      .post(`/api/events/${deletedEvt.id}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 1 });
    expect(deletedRes.status).toBe(404);

    const startedEvt = await prisma.event.create({
      data: {
        eventCode: 'PAST-BK',
        name: 'Started Show',
        venue: 'Hall',
        category: 'CONCERT',
        startsAt: new Date('2026-06-01T09:59:59.000Z'),
        ticketPrice: 50000,
        totalSeats: 20,
        seatsAvailable: 20,
      },
    });
    const startedRes = await request(app)
      .post(`/api/events/${startedEvt.id}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 1 });
    expect(startedRes.status).toBe(409);
    expect(startedRes.body.error.code).toBe('EVENT_ALREADY_STARTED');
  });

  it('should reject invalid ticket quantities without changing seatsAvailable', async () => {
    const evt = await prisma.event.create({
      data: {
        eventCode: 'VAL-BK',
        name: 'Validation Show',
        venue: 'Hall',
        category: 'SPORTS',
        startsAt: new Date('2026-07-10T18:00:00.000Z'),
        ticketPrice: 50000,
        totalSeats: 10,
        seatsAvailable: 5,
      },
    });

    const badPayloads = [
      { tickets: 0 },
      { tickets: -1 },
      { tickets: 1.5 },
      { tickets: '2' },
      { tickets: null },
      {},
      { tickets: 999999999 },
    ];

    for (const payload of badPayloads) {
      const res = await request(app)
        .post(`/api/events/${evt.id}/book`)
        .set('Authorization', `Bearer ${userToken}`)
        .send(payload);
      expect(res.status).toBe(400);
    }

    const overAvailable = await request(app)
      .post(`/api/events/${evt.id}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 6 });
    expect(overAvailable.status).toBe(409);
    expect(overAvailable.body.error.code).toBe('SEATS_UNAVAILABLE');
    expect(overAvailable.body.error.message).toContain('5');

    const fresh = await prisma.event.findUniqueOrThrow({ where: { id: evt.id } });
    expect(fresh.seatsAvailable).toBe(5);
  });

  it('should book exact remaining seats (making event sold out), reject subsequent bookings, and preserve price snapshot', async () => {
    const evt = await prisma.event.create({
      data: {
        eventCode: 'SNAP-01',
        name: 'Snapshot Concert',
        venue: 'Arena',
        category: 'CONCERT',
        startsAt: new Date('2026-07-15T19:00:00.000Z'),
        ticketPrice: 125000,
        totalSeats: 4,
        seatsAvailable: 4,
      },
    });

    const bookRes = await request(app)
      .post(`/api/events/${evt.id}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 4 });

    expect(bookRes.status).toBe(201);
    expect(bookRes.body.booking).toEqual(
      expect.objectContaining({
        userId,
        eventId: evt.id,
        tickets: 4,
        ticketPriceAtBooking: 125000,
        totalPrice: 500000,
        status: 'CONFIRMED',
      }),
    );

    // Booking sold-out event fails with 409
    const soldOutAttempt = await request(app)
      .post(`/api/events/${evt.id}/book`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ tickets: 1 });
    expect(soldOutAttempt.status).toBe(409);
    expect(soldOutAttempt.body.error.code).toBe('SEATS_UNAVAILABLE');

    // Update event price; booking snapshot total must remain 500000
    await request(app)
      .put(`/api/events/${evt.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ticketPrice: 200000 });

    const myBookings = await request(app)
      .get('/api/bookings/me')
      .set('Authorization', `Bearer ${userToken}`);
    expect(myBookings.status).toBe(200);
    expect(myBookings.body.bookings).toHaveLength(1);
    expect(myBookings.body.bookings[0].ticketPriceAtBooking).toBe(125000);
    expect(myBookings.body.bookings[0].totalPrice).toBe(500000);
    expect(myBookings.body.bookings[0].cancellable).toBe(true);
  });

  it('should prevent overselling under 20 concurrent booking requests for 5 available seats', async () => {
    const evt = await prisma.event.create({
      data: {
        eventCode: 'RACE-01',
        name: 'High Demand Drop',
        venue: 'Dome',
        category: 'CONCERT',
        startsAt: new Date('2026-08-01T19:00:00.000Z'),
        ticketPrice: 50000,
        totalSeats: 5,
        seatsAvailable: 5,
      },
    });

    const requests = Array.from({ length: 20 }, () =>
      request(app)
        .post(`/api/events/${evt.id}/book`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ tickets: 1 }),
    );

    const responses = await Promise.all(requests);
    const successes = responses.filter((r) => r.status === 201);
    const conflicts = responses.filter((r) => r.status === 409);

    expect(successes).toHaveLength(5);
    expect(conflicts).toHaveLength(15);

    const refreshed = await prisma.event.findUniqueOrThrow({ where: { id: evt.id } });
    expect(refreshed.seatsAvailable).toBe(0);

    const bookingCount = await prisma.booking.count({ where: { eventId: evt.id } });
    expect(bookingCount).toBe(5);
  });
});
