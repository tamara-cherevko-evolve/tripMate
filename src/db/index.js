import 'dotenv/config';
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { desc, eq } from 'drizzle-orm';
import * as schema from './schema.js';
import { users, tours, routes, tourMembers, matches } from './schema.js';

const { Pool } = pg;

export const pool = new Pool({ ssl: true });
export const db = drizzle(pool, { schema });

export async function getUser(telegramId) {
  const [row] = await db.select().from(users).where(eq(users.telegramId, telegramId)).limit(1);
  return row ?? null;
}

export async function upsertUser(tgUser) {
  const values = {
    telegramId: tgUser.id,
    username: tgUser.username ?? null,
    firstName: tgUser.first_name ?? null,
    lastName: tgUser.last_name ?? null,
  };
  await db
    .insert(users)
    .values(values)
    .onConflictDoUpdate({
      target: users.telegramId,
      set: {
        username: values.username,
        firstName: values.firstName,
        lastName: values.lastName,
      },
    });
}

export async function getOrCreateTour(chatId, organizerId) {
  await db
    .insert(tours)
    .values({ chatId, organizerId })
    .onConflictDoNothing({ target: tours.chatId });

  const [row] = await db.select().from(tours).where(eq(tours.chatId, chatId)).limit(1);
  return row;
}

export async function getTourByChatId(chatId) {
  const [row] = await db.select().from(tours).where(eq(tours.chatId, chatId)).limit(1);
  return row ?? null;
}

export async function updateTour(chatId, { startLocation, startDate, endLocation, endDate }) {
  await db
    .update(tours)
    .set({ startLocation, startDate, endLocation, endDate })
    .where(eq(tours.chatId, chatId));
}

export async function findLatestTourForOrganizer(organizerId) {
  const [row] = await db
    .select()
    .from(tours)
    .where(eq(tours.organizerId, organizerId))
    .orderBy(desc(tours.createdAt))
    .limit(1);
  return row ?? null;
}

export async function addTourMember(tourId, userId) {
  await db
    .insert(tourMembers)
    .values({ tourId, userId })
    .onConflictDoNothing({ target: [tourMembers.tourId, tourMembers.userId] });
}

export async function getTourMembers(tourId) {
  return db.select().from(tourMembers).where(eq(tourMembers.tourId, tourId));
}

export async function saveRoute(tourId, userId, fields) {
  const values = {
    tourId,
    userId,
    rawText: fields.rawText ?? null,
    originCity: fields.originCity ?? null,
    arrivalDate: fields.arrivalDate ?? null,
    arrivalTimeApprox: fields.arrivalTimeApprox ?? null,
    departureDate: fields.departureDate ?? null,
    extraDaysBefore: fields.extraDaysBefore ?? 0,
    extraDaysAfter: fields.extraDaysAfter ?? 0,
    transitInfo: fields.transitInfo ?? null,
  };
  await db
    .insert(routes)
    .values(values)
    .onConflictDoUpdate({
      target: [routes.tourId, routes.userId],
      set: {
        rawText: values.rawText,
        originCity: values.originCity,
        arrivalDate: values.arrivalDate,
        arrivalTimeApprox: values.arrivalTimeApprox,
        departureDate: values.departureDate,
        extraDaysBefore: values.extraDaysBefore,
        extraDaysAfter: values.extraDaysAfter,
        transitInfo: values.transitInfo,
        updatedAt: new Date(),
      },
    });
}

export async function getRoutesForTour(tourId) {
  return db.select().from(routes).where(eq(routes.tourId, tourId));
}

export async function recordMatch(tourId, userAId, userBId, reason) {
  // Deterministic pair order so (A,B) and (B,A) collapse to the same row.
  const [lo, hi] = userAId < userBId ? [userAId, userBId] : [userBId, userAId];
  const result = await db
    .insert(matches)
    .values({ tourId, userAId: lo, userBId: hi, reason })
    .onConflictDoNothing({
      target: [matches.tourId, matches.userAId, matches.userBId, matches.reason],
    })
    .returning({ id: matches.id });
  return result.length > 0;
}
