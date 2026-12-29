// The 4x1000 (core/gmf, migration 067, mockups 61a-61k): what a debit pays
// by the account's kind and what already left it this month, with its cents;
// what counts as leaving; the category; only one account marked exempt; and
// the 4x1000 movement going with the movement it was charged for. Invented data.
//
//   node --import ./tools/db/register-ts.mjs --test tools/db/gmf.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';

import { NodeSqlDriver } from './node-sql-driver.mjs';
import { migrate } from '../../src/app/core/database/migrations/migration-runner.ts';
import { MIGRATION_SOURCES } from '../../src/app/core/database/migrations/statements.generated.ts';
import { AccountsRepository } from '../../src/app/core/database/repositories/accounts.repository.ts';
import { CategoriesRepository } from '../../src/app/core/database/repositories/categories.repository.ts';
import { TransactionsRepository } from '../../src/app/core/database/repositories/transactions.repository.ts';
import { TransfersRepository } from '../../src/app/core/database/repositories/transfers.repository.ts';
import { snapshotMovement } from '../../src/app/core/database/repositories/undo-delete.ts';
import { chargeOf, freeRangeOf, gmfOf, looksLikeGmf, ownTransferFree, readGmfPrefs } from '../../src/app/core/gmf/gmf.ts';
import {
  gmfCategory, gmfOfMovement, markedAccount, readPrefs, sameBank, setGmfKind, usedInMonth, uvtOn, writeGmf, writePrefs,
} from '../../src/app/core/gmf/gmf-data.ts';

const UVT = 52_374_00;

test('0.4 % to the cent', () => {
  assert.equal(gmfOf(45_900_00), 183_60);
  assert.equal(gmfOf(2_000_000_00), 8_000_00);
  assert.equal(gmfOf(12_345), 49); // 123,45 -> 0,49
  assert.equal(gmfOf(-5), 0);
});

test('the free ranges of 2026: 350 and 65 UVT', () => {
  assert.equal(freeRangeOf('exempt', UVT), 18_330_900_00);
  assert.equal(freeRangeOf('low', UVT), 3_404_310_00);
  assert.equal(freeRangeOf('taxed', UVT), 0);
  assert.equal(freeRangeOf('none', UVT), null);
  assert.equal(freeRangeOf(null, UVT), null);
});

test('an account that charges pays on every peso; one not set up pays nothing', () => {
  assert.equal(chargeOf({ kind: 'taxed', uvtMinor: UVT, usedMinor: 0, amountMinor: 45_900_00 }).chargeMinor, 183_60);
  assert.equal(chargeOf({ kind: null, uvtMinor: UVT, usedMinor: 0, amountMinor: 45_900_00 }), null);
  assert.equal(chargeOf({ kind: 'none', uvtMinor: UVT, usedMinor: 0, amountMinor: 45_900_00 }), null);
});

test('a marked account pays nothing inside its range, and only on what goes over', () => {
  const inside = chargeOf({ kind: 'exempt', uvtMinor: UVT, usedMinor: 4_250_000_00, amountMinor: 45_900_00 });
  assert.equal(inside.chargeMinor, 0);
  const past = chargeOf({ kind: 'exempt', uvtMinor: UVT, usedMinor: 18_030_900_00, amountMinor: 650_000_00 });
  assert.equal(past.taxableMinor, 350_000_00);
  assert.equal(past.chargeMinor, 1_400_00);
  const already = chargeOf({ kind: 'low', uvtMinor: UVT, usedMinor: 5_000_000_00, amountMinor: 100_000_00 });
  assert.equal(already.chargeMinor, 400_00, 'once past the range, every peso pays');
});

test('a category of the person that says 4x1000 is recognised', () => {
  for (const name of ['4x1000', '4 x 1000', '4X1.000', 'Impuesto 4x1000', 'GMF', 'Cuatro por mil', 'Gravamen financiero']) assert.ok(looksLikeGmf(name), name);
  for (const name of ['Mercado', 'Impuestos', '4000']) assert.ok(!looksLikeGmf(name), name);
  assert.deepEqual(readGmfPrefs(undefined), { auto: true, categoryId: null });
  assert.deepEqual(readGmfPrefs('{"auto":false,"categoryId":4}'), { auto: false, categoryId: 4 });
});

async function fresh() {
  const db = new NodeSqlDriver();
  await migrate(db, MIGRATION_SOURCES);
  const now = () => '2026-12-02T12:00:00Z';
  const accounts = new AccountsRepository(db, now);
  const make = (name, extra = {}) => accounts.create({ name, type: 'debit', currency_code: 'COP', builtin_icon: 'wallet', opening_balance_minor: 0, opened_on: '2026-01-01', ...extra });
  return { db, now, accounts, make, transactions: new TransactionsRepository(db, now), transfers: new TransfersRepository(db, now) };
}

