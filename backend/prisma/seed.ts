import path from 'path';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import { EventCategory, PrismaClient } from '@prisma/client';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const prisma = new PrismaClient();
const BCRYPT_COST = 10;

interface SeedEvent {
  eventCode: string;
  name: string;
  venue: string;
  category: EventCategory;
  startsAt: Date;
  ticketPrice: number;
  totalSeats: number;
  seatsAvailable: number;
}

const SAMPLE_EVENTS: SeedEvent[] = [
  {
    eventCode: 'INDIE-2027',
    name: 'Indie Horizon Live',
    venue: 'Phoenix Marketcity Amphitheatre, Pune',
    category: 'CONCERT',
    startsAt: new Date('2027-02-14T14:00:00.000Z'),
    ticketPrice: 149900, // INR 1,499.00
    totalSeats: 200,
    seatsAvailable: 42,
  },
  {
    eventCode: 'CRAFT-CONF-27',
    name: 'Software Craftsmanship Summit 2027',
    venue: 'HICC Convention Centre, Hyderabad',
    category: 'CONFERENCE',
    startsAt: new Date('2027-03-10T04:00:00.000Z'),
    ticketPrice: 499900, // INR 4,999.00
    totalSeats: 350,
    seatsAvailable: 3, // Low-stock demo
  },
  {
    eventCode: 'CRICKET-DERBY',
    name: 'Premier T20 Night Clash',
    venue: 'M. Chinnaswamy Stadium, Bengaluru',
    category: 'SPORTS',
    startsAt: new Date('2027-04-04T14:00:00.000Z'),
    ticketPrice: 250000, // INR 2,500.00
    totalSeats: 500,
    seatsAvailable: 0, // Sold-out demo
  },
  {
    eventCode: 'HAMLET-2027',
    name: 'Hamlet: A Modern Staging',
    venue: 'Prithvi Theatre, Mumbai',
    category: 'THEATRE',
    startsAt: new Date('2027-04-20T13:30:00.000Z'),
    ticketPrice: 85000, // INR 850.00
    totalSeats: 120,
    seatsAvailable: 88,
  },
  {
    eventCode: 'DESIGN-EXPO-27',
    name: 'Interactive Systems & Makers Expo',
    venue: 'Science City Auditorium, Ahmedabad',
    category: 'OTHER',
    startsAt: new Date('2027-05-12T05:30:00.000Z'),
    ticketPrice: 60000, // INR 600.00
    totalSeats: 180,
    seatsAvailable: 180,
  },
  {
    eventCode: 'PAST-WINTER-26',
    name: 'Winter Classical Gala (Archive)',
    venue: 'NCPA Jamshed Bhabha Theatre, Mumbai',
    category: 'CONCERT',
    startsAt: new Date('2026-01-15T13:30:00.000Z'),
    ticketPrice: 120000,
    totalSeats: 100,
    seatsAvailable: 12,
  },
];

async function main(): Promise<void> {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;
  const adminName = process.env.ADMIN_NAME?.trim() || 'System Admin';

  if (!adminEmail || !adminPassword) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD environment variables are required to seed');
  }

  const adminHash = await bcrypt.hash(adminPassword, BCRYPT_COST);

  await prisma.user.upsert({
    where: { email: adminEmail },
    update: {
      name: adminName,
      passwordHash: adminHash,
      role: 'ADMIN',
    },
    create: {
      name: adminName,
      email: adminEmail,
      passwordHash: adminHash,
      role: 'ADMIN',
    },
  });

  for (const evt of SAMPLE_EVENTS) {
    await prisma.event.upsert({
      where: { eventCode: evt.eventCode },
      update: {
        name: evt.name,
        venue: evt.venue,
        category: evt.category,
        startsAt: evt.startsAt,
        ticketPrice: evt.ticketPrice,
        totalSeats: evt.totalSeats,
        seatsAvailable: evt.seatsAvailable,
        deletedAt: null,
      },
      create: evt,
    });
  }

  // eslint-disable-next-line no-console
  console.info(`Seeded admin (${adminEmail}) and ${SAMPLE_EVENTS.length} sample events.`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
