// The review of the whole app, 2026-12-31 (Jose: "Sí, todo"). Data invented:
// generic rules for anyone, never one person's accounts.
//
//   node --import ./tools/db/register-ts.mjs --test tools/db/app-review.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';

import { transferInPesos } from '../../src/app/core/transfers/transfer-pesos.ts';
import { interestThisMonth } from '../../src/app/core/assistant/debts-advice.ts';
import { shareLabel } from '../../src/app/features/movements/share-label.ts';

const P = pesos => Math.round(pesos * 100);
const EA = percent => Math.round(percent * 10_000);

test('a transfer out of pesos: both legs are worth the pesos that left', () => {
  const value = transferInPesos('COP', 'USD', P(400_000), 10_000);
  assert.equal(value.from.amount_base_minor, undefined);
  assert.equal(value.to.amount_base_minor, P(400_000));
  assert.equal(value.to.rate_source, 'derived');
  assert.equal(value.to.rate_scaled, 40_000_000); // 4.000 pesos a dollar
});

test('a transfer into pesos: both legs are worth the pesos that arrived', () => {
  // 69,45 dollars that arrived as 217.864,65 pesos.
  const value = transferInPesos('USD', 'COP', 6945, 21_786_465);
  assert.equal(value.to.amount_base_minor, undefined, 'the peso leg is its own amount');
  assert.equal(value.to.rate_scaled, null);
  assert.equal(value.from.amount_base_minor, 21_786_465);
  assert.equal(value.from.rate_source, 'derived');
});

test('between two foreign currencies: each leg waits for its day\'s official rate', () => {
  const value = transferInPesos('USD', 'EUR', 20_407, 17_839);
  for (const leg of [value.from, value.to]) {
    assert.equal(leg.amount_base_minor, undefined);
    assert.equal(leg.rate_scaled, null);
  }
});

test('one currency: nothing to value', () => {
  const value = transferInPesos('COP', 'COP', 1000, 1000);
  assert.equal(value.from.rate_scaled, null);
  assert.equal(value.to.amount_base_minor, undefined);
});

const card = {
  kind: 'card', id: 1, name: 'Tarjeta', balanceMinor: P(5_000_000), rateScaled: EA(29), rateFrom: 'typed',
  installmentMinor: 0, installmentsLeft: 0, interestLeftMinor: 0, payoffInterestMinor: 0,
  statementLeftMinor: P(4_000_000), dueOn: '2027-01-10',
};

test('a card with its statement up to date charges no interest this month', () => {
  assert.equal(interestThisMonth({ ...card, carriedMinor: 0 }), 0);
});

test('a card charges interest only on what it carries past its payment day', () => {
  const carried = interestThisMonth({ ...card, carriedMinor: P(1_000_000) });
  const whole = interestThisMonth({ ...card, carriedMinor: undefined });
  assert.ok(carried > 0);
  assert.equal(Math.round(whole / carried), 5, 'the whole balance is five times what is carried');
});

test('a loan charges on what is owed, whatever it carries', () => {
  const loan = { ...card, kind: 'loan', carriedMinor: 0 };
  assert.ok(interestThisMonth(loan) > 0);
});

test('a share too small to round says "<1", never "0"', () => {
  assert.equal(shareLabel(3, 1000), '<1');
  assert.equal(shareLabel(0, 1000), '0');
  assert.equal(shareLabel(5, 1000), '1');
  assert.equal(shareLabel(250, 1000), '25');
  assert.equal(shareLabel(10, 0), '0');
});

// --- In the database ---------------------------------------------------------

import { NodeSqlDriver } from './node-sql-driver.mjs';
import { migrate } from '../../src/app/core/database/migrations/migration-runner.ts';
import { MIGRATION_SOURCES } from '../../src/app/core/database/migrations/statements.generated.ts';
import { AccountsRepository } from '../../src/app/core/database/repositories/accounts.repository.ts';
import { TransactionsRepository } from '../../src/app/core/database/repositories/transactions.repository.ts';

const NOW = () => '2026-12-31T12:00:00Z';

async function world(sources = MIGRATION_SOURCES) {
  const db = new NodeSqlDriver();
  await migrate(db, sources);
  const accounts = new AccountsRepository(db, NOW);
  const open = (name, currency_code) => accounts.create({
    name, type: 'debit', currency_code, builtin_icon: 'card', opening_balance_minor: 0, opened_on: '2026-01-01',
  });
  let category = (await db.queryOne("SELECT id FROM categories WHERE kind = 'expense' LIMIT 1"))?.id;
  if (!category) {
    await db.run("INSERT INTO categories (name, kind, builtin_icon, created_at, updated_at) VALUES ('Comida', 'expense', 'restaurant', ?, ?)", [NOW(), NOW()]);
    category = (await db.queryOne("SELECT id FROM categories WHERE kind = 'expense' LIMIT 1")).id;
  }
  return { db, category, pesos: await open('Banco Azul', 'COP'), dollars: await open('Billetera Verde', 'USD'), transactions: new TransactionsRepository(db, NOW) };
}

