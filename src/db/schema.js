import {
  pgTable,
  bigint,
  bigserial,
  text,
  date,
  integer,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  telegramId: bigint('telegram_id', { mode: 'number' }).primaryKey(),
  username: text('username'),
  firstName: text('first_name'),
  lastName: text('last_name'),
  defaultOrigin: text('default_origin'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const tours = pgTable('tours', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  chatId: bigint('chat_id', { mode: 'number' }).notNull().unique(),
  organizerId: bigint('organizer_id', { mode: 'number' }).references(() => users.telegramId),
  startLocation: text('start_location'),
  startDate: date('start_date'),
  endLocation: text('end_location'),
  endDate: date('end_date'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const routes = pgTable(
  'routes',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    tourId: bigint('tour_id', { mode: 'number' })
      .notNull()
      .references(() => tours.id, { onDelete: 'cascade' }),
    userId: bigint('user_id', { mode: 'number' })
      .notNull()
      .references(() => users.telegramId),
    originCity: text('origin_city'),
    arrivalDate: date('arrival_date'),
    arrivalTimeApprox: text('arrival_time_approx'),
    departureDate: date('departure_date'),
    extraDaysBefore: integer('extra_days_before').default(0),
    extraDaysAfter: integer('extra_days_after').default(0),
    transitInfo: text('transit_info'),
    rawText: text('raw_text'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    tourUserUnique: uniqueIndex('routes_tour_user_unique').on(t.tourId, t.userId),
  }),
);

export const tourMembers = pgTable(
  'tour_members',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    tourId: bigint('tour_id', { mode: 'number' })
      .notNull()
      .references(() => tours.id, { onDelete: 'cascade' }),
    userId: bigint('user_id', { mode: 'number' })
      .notNull()
      .references(() => users.telegramId),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    uniq: uniqueIndex('tour_members_unique').on(t.tourId, t.userId),
  }),
);

export const matches = pgTable(
  'matches',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    tourId: bigint('tour_id', { mode: 'number' })
      .notNull()
      .references(() => tours.id, { onDelete: 'cascade' }),
    userAId: bigint('user_a_id', { mode: 'number' }).notNull(),
    userBId: bigint('user_b_id', { mode: 'number' }).notNull(),
    reason: text('reason').notNull(),
    notifiedAt: timestamp('notified_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    uniq: uniqueIndex('matches_unique').on(t.tourId, t.userAId, t.userBId, t.reason),
  }),
);
