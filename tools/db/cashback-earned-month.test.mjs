// Cashback counted in the month it was earned (migration 073; Jose,
// 2027-01-01: a cashback written down today is often for purchases of an
// earlier month, and belongs to that month and that year).
//
//   node --import ./tools/db/register-ts.mjs --test tools/db/cashback-earned-month.test.mjs
//
// Invented accounts, categories and amounts only.

import test from 'node:test';
import assert from 'node:assert/strict';

import { NodeSqlDriver } from './node-sql-driver.mjs';
import { migrate } from '../../src/app/core/database/migrations/migration-runner.ts';
import { MIGRATION_SOURCES } from '../../src/app/core/database/migrations/statements.generated.ts';
import { AccountsRepository } from '../../src/app/core/database/repositories/accounts.repository.ts';
import { CategoriesRepository } from '../../src/app/core/database/repositories/categories.repository.ts';
import { TransactionsRepository } from '../../src/app/core/database/repositories/transactions.repository.ts';
import { YieldsRepository } from '../../src/app/core/database/repositories/yields.repository.ts';
import {
  cashbackEarnedInYear, defaultEarnedMonth, earnedMonthChoices, earnedMonthToStore, looksLikeCashback, setCashbackCategory, setEntryEarnedMonth,
} from '../../src/app/core/yields/cashback.ts';
import { writeScoped } from '../../src/app/core/yields/entry-scope.ts';
import { cashbackInYear } from '../../src/app/core/report/year-extras.ts';

const pesos = value => Math.round(value * 100);
const now = () => '2027-01-01T12:00:00Z';

async function setUp() {
  const db = new NodeSqlDriver();
  await migrate(db, MIGRATION_SOURCES);
  const accounts = new AccountsRepository(db, now);
  const make = (name, extra = {}) => accounts.create({ name, type: 'debit', currency_code: 'COP', builtin_icon: 'wallet', opened_on: '2025-01-01', ...extra });
  const categories = new CategoriesRepository(db, now);
  const reward = await categories.create({ name: 'Recompensas', kind: 'income', builtin_icon: 'gift', color: '#34c98b' });
  const salary = await categories.create({ name: 'Sueldo', kind: 'income', builtin_icon: 'cash', color: '#34c98b' });
  return {
    db, reward, salary,
    mine: await make('Cuenta Verde'),
    theirs: await make('Cuenta de mi pareja', { is_mine: false }),
    dollars: await make('Dólares', { currency_code: 'USD' }),
    yields: new YieldsRepository(db, now),
    moves: new TransactionsRepository(db, now),
  };
}

test('the months offered, and the default: the first five days go to the month before', () => {
  assert.deepEqual(earnedMonthChoices('2027-01-03'), ['2027-01', '2026-12', '2026-11']);
  assert.equal(defaultEarnedMonth('2027-01-01'), '2026-12');
  assert.equal(defaultEarnedMonth('2026-11-05'), '2026-10');
  assert.equal(defaultEarnedMonth('2026-11-06'), '2026-11');
  assert.equal(defaultEarnedMonth('2026-09-22'), '2026-09');
  assert.equal(earnedMonthToStore('2027-01-03', '2026-12'), null, 'the default is stored as nothing');
  assert.equal(earnedMonthToStore('2027-01-03', '2027-01'), '2027-01', 'its own month, chosen over the default');
  assert.equal(earnedMonthToStore('2026-09-22', '2026-08'), '2026-08');
  assert.equal(earnedMonthToStore('2027-01-03', '2027-02'), null, 'never after the date');
  assert.equal(earnedMonthToStore('2027-05-03', '2026-12'), null, 'a month the date does not offer');
  assert.equal(earnedMonthToStore('2027-01-03', null), null);
});

test('a name that says cashback, however it is written, suggests the switch', () => {
  for (const name of ['Cashback', 'cash back', 'Cash-Back tarjeta', 'CASHBACK compras', 'Cashbáck']) assert.ok(looksLikeCashback(name), name);
  for (const name of ['Sueldo', 'Reembolso', 'Cash', 'Back']) assert.equal(looksLikeCashback(name), false, name);
});

test('nothing moves until a category is marked as cashback', async () => {
  const { db, yields, mine, reward } = await setUp();
  await yields.adjust({ account_id: mine, on_date: '2026-06-10', amount_minor: pesos(1_234.56), kind: 'other', category_id: reward });
  await yields.adjust({ account_id: mine, on_date: '2026-07-10', amount_minor: pesos(100), kind: 'cashback' });
  assert.equal(await cashbackEarnedInYear(db, 2026), pesos(100), 'only the old fixed kind, as before');
  await setCashbackCategory(db, reward, true);
  assert.equal(await cashbackEarnedInYear(db, 2026), pesos(1_334.56), 'to the centavo');
  assert.equal(await cashbackInYear(db, 2026), pesos(1_334.56), 'the year\'s summary reads the same');
  assert.equal((await yields.yearTotals(2026)).cashbackMinor, pesos(1_334.56), 'and so does the simulator');
});

