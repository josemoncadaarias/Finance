/**
 * The days of the year's summary (`year-summary.service.ts`), as plain
 * functions so the tests run them without Angular.
 */
import { isoDay, type Period } from '../filters/period';

/** The hour 1 January rings, the same as the month's summary. */
export const YEAR_SUMMARY_HOUR = 9;
/** Más shows last year waiting until the end of this month (March). */
export const PENDING_UNTIL_MONTH = 3;

/** The whole of a calendar year as a period. */
export function yearPeriod(year: number): Period {
  return { kind: 'year', from: isoDay(new Date(year, 0, 1)), to: isoDay(new Date(year, 11, 31)) };
}

/**
 * The year that may be waiting in Más on `day`: last year, from 1 January to
 * the end of March, unless it was seen already. Null otherwise.
 */
export function yearToShow(day: Date, seen: number | null): number | null {
  if (day.getMonth() + 1 > PENDING_UNTIL_MONTH) return null;
  const last = day.getFullYear() - 1;
  return seen === last ? null : last;
}

/** When the notice about the year running on `day` rings: 1 January next, at 9. */
export function yearNoticeAt(day: Date): Date {
  return new Date(day.getFullYear() + 1, 0, 1, YEAR_SUMMARY_HOUR, 0, 0, 0);
}

/**
 * December's month notice would ring on 1 January, the day the year's rings:
 * that day only the year's does. December still waits in Más once the year
 * has been looked at.
 */
export function monthNoticeSkipped(day: Date): boolean {
  return day.getMonth() === 11;
}
