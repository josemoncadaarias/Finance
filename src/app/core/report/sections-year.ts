/**
 * "Tu año" (Jose, 2026-12-31): the year's summary is the Reporte on the whole
 * year, as the month's summary is the Reporte on the month - no second report.
 * These two sections are what only a year has to say, and they show only when
 * the Reporte is on a calendar year:
 *
 * - `yearAtAGlance`: the dearest and the cheapest month, the month that left
 *   the most, how many months spent more than came in, and - with every
 *   account in view - what went to cards and loans, what the accounts earned,
 *   the cashback and the 4x1000 of the year.
 * - `capsOfYear`: each spending cap of Presupuestos, in how many months of
 *   the year it was kept, counted from the month it was made.
 *
 * Pure functions on `ReportData`; the database side is `year-extras.ts`.
 */

import { totalsOf, type Movement } from '../../features/movements/group-movements';
import { monthName } from '../filters/period';
import { differenceForReading } from '../database/money';
import { count, money, text, type FiguresBlock, type RankedBlock, type Section } from './blocks';
import { daysElapsed, monthsIn, type ReportData } from './report-data';
import { fill } from './report-words';

/** What a year has beyond its movements, gathered with every account in view. */
export interface YearExtras {
  year: number;
  /** Money moved into credit cards and loans in the year, in the report's currency. */
  debtPaidMinor: number;
  /** Interest of the person's own accounts, less withholding, in pesos. Null where none earn. */
  interestNetMinor: number | null;
  /** What the person's own investments grew by in the year, taken out or not, in pesos. */
  investedMinor: number | null;
  /** Cashback written down in the year, pesos accounts of the person's own. */
  cashbackMinor: number;
  /** The 4x1000 paid in the year (`gmfPaidInYear`). */
  gmfMinor: number;
  /** Typed into that year's tax simulation for what the app has no record of (`typedInSimulation`). */
  cashbackTypedMinor?: number;
  gmfTypedMinor?: number;
  /** Each cap: months of the year it was kept, of the months it existed and ended. */
  caps: readonly YearCap[];
}

export interface YearCap {
  name: string;
  kept: number;
  months: number;
}

/** Whether the period on screen is one calendar year. */
export function isCalendarYear(data: Pick<ReportData, 'period'>): boolean {
  const { kind, from, to } = data.period;
  return kind === 'year' && !!from && !!to && from.endsWith('-01-01') && to.endsWith('-12-31')
    && from.slice(0, 4) === to.slice(0, 4);
}

/** The months of the year that have ended (all twelve once the year has). */
export function finishedMonths(data: ReportData): string[] {
  const months = monthsIn(data.period, data.today);
  const { whole } = daysElapsed(data);
  if (whole) return months;
  const running = data.today.slice(0, 7);
  return months.filter(month => month !== running);
}

/** "Diciembre", in the reader's language. */
function nameOfMonth(month: string, locale: string): string {
  const [year, at] = month.split('-').map(Number);
  const name = monthName(new Date(year, at - 1, 1), locale);
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
}

/** The year's months with what came in and went out in each. */
export function monthTotals(data: ReportData): { month: string; inMinor: number; outMinor: number }[] {
  const grouped = new Map<string, Movement[]>();
  for (const movement of data.movements) {
    const month = movement.transaction.occurred_on.slice(0, 7);
    const found = grouped.get(month);
    if (found) found.push(movement);
    else grouped.set(month, [movement]);
  }
  return finishedMonths(data).map(month => {
    const totals = totalsOf(grouped.get(month) ?? [], data.basis);
    return { month, inMinor: totals.inMinor, outMinor: totals.outMinor };
  });
}

