import request from 'supertest';
import { createApp } from '../../src/app';
import { prisma } from '../../src/config/prisma';
import { FixedClock } from '../../src/domain/clock';
import { resetDatabase } from '../helpers/db';
import { createTestUser } from '../helpers/auth';

describe('GET /api/events, /api/events/search, /api/events/:id', () => {
  const jwtSecret = 'integration-test-secret-at-least-32-chars';
  const fixedNow = new Date('2026-06-01T10:00:00.000Z');
  const clock = new FixedClock(fixedNow);
  const app = createApp({ prisma, clock, jwtSecret, jwtExpiresIn: '1h' });

  let userToken: string;

  beforeEach(async () => {
    await resetDatabase(prisma);
    clock.setNow(fixedNow);

    const user = await createTestUser(prisma, jwtSecret, {
      email: 'viewer@example.com',
      role: 'USER',
    });
    userToken = user.token;

    await prisma.event.createMany({
      data: [
        {
          eventCode: 'PAST-01',
          name: 'Past Symphony',
          venue: 'Old Hall',
          category: 'CONCERT',
          startsAt: new Date('2026-05-15T18:00:00.000Z'),
          ticketPrice: 50000,
          totalSeats: 100,
          seatsAvailable: 50,
        },
        {
          eventCode: 'DEL-01',
          name: 'Deleted Concert',
          venue: 'Ghost Arena',
          category: 'CONCERT',
          startsAt: new Date('2026-06-20T18:00:00.000Z'),
          ticketPrice: 50000,
          totalSeats: 100,
          seatsAvailable: 50,
          deletedAt: new Date('2026-05-30T10:00:00.000Z'),
        },
        {
          eventCode: 'UP-02',
          name: 'Championship Finals',
          venue: 'National Stadium',
          category: 'SPORTS',
          startsAt: new Date('2026-07-10T18:00:00.000Z'),
          ticketPrice: 200000,
          totalSeats: 500,
          seatsAvailable: 0,
        },
        {
          eventCode: 'UP-01',
          name: '100% Indie_Rock "Live"',
          venue: 'Indigo Club',
          category: 'CONCERT',
          startsAt: new Date('2026-06-15T18:00:00.000Z'),
          ticketPrice: 100000,
          totalSeats: 200,
          seatsAvailable: 20,
        },
        {
          eventCode: 'UP-03',
          name: 'CraftConf India',
          venue: 'Tech Park Auditorium',
          category: 'CONFERENCE',
          startsAt: new Date('2026-08-05T09:00:00.000Z'),
          ticketPrice: 300000,
          totalSeats: 300,
          seatsAvailable: 120,
        },
      ],
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  describe('GET /api/events', () => {
    it('should exclude past and soft-deleted events, sort by startsAt asc, compute flags, and paginate', async () => {
      const res = await request(app)
        .get('/api/events?page=1&pageSize=2')
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(200);
      expect(res.body.pagination).toEqual({
        page: 1,
        pageSize: 2,
        total: 3,
        totalPages: 2,
      });
      expect(res.body.events.map((e: { eventCode: string }) => e.eventCode)).toEqual([
        'UP-01',
        'UP-02',
      ]);
      expect(res.body.events[0]).toEqual(
        expect.objectContaining({ soldOut: false, started: false }),
      );
      expect(res.body.events[1]).toEqual(
        expect.objectContaining({ soldOut: true, started: false }),
      );

      const page2 = await request(app)
        .get('/api/events?page=2&pageSize=2')
        .set('Authorization', `Bearer ${userToken}`);
      expect(page2.status).toBe(200);
      expect(page2.body.events.map((e: { eventCode: string }) => e.eventCode)).toEqual(['UP-03']);
    });
  });

  describe('GET /api/events/search', () => {
    it('should not be shadowed by /:id and should filter by individual and combined criteria', async () => {
      const byName = await request(app)
        .get('/api/events/search?name=craftconf')
        .set('Authorization', `Bearer ${userToken}`);
      expect(byName.status).toBe(200);
      expect(byName.body.events.map((e: { eventCode: string }) => e.eventCode)).toEqual(['UP-03']);

      const byVenue = await request(app)
        .get('/api/events/search?venue=stadium')
        .set('Authorization', `Bearer ${userToken}`);
      expect(byVenue.status).toBe(200);
      expect(byVenue.body.events.map((e: { eventCode: string }) => e.eventCode)).toEqual(['UP-02']);

      const byCategory = await request(app)
        .get('/api/events/search?category=CONCERT')
        .set('Authorization', `Bearer ${userToken}`);
      expect(byCategory.status).toBe(200);
      expect(byCategory.body.events.map((e: { eventCode: string }) => e.eventCode)).toEqual([
        'UP-01',
      ]);

      const byDateAndPrice = await request(app)
        .get(
          '/api/events/search?dateFrom=2026-06-01T00:00:00.000Z&dateTo=2026-07-31T23:59:59.000Z&minPrice=100000&maxPrice=200000',
        )
        .set('Authorization', `Bearer ${userToken}`);
      expect(byDateAndPrice.status).toBe(200);
      expect(byDateAndPrice.body.events.map((e: { eventCode: string }) => e.eventCode)).toEqual([
        'UP-01',
        'UP-02',
      ]);
    });

    it('should treat special characters like %, _, and quotes literally without wildcard leakage', async () => {
      const percentSearch = await request(app)
        .get('/api/events/search?name=%25')
        .set('Authorization', `Bearer ${userToken}`);
      expect(percentSearch.status).toBe(200);
      expect(percentSearch.body.events.map((e: { eventCode: string }) => e.eventCode)).toEqual([
        'UP-01',
      ]);

      const underscoreSearch = await request(app)
        .get('/api/events/search?name=Indie_Rock')
        .set('Authorization', `Bearer ${userToken}`);
      expect(underscoreSearch.status).toBe(200);
      expect(underscoreSearch.body.events.map((e: { eventCode: string }) => e.eventCode)).toEqual([
        'UP-01',
      ]);

      const noMatchUnderscore = await request(app)
        .get('/api/events/search?name=Craft_onf')
        .set('Authorization', `Bearer ${userToken}`);
      expect(noMatchUnderscore.status).toBe(200);
      expect(noMatchUnderscore.body.events).toHaveLength(0);
    });

    it('should return 400 when dateFrom > dateTo, minPrice > maxPrice, or category is invalid', async () => {
      const badDateRange = await request(app)
        .get('/api/events/search?dateFrom=2026-08-01T00:00:00.000Z&dateTo=2026-07-01T00:00:00.000Z')
        .set('Authorization', `Bearer ${userToken}`);
      expect(badDateRange.status).toBe(400);

      const badPriceRange = await request(app)
        .get('/api/events/search?minPrice=5000&maxPrice=1000')
        .set('Authorization', `Bearer ${userToken}`);
      expect(badPriceRange.status).toBe(400);

      const badCategory = await request(app)
        .get('/api/events/search?category=INVALID')
        .set('Authorization', `Bearer ${userToken}`);
      expect(badCategory.status).toBe(400);
    });
  });

  describe('GET /api/events/:id', () => {
    it('should return 200 for existing event, 404 for missing/soft-deleted, and 400 for malformed UUID', async () => {
      const active = await prisma.event.findUniqueOrThrow({ where: { eventCode: 'UP-01' } });
      const deleted = await prisma.event.findUniqueOrThrow({ where: { eventCode: 'DEL-01' } });

      const found = await request(app)
        .get(`/api/events/${active.id}`)
        .set('Authorization', `Bearer ${userToken}`);
      expect(found.status).toBe(200);
      expect(found.body.event.eventCode).toBe('UP-01');

      const deletedRes = await request(app)
        .get(`/api/events/${deleted.id}`)
        .set('Authorization', `Bearer ${userToken}`);
      expect(deletedRes.status).toBe(404);

      const missingRes = await request(app)
        .get('/api/events/00000000-0000-4000-8000-000000000000')
        .set('Authorization', `Bearer ${userToken}`);
      expect(missingRes.status).toBe(404);

      const invalidUuid = await request(app)
        .get('/api/events/not-a-uuid')
        .set('Authorization', `Bearer ${userToken}`);
      expect(invalidUuid.status).toBe(400);
    });
  });
});
