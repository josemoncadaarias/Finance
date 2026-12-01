/**
 * How a bank works out a yield it pays once a month - and learning it from
 * the figures the person already typed.
 *
 * Jose, 2026-12-01: every 1st of the month the monthly yields came out a few
 * pesos off the bank's and had to be corrected by hand. Read off his backup:
 * banks do not all work it out the same way.
 *
 * - **Which day's balance.** The app worked out each day on the balance the
 *   day BEFORE closed with - right for a bank that pays every day (the yield
 *   of the night lands the next morning), and verified on his daily banks.
 *   A bank that pays once a month counts each calendar day on that day's own
 *   closing balance: what moved on the 1st already counts on the 1st. Two of
 *   his banks match that to the centavo for two months running (October
 *   88,465.92 and November 85,641.60 on one; 622.29 on another).
 * - **The year.** 365 days, or 360 for some banks.
 * - **Interest on interest.** Some add each day's yield to the base of the
 *   next inside the month.
 * - **Rounding.** To the centavo each day, or only the month's total.
 *
 * Nothing here names a bank. A monthly product starts on `DEFAULT_METHOD` (the
 * one two banks proved) and, once the person corrects a whole month's figure,
 * takes the way of working it out that comes closest to what the bank paid
 * (`learnMethod`). One correction teaches it; every later one refines it.
 */

import { EA_SCALE } from './yield-math';

export interface PayMethod {
  /** Each day on its own closing balance, or on the day before's. */
  base: 'close' | 'open';
  /** Days the effective annual rate is spread over. */
  year: 365 | 360;
  /** Each day's yield joins the base of the next inside the period. */
  compound: boolean;
  /** Rounded to the centavo each day, or only the period's total. */
  round: 'day' | 'period';
}

/** Where a monthly product starts until a correction teaches otherwise. */
export const DEFAULT_METHOD: PayMethod = { base: 'close', year: 365, compound: false, round: 'day' };

/** Every way tried, the default first so it wins a tie. */
export function candidates(): PayMethod[] {
  const out: PayMethod[] = [DEFAULT_METHOD];
  for (const base of ['close', 'open'] as const) {
    for (const year of [365, 360] as const) {
      for (const compound of [false, true]) {
        for (const round of ['day', 'period'] as const) {
          const one = { base, year, compound, round };
          if (!sameMethod(one, DEFAULT_METHOD)) out.push(one);
        }
      }
    }
  }
  return out;
}

export function sameMethod(a: PayMethod, b: PayMethod): boolean {
  return a.base === b.base && a.year === b.year && a.compound === b.compound && a.round === b.round;
}

/** The daily rate behind an effective annual one, over the method's year. */
export function dailyFactor(annualRateScaled: number, year: 365 | 360): number {
  if (annualRateScaled <= 0) return 0;
  return Math.expm1(Math.log1p(annualRateScaled / EA_SCALE) / year);
}

/** One day of a period, as learning needs it. */
export interface PeriodDay {
  /** What the product held when the day started. */
  open: number;
  /** What it held when the day closed. */
  close: number;
  annual_rate_scaled: number;
}

/**
 * Each day's yield of a period under one method, in centavos, in order. The
 * engine works a period out day by day the same way (`MethodRunner`), so what
 * is learned here is exactly what it will write.
 */
export function periodYields(days: readonly PeriodDay[], method: PayMethod): number[] {
  const run = new MethodRunner(method);
  return days.map(day => run.next(method.base === 'close' ? day.close : day.open, day.annual_rate_scaled));
}

/**
 * Works one period out a day at a time: what came before carries the
 * interest on interest and the rounding of the period's total.
 */
export class MethodRunner {
  private earned = 0;
  private exact = 0;
  private readonly method: PayMethod;

  constructor(method: PayMethod) {
    this.method = method;
  }

  /** The base the day earns on, once interest on interest is added. */
  baseOf(balance: number): number {
    return this.method.compound ? balance + this.earned : balance;
  }

  /** The day's yield on `balance` (before interest on interest), in centavos. */
  next(balance: number, annualRateScaled: number): number {
    const base = this.baseOf(balance);
    const raw = base <= 0 ? 0 : base * dailyFactor(annualRateScaled, this.method.year);
    let gross: number;
    if (this.method.round === 'day') {
      gross = Math.round(raw);
    } else {
      gross = Math.round(this.exact + raw) - Math.round(this.exact);
      this.exact += raw;
    }
    this.earned += gross;
    return gross;
  }

  /** A day that was not worked out here (corrected by hand) still counts. */
  carry(gross: number): void {
    this.earned += gross;
    this.exact += gross;
  }
}

/** A whole period the bank paid, and what it paid. */
export interface PaidPeriod {
  days: PeriodDay[];
  paid: number;
}