test('what left the account this month: spending and money to another bank, not moves inside one bank', async () => {
  const { db, accounts, make, transactions, transfers } = await fresh();
  const verde = await make('Ahorro Verde');
  const azul = await make('Banco Azul');
  const group = (await db.run("INSERT INTO account_groups (name, builtin_icon, created_at, updated_at) VALUES ('Global', 'globe', '2026-01-01', '2026-01-01')")).lastId;
  const pesos = await make('Global COP', { group_id: group });
  const dollars = await accounts.create({ name: 'Global USD', type: 'debit', currency_code: 'USD', builtin_icon: 'wallet', opening_balance_minor: 0, opened_on: '2026-01-01', group_id: group });
  const food = await new CategoriesRepository(db).create({ name: 'Mercado', kind: 'expense', builtin_icon: 'basket' });

  await transactions.create({ account_id: verde, category_id: food, occurred_on: '2026-12-01', amount_minor: -100_000_00 });
  await transactions.create({ account_id: verde, category_id: food, occurred_on: '2026-11-30', amount_minor: -900_000_00 });
  await transactions.create({ account_id: verde, category_id: food, occurred_on: '2026-12-01', amount_minor: 50_000_00 });
  await transfers.create({ occurred_on: '2026-12-02', from: { account_id: verde, amount_minor: 200_000_00 }, to: { account_id: azul, amount_minor: 200_000_00 } });
  assert.equal(await usedInMonth(db, verde, '2026-12-15'), 300_000_00);

  await transfers.create({ occurred_on: '2026-12-02', from: { account_id: pesos, amount_minor: 400_000_00 }, to: { account_id: dollars, amount_minor: 100_00 } });
  assert.equal(await usedInMonth(db, pesos, '2026-12-02'), 0, 'between two currencies of one account: same bank');
  assert.ok(await sameBank(db, pesos, dollars));
  assert.ok(!(await sameBank(db, verde, azul)));

  const spent = await transactions.create({ account_id: verde, category_id: food, occurred_on: '2026-12-02', amount_minor: -45_900_00 });
  const category = await gmfCategory(db);
  await writeGmf(db, { forId: spent, accountId: verde, productId: null, onDate: '2026-12-02', chargeMinor: 183_60, categoryId: category, description: '4x1000 de Mercado' });
  assert.equal(await usedInMonth(db, verde, '2026-12-02'), 345_900_00, 'the 4x1000 itself never counts');
  assert.equal(await usedInMonth(db, verde, '2026-12-02', [spent]), 300_000_00, 'the movement being corrected is left out');
});

test('money to one\'s own deposit account is free only once the bank stopped charging it (art. 137)', () => {
  const still = { gmf_charges_own: 1 };
  const stopped = { gmf_charges_own: 0 };
  const mine = { type: 'debit', currency_code: 'COP', is_mine: 1, isLoan: false };
  assert.equal(ownTransferFree(still, mine), false, 'every bank still charges by default');
  assert.equal(ownTransferFree(stopped, mine), true);
  assert.equal(ownTransferFree(stopped, { ...mine, type: 'investment' }), true, 'a fund is a deposit product');
  assert.equal(ownTransferFree(stopped, { ...mine, is_mine: 0 }), false, 'someone else\'s account still pays');
  assert.equal(ownTransferFree(stopped, { ...mine, type: 'credit' }), false, 'paying a card still pays');
  assert.equal(ownTransferFree(stopped, { ...mine, type: 'cash' }), false, 'taking cash out still pays');
  assert.equal(ownTransferFree(stopped, { ...mine, isLoan: true }), false, 'a loan\'s installment still pays');
  assert.equal(ownTransferFree(stopped, { ...mine, currency_code: 'USD' }), false, 'only accounts in pesos');
});

test('a new account is the person\'s own and its bank still charges; both can be changed', async () => {
  const { accounts, make } = await fresh();
  const id = await make('Ahorro Verde');
  let row = await accounts.findById(id);
  assert.equal(row.is_mine, 1);
  assert.equal(row.gmf_charges_own, 1);
  await accounts.update(id, { is_mine: false, gmf_charges_own: false });
  row = await accounts.findById(id);
  assert.equal(row.is_mine, 0);
  assert.equal(row.gmf_charges_own, 0);
  const other = await make('Cuenta de Ana', { is_mine: false });
  assert.equal((await accounts.findById(other)).is_mine, 0);
});