test('a cashback typed in the first days of January counts in December, the year before', async () => {
  const { db, yields, mine, reward } = await setUp();
  await setCashbackCategory(db, reward, true);
  await yields.adjust({ account_id: mine, on_date: '2027-01-02', amount_minor: pesos(9_012.77), kind: 'other', category_id: reward });
  assert.equal(await cashbackEarnedInYear(db, 2026), pesos(9_012.77), 'by the default, with nothing chosen');
  assert.equal(await cashbackEarnedInYear(db, 2027), 0);
  // Chosen as January's after all.
  const id = await yields.adjust({ account_id: mine, on_date: '2027-01-03', amount_minor: pesos(100), kind: 'other', category_id: reward });
  await setEntryEarnedMonth(db, id, '2027-01');
  assert.equal(await cashbackEarnedInYear(db, 2027), pesos(100));
  // A later day stays in its own month.
  await yields.adjust({ account_id: mine, on_date: '2027-01-22', amount_minor: pesos(1), kind: 'other', category_id: reward });
  assert.equal(await cashbackEarnedInYear(db, 2027), pesos(101));
});

test('the migration marks the categories whose name says cashback, and only those', async () => {
  const { db, reward } = await setUp();
  const rows = await db.query("SELECT name FROM categories WHERE counts_as_cashback = 1 ORDER BY name");
  assert.ok(rows.every(row => /cash ?back/i.test(row.name)), JSON.stringify(rows));
  const flag = await db.queryOne('SELECT counts_as_cashback AS f FROM categories WHERE id = ?', [reward]);
  assert.equal(flag.f, 0, 'made after the migration, the repository leaves it as it was');
});

test('a cashback written from the form carries its month, as an entry and as a movement', async () => {
  const { db, yields, mine, reward, moves } = await setUp();
  await setCashbackCategory(db, reward, true);
  const base = { kind: 'income', accountId: mine, categoryId: reward, productId: null, movementProductId: null, onDate: '2027-01-01', note: null };
  await writeScoped(db, yields, { ...base, scope: 'product', amountMinor: pesos(500), earnedMonth: '2026-12' });
  const movement = await writeScoped(db, yields, { ...base, scope: 'both', amountMinor: pesos(700.5), earnedMonth: '2026-12' });
  assert.equal((await db.queryOne('SELECT earned_month AS m FROM transactions WHERE id = ?', [movement])).m, '2026-12');
  assert.equal(await cashbackEarnedInYear(db, 2026), pesos(1_200.5));
  assert.equal(await cashbackEarnedInYear(db, 2027), 0);
  // No month given: the default for its date, the 1st going to December.
  await writeScoped(db, yields, { ...base, scope: 'both', amountMinor: pesos(1) });
  assert.equal(await cashbackEarnedInYear(db, 2026), pesos(1_201.5));
  // Chosen as its own month, over the default.
  await writeScoped(db, yields, { ...base, scope: 'product', amountMinor: pesos(2), earnedMonth: '2027-01' });
  assert.equal(await cashbackEarnedInYear(db, 2027), pesos(2));
  assert.ok(moves, 'movements repository in use');
});

test('someone else\'s account, another currency and money only moving are never cashback earned', async () => {
  const { db, yields, moves, mine, theirs, dollars, reward, salary } = await setUp();
  await setCashbackCategory(db, reward, true);
  await yields.adjust({ account_id: theirs, on_date: '2026-05-01', amount_minor: pesos(50), kind: 'other', category_id: reward });
  await yields.adjust({ account_id: dollars, on_date: '2026-05-01', amount_minor: pesos(7), kind: 'other', category_id: reward });
  await moves.create({ account_id: mine, category_id: salary, occurred_on: '2026-05-01', amount_minor: pesos(1_000_000), description: 'x' });
  // A cash-in of money the product already held: a movement plus its other half.
  const cashIn = await moves.create({ account_id: mine, category_id: reward, occurred_on: '2026-05-02', amount_minor: pesos(30), description: 'x' });
  await yields.withdraw({ account_id: mine, on_date: '2026-05-02', amount_minor: pesos(30), transaction_id: cashIn });
  assert.equal(await cashbackEarnedInYear(db, 2026), 0);
});
