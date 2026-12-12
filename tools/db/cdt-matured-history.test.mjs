// A CDT that matured and closed never hands its capital to its past.
//
//   node --import ./tools/db/register-ts.mjs --test tools/db/cdt-matured-history.test.mjs
//
// Closing a matured CDT merges its movements into the product it lands in.
// Before 2026-12-12 that made the destination look as if it had held the
// capital all along: working its past days out again (any movement typed in
// an earlier month does it) paid interest on money that was in the CDT, and
// the days between the maturity and the month it was closed in never counted
// the capital at all. Invented account and figures.

import test from 'node:test';
import assert from 'node:assert/strict';

import { NodeSqlDriver } from './node-sql-driver.mjs';
import { migrate } from '../../src/app/core/database/migrations/migration-runner.ts';
import { MIGRATION_SOURCES } from '../../src/app/core/database/migrations/statements.generated.ts';
import { AccountsRepository } from '../../src/app/core/database/repositories/accounts.repository.ts';
import { CategoriesRepository } from '../../src/app/core/database/repositories/categories.repository.ts';
import { TransfersRepository } from '../../src/app/core/database/repositories/transfers.repository.ts';
import { YieldsRepository } from '../../src/app/core/database/repositories/yields.repository.ts';
import { TaxParametersRepository } from '../../src/app/core/database/repositories/tax-parameters.repository.ts';
import { EA_SCALE } from '../../src/app/core/yields/yield-math.ts';
import { accrueAndSettle } from '../../src/app/core/yields/cdt.ts';

const NOW = () => '2026-12-12T12:00:00Z';
const pct = p => Math.round((p / 100) * EA_SCALE);
const pesos = p => Math.round(p * 100);

async function build() {
  const db = new NodeSqlDriver();
  await migrate(db, MIGRATION_SOURCES);
  const yields = new YieldsRepository(db, NOW);
  const tax = new TaxParametersRepository(db, NOW);
  const account = await new AccountsRepository(db, NOW).create({
    name: 'Banco Prueba', type: 'debit', currency_code: 'COP', builtin_icon: 'wallet',
    opened_on: '2026-01-01', opening_balance_minor: pesos(20_000_000),
  });
  const income = await new CategoriesRepository(db, NOW).create({ name: 'Intereses', kind: 'income', builtin_icon: 'trending-up' });
  await yields.enrol({ account_id: account, opening_on: '2026-05-31', withholding: false });
  const [savings] = await yields.products(account);
  await yields.setDefaultProduct(account, savings.id);
  await yields.setRate({ account_id: account, product_id: savings.id, valid_from: '2026-05-31', annual_rate_scaled: pct(9) });
  const cdt = await yields.addProduct({
    account_id: account, name: 'Plazo 3', kind: 'cdt', sort_order: 1,
    opened_on: '2026-06-01', term_months: 3, matures_into_product_id: savings.id, income_category_id: income,
  });
  await yields.setProductBalance({ product_id: cdt, valid_from: '2026-05-31', amount_minor: 0 });
  await new TransfersRepository(db, NOW).create({
    occurred_on: '2026-06-01', description: 'Abrir el CDT',
    from: { account_id: account, product_id: savings.id, amount_minor: pesos(5_000_000) },
    to: { account_id: account, product_id: cdt, amount_minor: pesos(5_000_000) },
  });
  await yields.setCdtCapital(cdt, { opened_on: '2026-06-01', matures_on: '2026-09-01', capital_minor: pesos(5_000_000) });
  await yields.setRate({ account_id: account, product_id: cdt, valid_from: '2026-06-01', annual_rate_scaled: pct(10) });
  return { db, yields, tax, account, savings: savings.id };
}

const days = async (db, account) => Object.fromEntries((await db.query(
  `SELECT product_id || '|' || component || '|' || on_date AS k, balance_minor, net_minor
   FROM yield_days WHERE account_id = ? ORDER BY on_date`, [account])).map(row => [row.k, [row.balance_minor, row.net_minor]]));

test('the days after a CDT closed count its capital, and working them all out again changes nothing', async () => {
  const { db, yields, tax, account, savings } = await build();
  // Opened weeks after it matured: one pass crosses the maturity.
  await accrueAndSettle(db, yields, tax, account, '2026-10-20');
  assert.equal((await yields.products(account)).length, 1, 'the CDT closed');

  const day = async on => (await db.queryOne(
    `SELECT balance_minor FROM yield_days WHERE product_id = ? AND component = 'base' AND on_date = ?`, [savings, on])).balance_minor;
  // During the term the savings hold 15 million and a little interest; after it, the capital is back.
  assert.ok(await day('2026-07-15') < pesos(15_200_000), 'the capital was in the CDT');
  assert.ok(await day('2026-09-15') > pesos(20_000_000), 'the capital came back the day it matured');

  const once = await days(db, account);
  await yields.clearDays(account, '2000-01-01');
  await accrueAndSettle(db, yields, tax, account, '2026-10-20');
  assert.deepEqual(await days(db, account), once);

  // And the account's own balance did not move with any of it.
  const balance = await new AccountsRepository(db, NOW).balance(account);
  assert.equal(balance.balance_minor - pesos(20_000_000) > 0, true, 'only the CDT\'s net yield came in');
});
