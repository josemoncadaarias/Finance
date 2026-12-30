/**
 * What the bank's statement says an account earned in a month (migration 071).
 *
 * Jose, 2026-12-30: the months before the app began working an account out
 * are only an estimate (`core/report/estimate.ts`), and against his 2026
 * statements it ran well above what some banks paid and carried no
 * withholding. So any account that earns can take, for a month already over,
 * the gross yield and the withholding its statement shows. Where one exists it
 * IS that account's month in the yields summary and in what the income-tax
 * form brings in: the days the app estimated or worked out for it are set
 * aside (never deleted) and the bank's figure is spread over the month's days
 * in their place, so every analysis that reads days - totals, charts, the
 * yearly rate, the spreadsheet - reads it without knowing it is special.
 *
 * Generic for any user (CLAUDE.md, "Jose's data is an example"): nothing here
 * names an account or a bank.
 */

import type { SqlDriver } from '../database/sql-driver';
import type { YieldDayRow } from '../report/yields-data';

/** One account's month as the bank's statement has it. */
export interface BankMonth {
  account_id: number;
  /** 'YYYY-MM': the calendar month the bank paid it in. */
  month: string;
  gross_minor: number;
  withholding_minor: number;
  note: string | null;
}

/**
 * The product id a day that comes from a bank's figure carries: the account's,
 * shifted out of the way of real products (positive), estimated days
 * (minus the account) and investments (from minus one thousand million).
 */
export const BANK_PRODUCT_OFFSET = 500_000_000;

export function bankProductId(accountId: number): number {
  return -(BANK_PRODUCT_OFFSET + accountId);
}

/** Whether a product id is one `bankProductId` gave. */
export function isBankProductId(id: number): boolean {
  return id <= -BANK_PRODUCT_OFFSET && id > -2 * BANK_PRODUCT_OFFSET;
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Whether a month is over by `today` ('YYYY-MM-DD'): only those take a figure. */
export function monthIsOver(month: string, today: string): boolean {
  return MONTH.test(month) && month < today.slice(0, 7);
}

/** Every day of a month, 'YYYY-MM-DD', first to last. */
export function daysOfMonth(month: string): string[] {
  const [year, number] = month.split('-').map(Number);
  const count = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return Array.from({ length: count }, (_, at) => `${month}-${String(at + 1).padStart(2, '0')}`);
}

/**
 * A whole amount split over `parts` days so the pieces add up to it exactly:
 * the remainder goes one unit at a time to the last days.
 */
function spread(total: number, parts: number): number[] {
  const each = Math.floor(total / parts);
  const left = total - each * parts;
  return Array.from({ length: parts }, (_, at) => each + (at >= parts - left ? 1 : 0));
}

/**
 * The days with every bank month in place of what the app had for it.
 *
 * For each figure, the account's days of that month are taken out and one day
 * per calendar day of the month put in, carrying the figure's gross and
 * withholding spread evenly and, as its balance, what was earning that day by
 * the days it replaces (the products' balances, or the estimate's base). A
 * day whose replaced balance was only an estimate says so (`estimatedBase`),
 * so the charts of what was on record keep ignoring it. Days after `end` are
 * not put in: a period that ends mid-month holds that much of the month.
 */
export function withBankMonths(days: readonly YieldDayRow[], months: readonly BankMonth[], end: string): YieldDayRow[] {
  if (months.length === 0) return [...days];
  const replaced = new Set(months.map(one => `${one.account_id}|${one.month}`));
  const kept: YieldDayRow[] = [];
  // What was earning on each replaced day, once per product, and whether any
  // of it was a balance on record.
  const bases = new Map<string, Map<number, number>>();
  const recorded = new Set<string>();
  for (const day of days) {
    const key = `${day.account_id}|${day.on_date.slice(0, 7)}`;
    if (!replaced.has(key)) {
      kept.push(day);
      continue;
    }
    const at = `${day.account_id}|${day.on_date}`;
    const products = bases.get(at) ?? new Map<number, number>();
    if (!products.has(day.product_id)) products.set(day.product_id, day.balance_minor);
    bases.set(at, products);
    if (!day.estimated) recorded.add(at);
  }

  const added: YieldDayRow[] = [];
  for (const figure of months) {
    const all = daysOfMonth(figure.month);
    const grosses = spread(figure.gross_minor, all.length);
    const withheld = spread(figure.withholding_minor, all.length);
    all.forEach((on, index) => {
      if (on > end) return;
      const at = `${figure.account_id}|${on}`;
      const base = [...(bases.get(at)?.values() ?? [])].reduce((total, one) => total + Math.max(one, 0), 0);
      const gross = grosses[index];
      const tax = withheld[index];
      added.push({
        account_id: figure.account_id,
        product_id: bankProductId(figure.account_id),
        component: 'bank',
        on_date: on,
        paid_on: on,
        balance_minor: base,
        annual_rate_scaled: 0,
        gross_minor: gross,
        withholding_minor: tax,
        net_minor: gross - tax,
        actual_net_minor: gross - tax,
        locked: 1,
        fromBank: true,
        ...(recorded.has(at) ? {} : { estimatedBase: true }),
      });
    });
  }
  return [...kept, ...added].sort((a, b) => a.on_date.localeCompare(b.on_date));
}

// --- Storage ----------------------------------------------------------------

/** Every month typed for the accounts given (all of them with none). */
export async function bankMonths(db: SqlDriver, accountIds?: readonly number[]): Promise<BankMonth[]> {
  if (accountIds && accountIds.length === 0) return [];
  const filter = accountIds ? `WHERE account_id IN (${accountIds.map(() => '?').join(', ')})` : '';
  return db.query<BankMonth>(
    `SELECT account_id, month, gross_minor, withholding_minor, note FROM bank_yield_months ${filter}
     ORDER BY month, account_id`, accountIds ? [...accountIds] : []);
}

/**
 * Keeps what the statement says an account earned in a month, replacing an
 * earlier figure for the same month. Refuses a month not yet over, and a
 * withholding larger than the yield.
 */
export async function setBankMonth(
  db: SqlDriver, figure: Omit<BankMonth, 'note'> & { note?: string | null },
  today: string, now = new Date().toISOString(),
): Promise<void> {
  if (!monthIsOver(figure.month, today)) throw new Error(`bank month ${figure.month} is not over on ${today}`);
  if (!Number.isInteger(figure.gross_minor) || figure.gross_minor < 0) throw new Error('gross must be a whole amount, zero or more');
  if (!Number.isInteger(figure.withholding_minor) || figure.withholding_minor < 0 || figure.withholding_minor > figure.gross_minor) {
    throw new Error('withholding must be a whole amount between zero and the gross');
  }
  const note = figure.note?.trim() ? figure.note.trim() : null;
  await db.run(
    `INSERT INTO bank_yield_months (account_id, month, gross_minor, withholding_minor, note, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(account_id, month) DO UPDATE SET
       gross_minor = excluded.gross_minor, withholding_minor = excluded.withholding_minor,
       note = excluded.note, updated_at = excluded.updated_at`,
    [figure.account_id, figure.month, figure.gross_minor, figure.withholding_minor, note, now, now]);
}

/** Back to what the app works out or estimates for that month. */
export async function clearBankMonth(db: SqlDriver, accountId: number, month: string): Promise<void> {
  await db.run('DELETE FROM bank_yield_months WHERE account_id = ? AND month = ?', [accountId, month]);
}
