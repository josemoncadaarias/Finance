/**
 * The 4x1000 against the database (migration 067): what left an account this
 * month, the category it is written under, and the 4x1000 movement tied to
 * the movement it was charged for. No Angular, so tests run it on a real
 * SQLite engine.
 */

import type { SqlDriver } from '../database/sql-driver';
import type { GmfKind, IsoDate } from '../database/types';
import { CategoriesRepository } from '../database/repositories/categories.repository';
import { TAX_KEYS, TaxParametersRepository } from '../database/repositories/tax-parameters.repository';
import { TransactionsRepository } from '../database/repositories/transactions.repository';
import { GMF_PREFS_KEY, UVT_2026_MINOR, looksLikeGmf, readGmfPrefs, type GmfPrefs } from './gmf';

const marks = (ids: readonly number[]) => ids.map(() => '?').join(', ');

export { dropGmf } from './gmf-links';

/** The UVT in force on a day (the last one on record), in minor units. */
export async function uvtOn(db: SqlDriver, onDate: IsoDate): Promise<number> {
  const row = await new TaxParametersRepository(db).inForce(TAX_KEYS.uvtValue, onDate, { includeUnconfirmed: true });
  const value = row ? Number(row.value) : NaN;
  return Number.isFinite(value) && value > 0 ? value : UVT_2026_MINOR;
}

/**
 * What left an account in the calendar month of `onDate`: its spending and
 * the money it sent to another bank, never the 4x1000 itself nor a move
 * between its own products or to another currency of the same account (the
 * same bank). Once the account's bank no longer charges money sent to
 * another of the person's own accounts in pesos (a bank account or an
 * investment, not a loan), such a transfer does not count either
 * (`ownTransferFree`). `except` leaves out the movement being corrected.
 */
export async function usedInMonth(db: SqlDriver, accountId: number, onDate: IsoDate,
  except: readonly number[] = [], gmfCategoryId: number | null = null): Promise<number> {
  const month = onDate.slice(0, 7);
  const params: unknown[] = [accountId, `${month}-01`, `${month}-31`];
  const skip = except.length ? `AND t.id NOT IN (${marks(except)})` : '';
  params.push(...except);
  const category = gmfCategoryId !== null ? 'AND (t.category_id IS NULL OR t.category_id <> ?)' : '';
  if (gmfCategoryId !== null) params.push(gmfCategoryId);
  const row = await db.queryOne<{ total: number | null }>(
    `SELECT SUM(-t.amount_minor) AS total
     FROM transactions t
     JOIN accounts a ON a.id = t.account_id
     LEFT JOIN transactions other ON other.transfer_id = t.transfer_id AND other.id <> t.id
     LEFT JOIN accounts b ON b.id = other.account_id
     WHERE t.account_id = ? AND t.occurred_on BETWEEN ? AND ? AND t.amount_minor < 0
       AND t.gmf_for_transaction_id IS NULL
       AND NOT (other.id IS NOT NULL AND (b.id = a.id OR (a.group_id IS NOT NULL AND a.group_id = b.group_id)))
       AND NOT (other.id IS NOT NULL AND a.gmf_charges_own = 0 AND b.is_mine = 1 AND b.currency_code = 'COP'
         AND b.type IN ('debit', 'investment') AND b.id NOT IN (SELECT account_id FROM loans))
       ${skip} ${category}`, params);
  return row?.total ?? 0;
}

/** Whether money between two accounts stays in one bank: the same account, or two currencies of one (rule 9). */
export async function sameBank(db: SqlDriver, fromAccountId: number, toAccountId: number): Promise<boolean> {
  if (fromAccountId === toAccountId) return true;
  const row = await db.queryOne<{ same: number }>(
    `SELECT CASE WHEN a.group_id IS NOT NULL AND a.group_id = b.group_id THEN 1 ELSE 0 END AS same
     FROM accounts a, accounts b WHERE a.id = ? AND b.id = ?`, [fromAccountId, toAccountId]);
  return row?.same === 1;
}

export async function readPrefs(db: SqlDriver): Promise<GmfPrefs> {
  const row = await db.queryOne<{ value: string }>('SELECT value FROM settings WHERE key = ?', [GMF_PREFS_KEY]);
  return readGmfPrefs(row?.value);
}

export async function writePrefs(db: SqlDriver, prefs: GmfPrefs): Promise<void> {
  await db.run(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [GMF_PREFS_KEY, JSON.stringify(prefs), new Date().toISOString()]);
}

/** The category chosen, when it is still a spending category in use. */
export async function chosenCategory(db: SqlDriver, prefs: GmfPrefs): Promise<{ id: number; name: string } | null> {
  if (prefs.categoryId !== null) {
    const kept = await db.queryOne<{ id: number; name: string }>(
      "SELECT id, name FROM categories WHERE id = ? AND kind = 'expense' AND archived = 0", [prefs.categoryId]);
    if (kept) return kept;
  }
  const all = await db.query<{ id: number; name: string }>(
    "SELECT id, name FROM categories WHERE kind = 'expense' AND archived = 0 ORDER BY id");
  return all.find(row => looksLikeGmf(row.name)) ?? null;
}

