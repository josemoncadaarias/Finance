/**
 * What the year's summary reads beyond the movements (`sections-year.ts`),
 * against the database. No Angular, so the tests run it on a real SQLite
 * engine. Generic for anyone: an account marked as not the person's own
 * (`is_mine` off) counts in what was spent and paid, like any account, and
 * stays out of yields, cashback and the 4x1000, which are the account
 * holder's (Jose, 2026-12-31).
 */

import type { SqlDriver } from '../database/sql-driver';
import { TaxSimulationsRepository } from '../database/repositories/tax-simulations.repository';
import { gmfPaidInYear } from '../gmf/gmf-data';
import { earnedParts } from './sections-yields';
import type { YieldsReportData } from './yields-data';

/**
 * Money moved into a credit card or a loan in the year - what went to paying
 * debts - in the main currency, each movement at its own day's rate. A move
 * from one debt to another (a card paid with another card) is not a payment.
 */
export async function debtPaidInYear(db: SqlDriver, year: number): Promise<number> {
  const row = await db.queryOne<{ total: number | null }>(
    `SELECT SUM(t.amount_base_minor) AS total
     FROM transactions t
     JOIN accounts a ON a.id = t.account_id
     JOIN transactions other ON other.transfer_id = t.transfer_id AND other.id <> t.id
     JOIN accounts b ON b.id = other.account_id
     WHERE t.occurred_on BETWEEN ? AND ? AND t.amount_minor > 0 AND t.transfer_id IS NOT NULL
       AND (a.type = 'credit' OR a.id IN (SELECT account_id FROM loans))
       AND NOT (b.type = 'credit' OR b.id IN (SELECT account_id FROM loans))`,
    [`${year}-01-01`, `${year}-12-31`]);
  return row?.total ?? 0;
}

/** Cashback written down in the year, in pesos accounts of the person's own. */
export async function cashbackInYear(db: SqlDriver, year: number): Promise<number> {
  const row = await db.queryOne<{ total: number | null }>(
    `SELECT SUM(e.amount_minor) AS total
     FROM product_entries e JOIN accounts a ON a.id = e.account_id
     WHERE e.kind = 'cashback' AND e.on_date BETWEEN ? AND ?
       AND a.is_mine = 1 AND a.currency_code = 'COP'`,
    [`${year}-01-01`, `${year}-12-31`]);
  return row?.total ?? 0;
}

/** The 4x1000 paid in the year: the tax simulator's own reading of it. */
export async function gmfInYear(db: SqlDriver, year: number): Promise<number> {
  return (await gmfPaidInYear(db, year)).totalMinor;
}

/**
 * What the person's own accounts earned in the year, in pesos, the yields
 * summary's own figures over the person's accounts only: the interest net of
 * withholding, and apart what investments (a fund, a voluntary pension) grew
 * by, taken out or not - Jose, 2026-12-31, could not tell where 26.8 million
 * came from when both were one figure. Null when none of them earns.
 */
export function ownYields(data: YieldsReportData): { interestMinor: number; investedMinor: number } | null {
  const mine = new Set(data.accounts.filter(account => account.is_mine !== 0).map(account => account.id));
  if (mine.size === 0) return null;
  const own: YieldsReportData = {
    ...data,
    days: data.days.filter(day => mine.has(day.account_id)),
    investments: data.investments.filter(investment => mine.has(investment.account_id)),
  };
  if (own.days.length === 0 && own.investments.length === 0) return null;
  const parts = earnedParts(own);
  return { interestMinor: Math.round(parts.interest), investedMinor: Math.round(parts.invested) };
}

/**
 * What the person typed into that year's income-tax simulation for what the
 * app has no record of (#416): cashback from a statement and 4x1000 it never
 * saw. The year's summary adds them, so it says the same as the simulator
 * (Jose, 2026-12-31, when the summary showed $10.635 of cashback against the
 * statement's $481.514). The typed yields are left out: a fund's realized
 * return is already inside what the investment grew by.
 */
export async function typedInSimulation(db: SqlDriver, year: number): Promise<{ cashbackMinor: number; gmfMinor: number }> {
  const inputs = await new TaxSimulationsRepository(db).get(year);
  return {
    cashbackMinor: Math.max(inputs?.typedCashbackMinor ?? 0, 0),
    gmfMinor: Math.max(inputs?.gmfTypedMinor ?? 0, 0),
  };
}