export const yearAtAGlance: Section<ReportData> = data => {
  if (!isCalendarYear(data) || data.movements.length === 0) return null;
  const words = data.words;
  // A month with nothing at all is not "the cheapest month": nobody used the app then.
  const months = monthTotals(data).filter(m => m.inMinor > 0 || m.outMinor > 0);
  const figures: FiguresBlock['figures'] = [];

  if (months.length >= 2) {
    const dearest = months.reduce((a, b) => (b.outMinor > a.outMinor ? b : a));
    const cheapest = months.reduce((a, b) => (b.outMinor < a.outMinor ? b : a));
    figures.push(
      { label: words['report.year.dearest'], value: money(dearest.outMinor, data.currency), tone: 'bad', note: nameOfMonth(dearest.month, data.locale) },
      { label: words['report.year.cheapest'], value: money(cheapest.outMinor, data.currency), tone: 'good', note: nameOfMonth(cheapest.month, data.locale) },
    );
    const best = months.reduce((a, b) => (b.inMinor - b.outMinor > a.inMinor - a.outMinor ? b : a));
    if (best.inMinor - best.outMinor > 0) {
      figures.push({
        label: words['report.year.bestLeft'], value: money(differenceForReading(best.inMinor, best.outMinor, data.currency), data.currency),
        tone: 'good', note: nameOfMonth(best.month, data.locale),
      });
    }
    const red = months.filter(m => m.outMinor > m.inMinor).length;
    figures.push({
      label: words['report.year.redMonths'], value: count(red), tone: red > 0 ? 'warn' : 'good',
      note: fill(words['report.year.redMonths.of'], { months: months.length }),
    });
  }

  const extras = data.year;
  if (extras && data.account === null) {
    if (extras.debtPaidMinor > 0) {
      figures.push({ label: words['report.year.debtPaid'], value: money(extras.debtPaidMinor, data.currency), note: words['report.year.debtPaid.note'] });
    }
    // Yields, cashback and the 4x1000 are in pesos: only beside a report in pesos.
    if (data.currency === 'COP') {
      if (extras.interestNetMinor !== null && extras.interestNetMinor > 0) {
        figures.push({ label: words['report.year.yields'], value: money(extras.interestNetMinor, 'COP'), tone: 'good', note: words['report.year.yields.note'] });
      }
      // A fund's growth is apart: its value went up, taken out or not (Jose, 2026-12-31).
      if (extras.investedMinor !== null && extras.investedMinor !== 0) {
        figures.push({
          label: words['report.year.invested'], value: money(extras.investedMinor, 'COP'),
          tone: extras.investedMinor > 0 ? 'good' : 'bad', note: words['report.year.invested.note'],
        });
      }
      // What was typed apart in the tax simulator adds up here too, and says so.
      const cashbackTyped = extras.cashbackTypedMinor ?? 0;
      const cashback = extras.cashbackMinor + cashbackTyped;
      if (cashback > 0) {
        figures.push({
          label: words['report.year.cashback'], value: money(cashback, 'COP'), tone: 'good',
          note: cashbackTyped > 0 ? words['report.year.withTyped'] : undefined,
        });
      }
      const gmfTyped = extras.gmfTypedMinor ?? 0;
      const gmf = extras.gmfMinor + gmfTyped;
      if (gmf > 0) {
        figures.push({
          label: words['report.year.gmf'], value: money(gmf, 'COP'), tone: 'bad',
          note: gmfTyped > 0 ? words['report.year.withTyped'] : undefined,
        });
      }
    }
  }

  if (figures.length === 0) return null;
  return {
    kind: 'figures',
    id: 'year',
    title: fill(words['report.year'], { year: data.period.from!.slice(0, 4) }),
    about: words['report.about.year'],
    figures,
  };
};

export const capsOfYear: Section<ReportData> = data => {
  if (!isCalendarYear(data) || data.account !== null) return null;
  const caps = (data.year?.caps ?? []).filter(cap => cap.months > 0);
  if (caps.length === 0) return null;
  const words = data.words;
  const rows: RankedBlock['rows'] = [...caps]
    .sort((a, b) => a.kept / a.months - b.kept / b.months || a.name.localeCompare(b.name))
    .map(cap => {
      const share = Math.round((cap.kept / cap.months) * 100);
      return {
        label: cap.name,
        value: text(fill(words['report.year.caps.kept'], { kept: cap.kept, months: cap.months })),
        share,
        tone: cap.kept === cap.months ? 'good' as const : share >= 50 ? 'warn' as const : 'bad' as const,
        flow: 'out' as const,
      };
    });
  return {
    kind: 'ranked',
    id: 'year-caps',
    title: words['report.year.caps'],
    about: words['report.about.year-caps'],
    rowsAre: words['report.caps.row'],
    rows,
  };
};

/**
 * In how many months each cap was kept: from the month it was made (or
 * January) to the last month that has ended. `stateOf` is Presupuestos' own
 * reading of a cap in a month, never worked out a second way.
 */
export function capsKept(
  caps: readonly { id: number; name: string; createdOn: string | null }[],
  months: readonly string[],
  stateOf: (id: number, month: string) => 'good' | 'fast' | 'close' | 'passed' | null,
): YearCap[] {
  return caps.map(cap => {
    const since = cap.createdOn?.slice(0, 7) ?? null;
    const counted = months.filter(month => since === null || month >= since);
    let kept = 0;
    let seen = 0;
    for (const month of counted) {
      const state = stateOf(cap.id, month);
      if (state === null) continue;
      seen += 1;
      if (state !== 'passed') kept += 1;
    }
    return { name: cap.name, kept, months: seen };
  });
}