test('a transfer to one\'s own account no longer counts toward the free range once the bank stopped charging it', async () => {
  const { db, accounts, make, transactions, transfers } = await fresh();
  const verde = await make('Ahorro Verde');
  const azul = await make('Banco Azul');
  const ana = await make('Cuenta de Ana', { is_mine: false });
  const card = await make('Tarjeta Lila', { type: 'credit' });
  const loan = await make('Préstamo Carro');
  await db.run(
    `INSERT INTO loans (account_id, principal_minor, installments, disbursed_on, first_due_on, created_at, updated_at)
     VALUES (?, 1000000000, 60, '2026-01-01', '2026-02-01', '2026-01-01', '2026-01-01')`, [loan]);
  const food = await new CategoriesRepository(db).create({ name: 'Mercado', kind: 'expense', builtin_icon: 'basket' });

  await transactions.create({ account_id: verde, category_id: food, occurred_on: '2027-01-05', amount_minor: -50_000_00 });
  await transfers.create({ occurred_on: '2027-01-06', from: { account_id: verde, amount_minor: 300_000_00 }, to: { account_id: azul, amount_minor: 300_000_00 } });
  await transfers.create({ occurred_on: '2027-01-06', from: { account_id: verde, amount_minor: 40_000_00 }, to: { account_id: ana, amount_minor: 40_000_00 } });
  await transfers.create({ occurred_on: '2027-01-07', from: { account_id: verde, amount_minor: 70_000_00 }, to: { account_id: card, amount_minor: 70_000_00 } });
  await transfers.create({ occurred_on: '2027-01-08', from: { account_id: verde, amount_minor: 90_000_00 }, to: { account_id: loan, amount_minor: 90_000_00 } });
  assert.equal(await usedInMonth(db, verde, '2027-01-31'), 550_000_00, 'while the bank still charges, everything counts');

  await accounts.update(verde, { gmf_charges_own: false });
  assert.equal(await usedInMonth(db, verde, '2027-01-31'), 250_000_00, 'the spending, Ana, the card and the loan; not the own account');
});

test('the 4x1000 goes with its spending, its transfer, and is part of an undo', async () => {
  const { db, make, transactions, transfers } = await fresh();
  const azul = await make('Banco Azul', { gmf_kind: 'taxed' });
  const coral = await make('Coral');
  const food = await new CategoriesRepository(db).create({ name: 'Mercado', kind: 'expense', builtin_icon: 'basket' });
  const category = await gmfCategory(db);
  assert.equal((await db.queryOne('SELECT name, kind, builtin_icon FROM categories WHERE id = ?', [category])).name, '4x1000');
  assert.equal(await gmfCategory(db), category, 'made once, then found');

  const spent = await transactions.create({ account_id: azul, category_id: food, occurred_on: '2026-12-02', amount_minor: -45_900_00 });
  const gmf = await writeGmf(db, { forId: spent, accountId: azul, productId: null, onDate: '2026-12-02', chargeMinor: 183_60, categoryId: category, description: '4x1000 de Mercado' });
  assert.deepEqual({ ...await gmfOfMovement(db, [spent]) }, { id: gmf, amountMinor: 183_60 });
  const snap = await snapshotMovement(db, { transactionId: spent });
  assert.ok(snap.rows.some(r => r.table === 'transactions' && r.row.id === gmf), 'undo takes it too');
  await transactions.delete(spent);
  assert.equal(await db.queryOne('SELECT id FROM transactions WHERE id = ?', [gmf]), null);

  const paid = await transfers.create({ occurred_on: '2026-12-02', from: { account_id: azul, amount_minor: 2_000_000_00 }, to: { account_id: coral, amount_minor: 2_000_000_00 } });
  const leaving = (await db.queryOne("SELECT id FROM transactions WHERE transfer_id = ? AND transfer_leg = 'from'", [paid])).id;
  await writeGmf(db, { forId: leaving, accountId: azul, productId: null, onDate: '2026-12-02', chargeMinor: 8_000_00, categoryId: category, description: '4x1000 de Pago' });
  await transfers.delete(paid);
  assert.equal((await db.queryOne('SELECT COUNT(*) AS n FROM transactions')).n, 0);
});

test('a category of the person that says GMF is taken instead of making one', async () => {
  const { db } = await fresh();
  const own = await new CategoriesRepository(db).create({ name: 'Impuesto GMF', kind: 'expense', builtin_icon: 'cash' });
  assert.equal(await gmfCategory(db), own);
  assert.equal((await readPrefs(db)).categoryId, own);
  const other = await new CategoriesRepository(db).create({ name: 'Bancos', kind: 'expense', builtin_icon: 'cash' });
  await writePrefs(db, { auto: false, categoryId: other });
  assert.equal(await gmfCategory(db), other, 'the one chosen wins');
});

test('only one account marked exempt', async () => {
  const { db, make, accounts } = await fresh();
  const verde = await make('Ahorro Verde');
  const azul = await make('Banco Azul');
  await setGmfKind(db, verde, 'exempt');
  assert.deepEqual({ ...await markedAccount(db) }, { id: verde, name: 'Ahorro Verde' });
  await setGmfKind(db, azul, 'exempt');
  assert.equal((await accounts.findById(verde)).gmf_kind, 'taxed');
  assert.equal((await accounts.findById(azul)).gmf_kind, 'exempt');
  assert.equal(await uvtOn(db, '2026-12-02'), 52_374_00);
});

test('from 1 January 2027 the free ranges follow the UVT of 2027 (migration 070)', async () => {
  const { db } = await fresh();
  assert.equal(await uvtOn(db, '2026-12-31'), 52_374_00);
  const uvt2027 = await uvtOn(db, '2027-01-01');
  assert.equal(uvt2027, 55_673_00);
  assert.equal(freeRangeOf('exempt', uvt2027), 19_485_550_00);
  assert.equal(freeRangeOf('low', uvt2027), 3_618_745_00);
});
