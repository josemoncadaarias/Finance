/**
 * What money leaving from here could take at most: what it holds today.
 *
 * For "move it all" (Jose, 2026-09-25): a move between products, or a
 * transfer to another account, that empties where it leaves from - withdraw
 * a whole bolsillo, top one up completely. Having to close the form, read the
 * figure off another screen and remember it was the whole problem.
 *
 * A product's figure is the one the products screen shows for it: what it
 * holds plus the yields paid into it (`balanceIn` there). With no product, the
 * account's own balance.
 */

import type { SqlDriver } from '../database/sql-driver';
import type { IsoDate } from '../database/types';
import { AccountsRepository } from '../database/repositories/accounts.repository';
import { YieldsRepository } from '../database/repositories/yields.repository';
import { TaxParametersRepository } from '../database/repositories/tax-parameters.repository';
import { AccrualEngine } from './accrual';

export async function whatItHolds(
  db: SqlDriver, accountId: number, productId: number | null, on: IsoDate,
): Promise<number> {
  if (productId === null) {
    return (await new AccountsRepository(db).balance(accountId))?.balance_minor ?? 0;
  }
  const yields = new YieldsRepository(db);
  const held = await new AccrualEngine(db, yields, new TaxParametersRepository(db)).heldByProduct(accountId, on);
  const landed = await yields.landedByProduct(accountId, on);
  return (held.get(productId) ?? 0) + (landed.total.get(productId) ?? 0);
}

/** What each product of an account holds today, in one read (`whatItHolds` for all). */
export async function holdingsOf(db: SqlDriver, accountId: number, on: IsoDate): Promise<Map<number, number>> {
  const yields = new YieldsRepository(db);
  const held = await new AccrualEngine(db, yields, new TaxParametersRepository(db)).heldByProduct(accountId, on);
  const landed = await yields.landedByProduct(accountId, on);
  const all = new Map<number, number>();
  for (const id of new Set([...held.keys(), ...landed.total.keys()])) {
    all.set(id, (held.get(id) ?? 0) + (landed.total.get(id) ?? 0));
  }
  return all;
}

/**
 * The interest an account's products hold that is not in its balance yet
 * (rule 15): what its products hold today less the account's balance - the
 * figure "Intereses que aún no pasan a tu saldo" shows on the products
 * screen. Money moved into the balance ("Pasar al saldo") is already out of
 * it: the movement raised the balance and the product stayed where it was.
 */
export async function interestWaiting(db: SqlDriver, accountId: number, on: IsoDate): Promise<number> {
  const held = await holdingsOf(db, accountId, on);
  let products = 0;
  for (const minor of held.values()) products += minor;
  const balance = (await new AccountsRepository(db).balance(accountId))?.balance_minor ?? 0;
  return products - balance;
}

/**
 * How much one "Pasar al saldo" may move (Jose, 2026-12-11: the numbers must
 * add up exactly, and nothing stopped moving more than was waiting). What is
 * waiting, plus - when a cash-in of this same account is being corrected -
 * its own amount, which is already out of what is waiting. Never below 0.
 */
export function cashInRoom(waitingMinor: number, ownMinor = 0): number {
  return Math.max(0, waitingMinor + Math.max(0, ownMinor));
}
