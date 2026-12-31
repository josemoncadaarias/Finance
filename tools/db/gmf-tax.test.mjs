// The 4x1000 in the income-tax simulator (Jose, 2026-12-30).
//
//   node --import ./tools/db/register-ts.mjs --test tools/db/gmf-tax.test.mjs
//
// Half of the 4x1000 paid in the year is a deduction inside the 40% cap
// (art. 115 E.T.), and "Traer el 4x1000" sums it from the person's own
// accounts. Invented accounts and amounts only.

import test from 'node:test';
import assert from 'node:assert/strict';

import { NodeSqlDriver } from './node-sql-driver.mjs';
import { migrate } from '../../src/app/core/database/migrations/migration-runner.ts';
import { MIGRATION_SOURCES } from '../../src/app/core/database/migrations/statements.generated.ts';
import { AccountsRepository } from '../../src/app/core/database/repositories/accounts.repository.ts';
import { CategoriesRepository } from '../../src/app/core/database/repositories/categories.repository.ts';
import { TransactionsRepository } from '../../src/app/core/database/repositories/transactions.repository.ts';
import { gmfCategory, gmfPaidInYear } from '../../src/app/core/gmf/gmf-data.ts';
import { simulate } from '../../src/app/core/tax/cedula-general.ts';
import { defaultInputs } from '../../src/app/core/tax/defaults.ts';

const pesos = value => Math.round(value * 100);

test('half of the 4x1000 paid is deducted inside the cap', () => {
  const base = { ...defaultInputs(2026), monthlySalaryMinor: pesos(9_000_000) };
  const without = simulate(base);
  const withGmf = simulate({ ...base, gmfPaidMinor: pesos(200_000.01) });
  assert.equal(withGmf.gmfDeductionMinor, pesos(100_000.01), 'half, to the centavo');
  assert.equal(withGmf.beforeCapMinor - without.beforeCapMinor <= pesos(100_000.01), true);
  assert.ok(withGmf.taxableMinor < without.taxableMinor, 'it lowers what is taxed');
  assert.equal(simulate({ ...base, gmfPaidMinor: undefined }).gmfDeductionMinor, 0, 'a simulation saved before it existed');
});

test('the deduction never passes the 40% cap with everything else', () => {
  const base = { ...defaultInputs(2026), monthlySalaryMinor: pesos(4_000_000), otherDeductionsMinor: pesos(80_000_000) };
  const out = simulate({ ...base, gmfPaidMinor: pesos(10_000_000) });
  assert.equal(out.cappedMinor, out.capMinor);
});

test('the year\'s 4x1000 comes from the person\'s own accounts in pesos', async () => {
  const db = new NodeSqlDriver();
  await migrate(db, MIGRATION_SOURCES);
  const now = () => '2026-12-30T12:00:00Z';
  const accounts = new AccountsRepository(db, now);
  const make = (name, extra = {}) => accounts.create({ name, type: 'debit', currency_code: 'COP', builtin_icon: 'wallet', opened_on: '2025-01-01', ...extra });
  const mine = await make('Ahorro Verde');
  const theirs = await make('Cuenta de mi pareja', { is_mine: false });
  const dollars = await make('Dólares', { currency_code: 'USD' });
  const gmf = await gmfCategory(db);
  const moves = new TransactionsRepository(db, now);
  const add = (account_id, occurred_on, pesosOut, category_id = gmf) => moves.create({
    account_id, category_id, occurred_on, amount_minor: -pesos(pesosOut), description: 'x',
  });
  await add(mine, '2026-03-10', 4_000);
  await add(mine, '2026-11-30', 123.45);
  await add(mine, '2025-12-31', 999);          // the year before
  await add(mine, '2027-01-01', 999);          // the year after
  await add(theirs, '2026-05-01', 5_000);      // someone else's
  await add(dollars, '2026-05-01', 7);         // not pesos
  const food = await new CategoriesRepository(db).create({ name: 'Mercado', kind: 'expense', builtin_icon: 'cart', color: '#ff8a4c' });
  await add(mine, '2026-06-01', 50_000, food); // another spending
  const got = await gmfPaidInYear(db, 2026);
  assert.equal(got.totalMinor, pesos(4_123.45));
  assert.equal(got.accounts, 1);

  // What the bank gave back under the 4x1000 category comes off, to the centavo.
  const back = (account_id, occurred_on, pesosIn, category_id = gmf) => moves.create({
    account_id, category_id, occurred_on, amount_minor: pesos(pesosIn), description: 'x',
  });
  await back(mine, '2026-06-16', 47.63);
  await back(mine, '2026-06-16', 29.19);
  await back(theirs, '2026-11-25', 55.84);    // someone else's refund
  await back(mine, '2026-07-01', 1_000, food); // a refund of another spending
  const net = await gmfPaidInYear(db, 2026);
  assert.equal(net.totalMinor, pesos(4_123.45) - pesos(47.63) - pesos(29.19));
  assert.equal(net.accounts, 1, 'a refund alone does not count an account as paying');
});

test('what the app has no record of adds up on its own: casilla 58, the financial yields, withholding and 4x1000', () => {
  const base = {
    ...defaultInputs(2026), monthlySalaryMinor: pesos(9_000_000),
    capitalIncomeMinor: pesos(1_000_000), financialYieldMinor: pesos(900_000), gmfPaidMinor: pesos(100_000),
  };
  const without = simulate(base);
  const out = simulate({
    ...base, typedYieldMinor: pesos(2_000_000), typedYieldWithheldMinor: pesos(140_000),
    typedCashbackMinor: pesos(470_000), gmfTypedMinor: pesos(26_000),
  });
  assert.equal(out.capitalTotalMinor, pesos(3_470_000));
  assert.equal(without.capitalTotalMinor, pesos(1_000_000), 'nothing typed: casilla 58 is the box itself');
  // The typed yields are financial yields, so they carry the inflationary component; cashback does not.
  assert.equal(out.capitalNonTaxableMinor,
    Math.round(pesos(2_900_000) * base.inflationaryScaled / 1_000_000));
  assert.equal(out.extraWithheldMinor - without.extraWithheldMinor, pesos(140_000));
  assert.equal(out.gmfTotalMinor, pesos(126_000));
  assert.equal(out.gmfDeductionMinor, pesos(63_000));
});
