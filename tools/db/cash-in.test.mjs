// "Pasar intereses a mi saldo": what is waiting, and never more than it.
//
//   node --import ./tools/db/register-ts.mjs --test tools/db/cash-in.test.mjs
//
// Jose, 2026-12-11: an account whose balance never counted the interest it
// earned ended below zero, and nothing said how much could be moved into it,
// nor stopped moving more. Invented figures.

import test from 'node:test';
import assert from 'node:assert/strict';

import { NodeSqlDriver } from './node-sql-driver.mjs';
import { migrate } from '../../src/app/core/database/migrations/migration-runner.ts';
import { MIGRATION_SOURCES } from '../../src/app/core/database/migrations/statements.generated.ts';
import { AccountsRepository } from '../../src/app/core/database/repositories/accounts.repository.ts';
import { CategoriesRepository } from '../../src/app/core/database/repositories/categories.repository.ts';
import { YieldsRepository } from '../../src/app/core/database/repositories/yields.repository.ts';
import { writeScoped } from '../../src/app/core/yields/entry-scope.ts';
import { cashInRoom, interestWaiting, whatItHolds } from '../../src/app/core/yields/holdings.ts';

const P = pesos => Math.round(pesos * 100);
const at = time => () => `2026-12-01T${time}Z`;
const ON = '2026-12-01';

async function setUp() {
  const db = new NodeSqlDriver();
  await migrate(db, MIGRATION_SOURCES);
  const early = at('10:00:00');
  const id = await new AccountsRepository(db, early).create({
    name: 'Ahorro Dos', type: 'debit', currency_code: 'COP', builtin_icon: 'wallet',
    opened_on: '2026-11-01', opening_balance_minor: P(1_000_000),
  });
  const category = await new CategoriesRepository(db, early).create({ name: 'Intereses', kind: 'income' });
  const yields = new YieldsRepository(db, at('11:00:00'));
  await yields.enrol({ account_id: id, opening_on: ON, withholding: false });
  const [only] = await yields.products(id);
  await db.run("UPDATE products SET source = 'manual' WHERE id = ?", [only.id]);
  // The bank shows 50,000 more than the account: interest earned before the app.
  await yields.setProductBalance({ product_id: only.id, valid_from: ON, amount_minor: P(1_050_000) });
  return { db, yields, id, category, product: only.id };
}

const cashIn = (s, amount) => writeScoped(s.db, s.yields, {
  scope: 'netWorth', kind: 'income', accountId: s.id, categoryId: s.category,
  productId: s.product, movementProductId: null, onDate: ON, amountMinor: amount, note: null,
});

test('what is waiting is what the products hold beyond the balance', async () => {
  const s = await setUp();
  assert.equal(await interestWaiting(s.db, s.id, ON), P(50_000));
});

test('moving a part leaves the rest waiting, and the product does not move', async () => {
  const s = await setUp();
  await cashIn(s, P(20_000));
  assert.equal(await interestWaiting(s.db, s.id, ON), P(30_000), 'what is left to move');
  assert.equal(await whatItHolds(s.db, s.id, s.product, ON), P(1_050_000), 'the product as the bank shows it');
  assert.equal((await new AccountsRepository(s.db).balance(s.id)).balance_minor, P(1_020_000));
  await cashIn(s, P(30_000));
  assert.equal(await interestWaiting(s.db, s.id, ON), 0, 'all of it moved: account and product agree');
});

test('the room never passes what is waiting, and a correction counts its own amount', () => {
  assert.equal(cashInRoom(P(30_000)), P(30_000));
  assert.equal(cashInRoom(P(30_000), P(20_000)), P(50_000), 'correcting the 20,000 already moved');
  assert.equal(cashInRoom(P(-5_000)), 0, 'more moved than there was: nothing more');
});