/**
 * The category the 4x1000 goes under: the one chosen, else one of the
 * person's that already says 4x1000, else one the app makes ("4x1000"). The
 * app made it, so it never counts among the person's own (rule 21).
 */
export async function gmfCategory(db: SqlDriver, name = '4x1000'): Promise<number> {
  const prefs = await readPrefs(db);
  const found = await chosenCategory(db, prefs);
  const id = found?.id ?? await new CategoriesRepository(db).create({ name, kind: 'expense', builtin_icon: 'receipt', color: '#8c9bb5' });
  if (prefs.categoryId !== id) await writePrefs(db, { ...prefs, categoryId: id });
  return id;
}

export interface GmfRow { id: number; amountMinor: number }

/** The 4x1000 written beside a movement, if one was. */
export async function gmfOfMovement(db: SqlDriver, transactionIds: readonly number[]): Promise<GmfRow | null> {
  if (!transactionIds.length) return null;
  const row = await db.queryOne<{ id: number; amount_minor: number }>(
    `SELECT id, amount_minor FROM transactions WHERE gmf_for_transaction_id IN (${marks(transactionIds)}) ORDER BY id LIMIT 1`,
    [...transactionIds]);
  return row ? { id: row.id, amountMinor: -row.amount_minor } : null;
}

/** Writes the 4x1000 of a movement as a spending of its own, tied to it. */
export async function writeGmf(db: SqlDriver, input: {
  forId: number; accountId: number; productId: number | null; onDate: IsoDate;
  chargeMinor: number; categoryId: number; description: string;
}): Promise<number> {
  const id = await new TransactionsRepository(db).create({
    account_id: input.accountId,
    category_id: input.categoryId,
    product_id: input.productId,
    occurred_on: input.onDate,
    amount_minor: -input.chargeMinor,
    description: input.description,
    source: 'manual',
  });
  await db.run('UPDATE transactions SET gmf_for_transaction_id = ? WHERE id = ?', [input.forId, id]);
  return id;
}

/** Only one account can be marked exempt: marking this one unmarks the rest ("Cobra 4x1000"). */
export async function setGmfKind(db: SqlDriver, accountId: number, kind: GmfKind | null): Promise<void> {
  const now = new Date().toISOString();
  if (kind === 'exempt') {
    await db.run("UPDATE accounts SET gmf_kind = 'taxed', updated_at = ? WHERE gmf_kind = 'exempt' AND id <> ?", [now, accountId]);
  }
  await db.run('UPDATE accounts SET gmf_kind = ?, updated_at = ? WHERE id = ?', [kind, now, accountId]);
}

/** The account marked exempt, if any. */
export async function markedAccount(db: SqlDriver): Promise<{ id: number; name: string } | null> {
  return db.queryOne<{ id: number; name: string }>("SELECT id, name FROM accounts WHERE gmf_kind = 'exempt' ORDER BY id LIMIT 1");
}

/**
 * The 4x1000 paid in a year, for the income-tax form (Jose, 2026-12-30): every
 * movement the app wrote beside another one, and every one filed under the
 * 4x1000 category, of the person's own accounts in pesos. Accounts marked as
 * someone else's are left out: their 4x1000 is that person's to deduct.
 *
 * Money the bank gave back under the 4x1000 category is taken off: what was
 * paid is what was charged less what came back, the same figure the spending
 * report shows for the category on those accounts (Jose, 2026-12-31, when two
 * refunds of $76,82 made the year's summary say more than he paid).
 */
export async function gmfPaidInYear(db: SqlDriver, year: number): Promise<{ totalMinor: number; accounts: number }> {
  const category = await chosenCategory(db, await readPrefs(db));
  const row = await db.queryOne<{ total: number | null; accounts: number }>(
    `SELECT SUM(-t.amount_minor) AS total,
            COUNT(DISTINCT CASE WHEN t.amount_minor < 0 THEN t.account_id END) AS accounts
     FROM transactions t JOIN accounts a ON a.id = t.account_id
     WHERE t.occurred_on >= ? AND t.occurred_on < ?
       AND t.transfer_id IS NULL
       AND a.is_mine = 1 AND a.currency_code = 'COP'
       AND ((t.amount_minor < 0 AND (t.gmf_for_transaction_id IS NOT NULL OR t.category_id = ?))
            OR (t.amount_minor > 0 AND t.category_id = ?))`,
    [`${year}-01-01`, `${year + 1}-01-01`, category?.id ?? -1, category?.id ?? -1]);
  return { totalMinor: Math.max(row?.total ?? 0, 0), accounts: row?.accounts ?? 0 };
}