test('a corrected amount in pesos takes its peso figure with it', async () => {
  const { pesos, category, transactions } = await world();
  const id = await transactions.create({ account_id: pesos, category_id: category, occurred_on: '2026-12-01', amount_minor: -P(23_216) });
  await transactions.update(id, { amount_minor: -P(2_316) });
  const row = await transactions.findById(id);
  assert.equal(row.amount_base_minor, -P(2_316));
});

test('a corrected amount in dollars is valued at the rate it already carries', async () => {
  const { dollars, category, transactions } = await world();
  const id = await transactions.create({ account_id: dollars, category_id: category, occurred_on: '2026-12-01', amount_minor: -1000, rate_scaled: 40_000_000 });
  assert.equal((await transactions.findById(id)).amount_base_minor, -P(40_000));
  await transactions.update(id, { amount_minor: -2000 });
  assert.equal((await transactions.findById(id)).amount_base_minor, -P(80_000));
});

test('migration 072 puts back the peso figures that had drifted', async () => {
  const upTo71 = MIGRATION_SOURCES.filter(m => m.version <= 71);
  const { db, pesos, dollars, category } = await world(upTo71);
  const euros = await new AccountsRepository(db, NOW).create({
    name: 'Billetera Azul', type: 'debit', currency_code: 'EUR', builtin_icon: 'card', opening_balance_minor: 0, opened_on: '2026-01-01',
  });
  const insert = (sql, values) => db.run(sql, values);
  const cols = 'category_id, account_id, occurred_on, amount_minor, amount_base_minor, rate_scaled, rate_source, transfer_id, transfer_leg, source, confidence, locked, created_at, updated_at';
  // A peso movement corrected by hand that kept its old peso figure.
  await insert(`INSERT INTO transactions (${cols}) VALUES (?, ?, '2026-12-01', -231600, -2321600, NULL, NULL, NULL, NULL, 'manual', 'high', 1, ?, ?)`, [category, pesos, NOW(), NOW()]);
  // Dollars into pesos: the peso leg stored the dollar amount as its pesos.
  await insert(`INSERT INTO transfers (occurred_on, from_scope, to_scope, created_at, updated_at) VALUES ('2026-10-29', 'both', 'both', ?, ?)`, [NOW(), NOW()]);
  await insert(`INSERT INTO transactions (${cols}) VALUES (NULL, ?, '2026-10-29', -6945, -21962521, 31623500, 'trm', 1, 'from', 'manual', 'high', 0, ?, ?)`, [dollars, NOW(), NOW()]);
  await insert(`INSERT INTO transactions (${cols}) VALUES (NULL, ?, '2026-10-29', 21786465, 6945, 3, 'derived', 1, 'to', 'manual', 'high', 0, ?, ?)`, [pesos, NOW(), NOW()]);
  // Dollars into euros: the euro leg stored the dollar amount as its pesos.
  await insert(`INSERT INTO transfers (occurred_on, from_scope, to_scope, created_at, updated_at) VALUES ('2026-07-04', 'both', 'both', ?, ?)`, [NOW(), NOW()]);
  await insert(`INSERT INTO transactions (${cols}) VALUES (NULL, ?, '2026-07-04', -20407, -68055917, 33349300, 'trm', 2, 'from', 'manual', 'high', 0, ?, ?)`, [dollars, NOW(), NOW()]);
  await insert(`INSERT INTO transactions (${cols}) VALUES (NULL, ?, '2026-07-04', 17839, 20407, 11440, 'derived', 2, 'to', 'manual', 'high', 0, ?, ?)`, [euros, NOW(), NOW()]);
  // Pesos into dollars: already right, and it must stay as it is.
  await insert(`INSERT INTO transfers (occurred_on, from_scope, to_scope, created_at, updated_at) VALUES ('2026-06-01', 'both', 'both', ?, ?)`, [NOW(), NOW()]);
  await insert(`INSERT INTO transactions (${cols}) VALUES (NULL, ?, '2026-06-01', -40000000, -40000000, NULL, NULL, 3, 'from', 'manual', 'high', 0, ?, ?)`, [pesos, NOW(), NOW()]);
  await insert(`INSERT INTO transactions (${cols}) VALUES (NULL, ?, '2026-06-01', 10000, 40000000, 40000000, 'derived', 3, 'to', 'manual', 'high', 0, ?, ?)`, [dollars, NOW(), NOW()]);

  await migrate(db, MIGRATION_SOURCES);
  const rows = await db.query('SELECT account_id, transfer_id, amount_minor, amount_base_minor, rate_scaled, rate_source FROM transactions ORDER BY id');
  assert.deepEqual(rows.map(r => r.amount_base_minor), [-231600, -21962521, 21786465, -68055917, 17839, -40000000, 40000000]);
  assert.equal(rows[2].rate_scaled, null, 'the peso leg lost the other currency\'s rate');
  assert.equal(rows[4].rate_source, null, 'the euro leg waits for its day\'s official rate');
  assert.equal(rows[6].rate_source, 'derived', 'pesos into dollars kept the provider\'s rate');
});