export interface Learned {
  method: PayMethod;
  /** What the method still misses by, added over every period, in centavos. */
  gap: number;
  /** Periods it was learned from. */
  periods: number;
}

/**
 * The way of working it out that comes closest to what the bank paid over
 * every period given, or null with nothing to learn from. A method is only
 * taken over the default when it misses by less; a tie keeps the default.
 */
export function learnMethod(periods: readonly PaidPeriod[]): Learned | null {
  const usable = periods.filter(period => period.days.length > 0 && period.paid > 0);
  if (usable.length === 0) return null;
  let best: Learned | null = null;
  for (const method of candidates()) {
    let gap = 0;
    for (const period of usable) {
      const total = periodYields(period.days, method).reduce((sum, one) => sum + one, 0);
      gap += Math.abs(total - period.paid);
    }
    if (best === null || gap < best.gap) best = { method, gap, periods: usable.length };
  }
  return best;
}

/** One day as the engine wrote it, for learning. */
export interface WrittenDay {
  component: string;
  payout: 'daily' | 'monthly';
  on_date: string;
  paid_on: string | null;
  balance_minor: number;
  annual_rate_scaled: number;
  withholding_minor: number;
  net_minor: number;
  actual_net_minor: number | null;
  locked: 0 | 1;
  open_minor?: number | null;
  close_minor?: number | null;
}

/**
 * The whole months of one component the bank paid and the person corrected,
 * ready to learn from. Only a period that covers every day of its months, was
 * corrected whole (every day locked with the bank's figure), and had nothing
 * withheld - a withholding has rules of its own, and would teach the wrong
 * thing. `rows` are every day of the product, any component.
 *
 * A day worked out before migration 066 kept only the balance it earned on,
 * which was the open one: its close is the next day's open less what landed
 * at the start of that next day. A payday corrected to another day
 * (`handedOver`, `product|paid_on` there means product-less `paid_on`) lands
 * the day after it, so on its own day it is already in the close.
 */
export function paidPeriodsOf(
  rows: readonly WrittenDay[],
  component: string,
  handedOver: ReadonlySet<string>,
): PaidPeriod[] {
  const sorted = [...rows].sort((a, b) => a.on_date.localeCompare(b.on_date));
  const openOn = new Map<string, number>();
  for (const row of sorted) {
    if (!openOn.has(row.on_date) || row.component === component) {
      openOn.set(row.on_date, row.open_minor ?? row.balance_minor);
    }
  }
  // What landed at the start of a day: monthly payments made that day, unless
  // the payday was corrected (those land the day after, in the close before).
  const landing = new Map<string, number>();
  for (const row of sorted) {
    if (row.payout !== 'monthly' || row.paid_on === null || handedOver.has(row.paid_on)) continue;
    landing.set(row.paid_on, (landing.get(row.paid_on) ?? 0) + (row.actual_net_minor ?? row.net_minor));
  }

  const byPayday = new Map<string, WrittenDay[]>();
  for (const row of sorted) {
    if (row.component !== component || row.payout !== 'monthly' || row.paid_on === null) continue;
    const list = byPayday.get(row.paid_on) ?? [];
    list.push(row);
    byPayday.set(row.paid_on, list);
  }

  const out: PaidPeriod[] = [];
  for (const days of byPayday.values()) {
    if (!wholeMonths(days.map(day => day.on_date))) continue;
    if (days.some(day => day.locked !== 1 || day.actual_net_minor === null || day.withholding_minor > 0)) continue;
    const period: PeriodDay[] = [];
    let whole = true;
    for (const day of days) {
      let close = day.close_minor ?? null;
      if (close === null) {
        const next = nextIso(day.on_date);
        const open = openOn.get(next);
        if (open === undefined) { whole = false; break; }
        close = open - (landing.get(next) ?? 0);
      }
      period.push({ open: day.open_minor ?? day.balance_minor, close, annual_rate_scaled: day.annual_rate_scaled });
    }
    if (!whole) continue;
    out.push({ days: period, paid: days.reduce((sum, day) => sum + (day.actual_net_minor ?? 0), 0) });
  }
  return out;
}

/** Every day from the 1st of a month to the last of a month, none missing. */
function wholeMonths(days: readonly string[]): boolean {
  if (days.length === 0) return false;
  if (!days[0].endsWith('-01')) return false;
  for (let i = 1; i < days.length; i++) if (days[i] !== nextIso(days[i - 1])) return false;
  return nextIso(days.at(-1)!).endsWith('-01');
}

function nextIso(day: string): string {
  const at = new Date(day + 'T00:00:00Z');
  at.setUTCDate(at.getUTCDate() + 1);
  return at.toISOString().slice(0, 10);
}
