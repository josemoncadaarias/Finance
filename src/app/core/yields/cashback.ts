/**
 * Cashback, and the month it was earned in (migration 073).
 *
 * Jose, 2027-01-01: a cashback written down today is often for purchases of
 * an earlier month - a card's cashback that lands days after the month closes
 * - and the year's summary and the income-tax simulator must count it in the
 * month it was earned, not on the day it was typed. Interest already is: each
 * of its days counts on the day it earned, whatever day the bank pays it.
 *
 * Generic, for anybody. What is cashback is the person's own choice: an income
 * category marked "Es cashback" (`categories.counts_as_cashback`), plus the
 * entries of the old fixed kind `cashback`, which kept counting on their own
 * before categories could say so. The month it was earned is `earned_month`
 * on the row when the person chose one, or else the default for its date:
 * the first days of a month go to the month before (`defaultEarnedMonth`).
 *
 * No Angular, so the tests run it on a real SQLite engine.
 */

import type { SqlDriver } from '../database/sql-driver';
import { foldText } from '../text/fold-text';

/**
 * Whether a category's name says it is cashback (Jose, 2027-01-01: every
 * income category starts unmarked, and one whose name says cashback, or looks
 * like it, comes marked). Case, accents, spaces and hyphens do not matter:
 * "Cashback", "Cash back", "cash-back tarjeta". Only a suggestion: the switch
 * stays the person's.
 */
export function looksLikeCashback(name: string): boolean {
  return foldText(name).replace(/[\s\-_]+/g, '').includes('cashback');
}

/** `YYYY-MM` of a date, `YYYY-MM-DD`. */
export function monthOf(day: string): string {
  return day.slice(0, 7);
}

/** The month `count` months before `month` (`YYYY-MM`); a negative count goes forward. */
export function monthsBefore(month: string, count: number): string {
  const [year, number] = month.split('-').map(Number);
  const at = new Date(Date.UTC(year, number - 1 - count, 1));
  return at.toISOString().slice(0, 7);
}

/**
 * How many first days of a month default to the month before. Jose,
 * 2027-01-01: a cashback written down on the 1st is for purchases of the
 * month before ("en el 1 de enero no he hecho casi compras"), one on the 22nd
 * is for purchases of the same month. A bank pays a month's cashback or bonus
 * in its first days (the 1st, the 3rd, the 5th were seen), so those default to
 * the month before; any later day to its own month. Only a default: the person
 * can change it on the movement.
 */
export const EARLY_DAYS = 5;

/** The month a cashback dated `day` counts in when nobody said otherwise. */
export function defaultEarnedMonth(day: string): string {
  const own = monthOf(day);
  return Number(day.slice(8, 10)) <= EARLY_DAYS ? monthsBefore(own, 1) : own;
}

/**
 * The months a cashback dated `day` can belong to, the date's own first: the
 * date's month and the two before it. A cashback is never earned after the day
 * it arrives.
 */
export function earnedMonthChoices(day: string): string[] {
  const own = monthOf(day);
  return [own, monthsBefore(own, 1), monthsBefore(own, 2)];
}

/**
 * What to store for a chosen month: null when it is the default for the date
 * (`defaultEarnedMonth`, worked out again whenever the row is read), the month
 * otherwise. A month the date does not offer is stored as null too.
 */
export function earnedMonthToStore(day: string, chosen: string | null): string | null {
  if (chosen === null || !earnedMonthChoices(day).includes(chosen)) return null;
  return chosen === defaultEarnedMonth(day) ? null : chosen;
}

/** The SQL for the month a row counts in: its own choice, or the default for its date column. */
function earnedMonthSql(alias: string, dateColumn: string): string {
  const date = `${alias}.${dateColumn}`;
  return `COALESCE(${alias}.earned_month,
            CASE WHEN CAST(substr(${date}, 9, 2) AS INTEGER) <= ${EARLY_DAYS}
                 THEN strftime('%Y-%m', ${date}, 'start of month', '-1 month')
                 ELSE substr(${date}, 1, 7) END)`;
}

/** The ids of the categories marked as cashback. */
export async function cashbackCategoryIds(db: SqlDriver): Promise<Set<number>> {
  const rows = await db.query<{ id: number }>('SELECT id FROM categories WHERE counts_as_cashback = 1');
  return new Set(rows.map(row => row.id));
}

/** Whether a category is marked as cashback. */
export async function isCashbackCategory(db: SqlDriver, categoryId: number): Promise<boolean> {
  const row = await db.queryOne<{ flag: number }>(
    'SELECT counts_as_cashback AS flag FROM categories WHERE id = ?', [categoryId]);
  return row?.flag === 1;
}

export async function setCashbackCategory(db: SqlDriver, categoryId: number, on: boolean): Promise<void> {
  await db.run('UPDATE categories SET counts_as_cashback = ? WHERE id = ?', [on ? 1 : 0, categoryId]);
}

/** Writes the month a product's own entry was earned in (null: its date's). */
export async function setEntryEarnedMonth(db: SqlDriver, entryId: number, month: string | null): Promise<void> {
  await db.run('UPDATE product_entries SET earned_month = ? WHERE id = ?', [month, entryId]);
}

/** Writes the month a movement was earned in (null: its date's). */
export async function setMovementEarnedMonth(db: SqlDriver, transactionId: number, month: string | null): Promise<void> {
  await db.run('UPDATE transactions SET earned_month = ? WHERE id = ?', [month, transactionId]);
}

/**
 * The cashback earned in a calendar year, in pesos accounts of the person's
 * own (`is_mine`): a not-own account's cashback is the other person's income.
 * Counted by the month it was earned in, so a cashback typed in January for
 * December's purchases belongs to the year before: the month the person chose,
 * or the default for its date (the first days go to the month before).
 *
 * Two places hold cashback: a product's own entry (the money stays in the
 * product), and an ordinary movement filed under a cashback category. A
 * movement that is the other half of money a product already held (a cash-in,
 * `product_cashouts`), and a product's entry that is half of a movement or of
 * a transfer, are the same money moving, never cashback earned again.
 */
export async function cashbackEarnedInYear(db: SqlDriver, year: number): Promise<number> {
  const from = `${year}-01`;
  const to = `${year}-12`;
  const row = await db.queryOne<{ total: number | null }>(
    `SELECT SUM(amount) AS total FROM (
       SELECT e.amount_minor AS amount, ${earnedMonthSql('e', 'on_date')} AS month
       FROM product_entries e
       JOIN accounts a ON a.id = e.account_id
       LEFT JOIN categories c ON c.id = e.category_id
       WHERE (e.kind = 'cashback'
              OR (c.counts_as_cashback = 1 AND e.transaction_id IS NULL AND e.transfer_id IS NULL))
         AND a.is_mine = 1 AND a.currency_code = 'COP'
       UNION ALL
       SELECT t.amount_minor AS amount, ${earnedMonthSql('t', 'occurred_on')} AS month
       FROM transactions t
       JOIN accounts a ON a.id = t.account_id
       JOIN categories c ON c.id = t.category_id
       WHERE c.counts_as_cashback = 1 AND t.transfer_id IS NULL
         AND NOT EXISTS (SELECT 1 FROM product_cashouts o WHERE o.transaction_id = t.id)
         AND NOT EXISTS (SELECT 1 FROM product_entries p WHERE p.transaction_id = t.id)
         AND a.is_mine = 1 AND a.currency_code = 'COP'
     ) WHERE month BETWEEN ? AND ?`,
    [from, to]);
  return row?.total ?? 0;
}
