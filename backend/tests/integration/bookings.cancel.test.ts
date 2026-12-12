import request from 'supertest';
import { createApp } from '../../src/app';
import { prisma } from '../../src/config/prisma';
import { FixedClock } from '../../src/domain/clock';
import { resetDatabase } from '../helpers/db';
import { createTestUser } from '../helpers/auth';

describe('POST /api/bookings/:id/cancel', () => {
  const jwtSecret = 'integration-test-secret-at-least-32-chars';
  const fixedNow = new Date('2026-06-01T10:00:00.000Z');
  const clock = new FixedClock(fixedNow);
  const app = createApp({ prisma, clock, jwtSecret, jwtExpiresIn: '1h' });

  let ownerToken: string;
  let otherToken: string;

  beforeEach(async () => {
    await resetDatabase(prisma);
    clock.setNow(fixedNow);

    const owner = await createTestUser(prisma, jwtSecret, {
      email: 'owner@example.com',
      role: 'USER',
    });
    const other = await createTestUser(prisma, jwtSecret, {
      email: 'other@example.com',
      role: 'USER',
    });
    ownerToken = owner.token;
    otherToken = other.token;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('should cancel owner booking, restore seatsAvailable, and disallow double cancel', async () => {
    const evt = await prisma.event.create({
      data: {
        eventCode: 'CAN-01',
        name: 'Summer Jazz',
        venue: 'Garden Stage',
        category: 'CONCERT',
        startsAt: new Date('2026-07-01T18:00:00.000Z'),
        ticketPrice: 75000,
        totalSeats: 10,
        seatsAvailable: 10,
      },
    });

    const bookRes = await request(app)
      .post(`/api/events/${evt.id}/book`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ tickets: 4 });
    expect(bookRes.status).toBe(201);
    const bookingId = bookRes.body.booking.id as string;

    const cancelRes = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.booking.status).toBe('CANCELLED');
    expect(cancelRes.body.booking.cancelledAt).not.toBeNull();
    expect(cancelRes.body.booking.cancellable).toBe(false);

    const afterCancel = await prisma.event.findUniqueOrThrow({ where: { id: evt.id } });
    expect(afterCancel.seatsAvailable).toBe(10);

    // Double cancel must return 409 ALREADY_CANCELLED and NOT inflate seatsAvailable
    const doubleCancel = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(doubleCancel.status).toBe(409);
    expect(doubleCancel.body.error.code).toBe('ALREADY_CANCELLED');

    const afterDouble = await prisma.event.findUniqueOrThrow({ where: { id: evt.id } });
    expect(afterDouble.seatsAvailable).toBe(10);
  });

  it('should block non-owner with 403 and return 404 for nonexistent booking', async () => {
    const evt = await prisma.event.create({
      data: {
        eventCode: 'CAN-02',
        name: 'Tech Meetup',
        venue: 'Room 1',
        category: 'CONFERENCE',
        startsAt: new Date('2026-07-01T18:00:00.000Z'),
        ticketPrice: 50000,
        totalSeats: 20,
        seatsAvailable: 20,
      },
    });

    const bookRes = await request(app)
      .post(`/api/events/${evt.id}/book`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ tickets: 2 });
    const bookingId = bookRes.body.booking.id as string;

    const forbidden = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${otherToken}`);
    expect(forbidden.status).toBe(403);

    const missing = await request(app)
      .post('/api/bookings/00000000-0000-4000-8000-000000000000/cancel')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(missing.status).toBe(404);
  });

  it('should reject cancellation after event start time using Clock', async () => {
    const evt = await prisma.event.create({
      data: {
        eventCode: 'CAN-03',
        name: 'Evening Play',
        venue: 'Theatre',
        category: 'THEATRE',
        startsAt: new Date('2026-06-05T18:00:00.000Z'),
        ticketPrice: 60000,
        totalSeats: 30,
        seatsAvailable: 30,
      },
    });

    const bookRes = await request(app)
      .post(`/api/events/${evt.id}/book`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ tickets: 3 });
    const bookingId = bookRes.body.booking.id as string;

    // Advance Clock past event start time
    clock.setNow(new Date('2026-06-05T18:00:01.000Z'));

    const lateCancel = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(lateCancel.status).toBe(409);
    expect(lateCancel.body.error.code).toBe('EVENT_ALREADY_STARTED');

    const evtAfter = await prisma.event.findUniqueOrThrow({ where: { id: evt.id } });
    expect(evtAfter.seatsAvailable).toBe(27);
  });

  it('should restore seats only once under concurrent double-cancel requests', async () => {
    const evt = await prisma.event.create({
      data: {
        eventCode: 'CAN-RACE',
        name: 'Concurrent Cancel Show',
        venue: 'Arena',
        category: 'SPORTS',
        startsAt: new Date('2026-07-10T18:00:00.000Z'),
        ticketPrice: 80000,
        totalSeats: 10,
        seatsAvailable: 10,
      },
    });

    const bookRes = await request(app)
      .post(`/api/events/${evt.id}/book`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ tickets: 4 });
    const bookingId = bookRes.body.booking.id as string;

    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(app)
          .post(`/api/bookings/${bookingId}/cancel`)
          .set('Authorization', `Bearer ${ownerToken}`),
      ),
    );

    const successes = results.filter((r) => r.status === 200);
    const conflicts = results.filter((r) => r.status === 409);

    expect(successes).toHaveLength(1);
    expect(conflicts).toHaveLength(9);

    const evtAfter = await prisma.event.findUniqueOrThrow({ where: { id: evt.id } });
    expect(evtAfter.seatsAvailable).toBe(10);
  });
});
