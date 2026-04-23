import { getRoutesForTour } from '../db/index.js';

/**
 * @param {number} tourId
 * @param {number} userId  user whose route was just added/updated
 * @returns {Promise<Array<{otherUserId: number, reason: string, details: object}>>}
 */
export async function findMatches(tourId, userId) {
  const allRoutes = await getRoutesForTour(tourId);
  const mine = allRoutes.find((r) => r.userId === userId);
  if (!mine) return [];

  const others = allRoutes.filter((r) => r.userId !== userId);
  const matches = [];

  for (const other of others) {
    if (
      mine.originCity &&
      other.originCity &&
      cityKey(mine.originCity) === cityKey(other.originCity)
    ) {
      matches.push({
        otherUserId: other.userId,
        reason: 'origin',
        details: { city: mine.originCity },
      });
    }

    if (mine.arrivalDate && other.arrivalDate && mine.arrivalDate === other.arrivalDate) {
      matches.push({
        otherUserId: other.userId,
        reason: 'arrival_day',
        details: { date: mine.arrivalDate },
      });
    }

    if (mine.departureDate && other.departureDate && mine.departureDate === other.departureDate) {
      matches.push({
        otherUserId: other.userId,
        reason: 'departure_day',
        details: { date: mine.departureDate },
      });
    }

    if ((mine.extraDaysBefore ?? 0) > 0 && (other.extraDaysBefore ?? 0) > 0) {
      matches.push({
        otherUserId: other.userId,
        reason: 'extra_days_before',
        details: {},
      });
    }

    if ((mine.extraDaysAfter ?? 0) > 0 && (other.extraDaysAfter ?? 0) > 0) {
      matches.push({
        otherUserId: other.userId,
        reason: 'extra_days_after',
        details: {},
      });
    }
  }

  return matches;
}

function cityKey(city) {
  return city.trim().toLowerCase();
}
