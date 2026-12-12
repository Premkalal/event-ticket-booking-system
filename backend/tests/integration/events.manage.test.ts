import request from 'supertest';
import { createApp } from '../../src/app';
import { prisma } from '../../src/config/prisma';
import { FixedClock } from '../../src/domain/clock';
import { resetDatabase } from '../helpers/db';
import { createTestUser } from '../helpers/auth';

describe('PUT /api/events/:id, DELETE /api/events/:id, POST /api/events/:id/add-seats', () => {
  const jwtSecret = 'integration-test-secret-at-least-32-chars';
  const fixedNow = new Date('2026-06-01T10:00:00.000Z');
  const clock = new FixedClock(fixedNow);
  const app = createApp({ prisma, clock, jwtSecret, jwtExpiresIn: '1h' });

  let adminToken: string;
  let userToken: string;
  let userId: string;

  beforeEach(async () => {
    await resetDatabase(prisma);
    clock.setNow(fixedNow);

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
    userId = user.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  describe('PUT /api/events/:id', () => {
    it('should forbid non-admin with 403 and allow ADMIN to update details including own eventCode', async () => {
      const event = await prisma.event.create({
        data: {
          eventCode: 'EVT-01',
          name: 'Original Name',
          venue: 'Old Venue',
          category: 'CONCERT',
          startsAt: new Date('2026-07-01T18:00:00.000Z'),
          ticketPrice: 100000,
          totalSeats: 100,
          seatsAvailable: 80,
        },
      });

      const forbidden = await request(app)
        .put(`/api/events/${event.id}`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ name: 'Hacked' });
      expect(forbidden.status).toBe(403);

      const updated = await request(app)
        .put(`/api/events/${event.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: ' evt-01 ',
          name: 'Updated Name',
          totalSeats: 50,
          ticketPrice: 150000,
        });

      expect(updated.status).toBe(200);
      expect(updated.body.event.eventCode).toBe('EVT-01');
      expect(updated.body.event.name).toBe('Updated Name');
      expect(updated.body.event.totalSeats).toBe(50);
      // 20 seats already booked (100 - 80), so new seatsAvailable = 50 - 20 = 30
      expect(updated.body.event.seatsAvailable).toBe(30);
      expect(updated.body.event.ticketPrice).toBe(150000);
    });

    it('should return 409 when reducing totalSeats below already booked seats or using another event code', async () => {
      const event1 = await prisma.event.create({
        data: {
          eventCode: 'EVT-01',
          name: 'Event One',
          venue: 'Venue A',
          category: 'CONCERT',
          startsAt: new Date('2026-07-01T18:00:00.000Z'),
          ticketPrice: 100000,
          totalSeats: 100,
          seatsAvailable: 80, // 20 booked
        },
      });
      await prisma.event.create({
        data: {
          eventCode: 'EVT-02',
          name: 'Event Two',
          venue: 'Venue B',
          category: 'SPORTS',
          startsAt: new Date('2026-07-05T18:00:00.000Z'),
          ticketPrice: 100000,
          totalSeats: 50,
          seatsAvailable: 50,
        },
      });

      const tooFewSeats = await request(app)
        .put(`/api/events/${event1.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ totalSeats: 19 });
      expect(tooFewSeats.status).toBe(409);

      const dupCode = await request(app)
        .put(`/api/events/${event1.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ eventCode: 'evt-02' });
      expect(dupCode.status).toBe(409);
      expect(dupCode.body.error.code).toBe('DUPLICATE_EVENT_CODE');
    });

    it('should reject editing a past event schedule with 409', async () => {
      const pastEvent = await prisma.event.create({
        data: {
          eventCode: 'PAST-99',
          name: 'Past Event',
          venue: 'Old Arena',
          category: 'THEATRE',
          startsAt: new Date('2026-05-01T18:00:00.000Z'),
          ticketPrice: 50000,
          totalSeats: 50,
          seatsAvailable: 50,
        },
      });

      const res = await request(app)
        .put(`/api/events/${pastEvent.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ startsAt: '2026-08-01T18:00:00.000Z' });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('EVENT_ALREADY_STARTED');
    });
  });

  describe('DELETE /api/events/:id', () => {
    it('should soft delete event, cancel all CONFIRMED bookings atomically, and return 404 if deleted again', async () => {
      const event = await prisma.event.create({
        data: {
          eventCode: 'DEL-99',
          name: 'Cancellable Show',
          venue: 'Main Hall',
          category: 'THEATRE',
          startsAt: new Date('2026-07-10T18:00:00.000Z'),
          ticketPrice: 50000,
          totalSeats: 100,
          seatsAvailable: 97,
        },
      });
      const booking = await prisma.booking.create({
        data: {
          userId,
          eventId: event.id,
          tickets: 3,
          ticketPriceAtBooking: 50000,
          totalPrice: 150000,
          status: 'CONFIRMED',
        },
      });

      const forbidden = await request(app)
        .delete(`/api/events/${event.id}`)
        .set('Authorization', `Bearer ${userToken}`);
      expect(forbidden.status).toBe(403);

      const deleted = await request(app)
        .delete(`/api/events/${event.id}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(deleted.status).toBe(200);
      expect(deleted.body.cancelledBookingsCount).toBe(1);

      const refreshedEvent = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
      expect(refreshedEvent.deletedAt).not.toBeNull();

      const refreshedBooking = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
      expect(refreshedBooking.status).toBe('CANCELLED');
      expect(refreshedBooking.cancelledAt).not.toBeNull();

      const deleteAgain = await request(app)
        .delete(`/api/events/${event.id}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(deleteAgain.status).toBe(404);
    });
  });

  describe('POST /api/events/:id/add-seats', () => {
    it('should atomically increment totalSeats and seatsAvailable for ADMIN and reject invalid inputs or past events', async () => {
      const upcoming = await prisma.event.create({
        data: {
          eventCode: 'ADD-01',
          name: 'Growing Conf',
          venue: 'Expo Center',
          category: 'CONFERENCE',
          startsAt: new Date('2026-07-20T09:00:00.000Z'),
          ticketPrice: 100000,
          totalSeats: 100,
          seatsAvailable: 10,
        },
      });
      const past = await prisma.event.create({
        data: {
          eventCode: 'PAST-02',
          name: 'Past Conf',
          venue: 'Expo Center',
          category: 'CONFERENCE',
          startsAt: new Date('2026-05-20T09:00:00.000Z'),
          ticketPrice: 100000,
          totalSeats: 100,
          seatsAvailable: 10,
        },
      });

      const forbidden = await request(app)
        .post(`/api/events/${upcoming.id}/add-seats`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ seats: 25 });
      expect(forbidden.status).toBe(403);

      for (const badSeats of [0, -5, 2.5, 100001, '10']) {
        const bad = await request(app)
          .post(`/api/events/${upcoming.id}/add-seats`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ seats: badSeats });
        expect(bad.status).toBe(400);
      }

      const pastRes = await request(app)
        .post(`/api/events/${past.id}/add-seats`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ seats: 10 });
      expect(pastRes.status).toBe(409);

      const missingRes = await request(app)
        .post('/api/events/00000000-0000-4000-8000-000000000000/add-seats')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ seats: 10 });
      expect(missingRes.status).toBe(404);

      const ok = await request(app)
        .post(`/api/events/${upcoming.id}/add-seats`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ seats: 25 });
      expect(ok.status).toBe(200);
      expect(ok.body.event.totalSeats).toBe(125);
      expect(ok.body.event.seatsAvailable).toBe(35);
    });
  });
});
