// How a bank works out a yield it pays once a month, and learning it.
//
//   node --import ./tools/db/register-ts.mjs --test tools/db/pay-method.test.mjs
//
// 2026-12-01: every 1st the monthly yields came out a few pesos off the bank's.
// The bank counts each day on that day's own closing balance; the app counted
// it on the day before's. Every figure here is invented.

import test from 'node:test';
import assert from 'node:assert/strict';

import { NodeSqlDriver } from './node-sql-driver.mjs';
import { migrate } from '../../src/app/core/database/migrations/migration-runner.ts';
import { MIGRATION_SOURCES } from '../../src/app/core/database/migrations/statements.generated.ts';
import { AccountsRepository } from '../../src/app/core/database/repositories/accounts.repository.ts';
import { CategoriesRepository } from '../../src/app/core/database/repositories/categories.repository.ts';
import { TransactionsRepository } from '../../src/app/core/database/repositories/transactions.repository.ts';
import { YieldsRepository } from '../../src/app/core/database/repositories/yields.repository.ts';
import { TaxParametersRepository } from '../../src/app/core/database/repositories/tax-parameters.repository.ts';
import { AccrualEngine } from '../../src/app/core/yields/accrual.ts';
import { EA_SCALE } from '../../src/app/core/yields/yield-math.ts';
import {
  DEFAULT_METHOD, candidates, dailyFactor, learnMethod, paidPeriodsOf, periodYields,
} from '../../src/app/core/yields/pay-method.ts';

const pct = p => Math.round((p / 100) * EA_SCALE);
const NOW = () => '2026-12-01T12:00:00Z';
const sum = list => list.reduce((a, b) => a + b, 0);

/** A month of 30 days on one balance, the first day closing lower. */
function month(open1, close1, balance, rate = pct(10)) {
  return [{ open: open1, close: close1, annual_rate_scaled: rate },
    ...Array.from({ length: 29 }, () => ({ open: balance, close: balance, annual_rate_scaled: rate }))];
}

test('sixteen ways are tried, the default first', () => {
  const all = candidates();
  assert.equal(all.length, 16);
  assert.deepEqual(all[0], DEFAULT_METHOD);
  assert.equal(new Set(all.map(one => JSON.stringify(one))).size, 16);
});

test('on the close, a withdrawal on the 1st counts on the 1st', () => {
  const days = month(500_000_000, 480_000_000, 480_000_000);
  const close = sum(periodYields(days, DEFAULT_METHOD));
  const open = sum(periodYields(days, { ...DEFAULT_METHOD, base: 'open' }));
  assert.equal(close, 30 * Math.round(480_000_000 * dailyFactor(pct(10), 365)));
  assert.ok(open > close, 'the day before\'s balance pays a little more');
});

test('rounding the total only, interest on interest and a year of 360 each change the figure', () => {
  const days = month(13_716_131, 13_716_131, 13_716_131, pct(9.5));
  const base = sum(periodYields(days, DEFAULT_METHOD));
  assert.notEqual(sum(periodYields(days, { ...DEFAULT_METHOD, compound: true })), base);
  assert.ok(sum(periodYields(days, { ...DEFAULT_METHOD, year: 360 })) > base);
  const exact = 13_716_131 * dailyFactor(pct(9.5), 365) * 30;
  assert.equal(sum(periodYields(days, { ...DEFAULT_METHOD, round: 'period' })), Math.round(exact));
});

test('learning takes the way that matches the bank, and keeps the default on a tie', () => {
  const days = month(13_716_131, 13_716_131, 13_716_131, pct(9.5));
  for (const method of candidates()) {
    const paid = sum(periodYields(days, method));
    const learned = learnMethod([{ days, paid }]);
    // Several ways can give the same total; the one taken must give it too.
    assert.equal(sum(periodYields(days, learned.method)), paid);
    assert.equal(learned.gap, 0);
  }
  const plain = sum(periodYields(days, DEFAULT_METHOD));
  assert.deepEqual(learnMethod([{ days, paid: plain }]).method, DEFAULT_METHOD);
  assert.equal(learnMethod([]), null);
});

test('a bank no way matches exactly still gets the closest, with what it misses by', () => {
  const days = month(10_000_000, 10_000_000, 10_000_000);
  const learned = learnMethod([{ days, paid: sum(periodYields(days, DEFAULT_METHOD)) + 7 }]);
  assert.ok(learned.gap > 0);
  assert.ok(learned.gap <= 7);
});

test('only whole months corrected by hand, with nothing withheld, are learned from', () => {
  const row = (on, paid, extra = {}) => ({
    component: 'base', payout: 'monthly', on_date: on, paid_on: paid, balance_minor: 100_000,
    annual_rate_scaled: pct(10), withholding_minor: 0, net_minor: 26, actual_net_minor: 26, locked: 1, ...extra,
  });
  const days = n => Array.from({ length: n }, (_, i) => `2026-11-${String(i + 1).padStart(2, '0')}`);
  const november = days(30).map(on => row(on, '2026-12-01'));
  const first = row('2026-12-01', '2027-01-01', { locked: 0, actual_net_minor: null, balance_minor: 100_780 });
  const periods = paidPeriodsOf([...november, first], 'base', new Set());
  assert.equal(periods.length, 1);
  assert.equal(periods[0].paid, 30 * 26);
  // The 30th closes as the 1st opens, less the payment that landed that morning.
  assert.equal(periods[0].days.at(-1).close, 100_780 - 30 * 26);

  assert.equal(paidPeriodsOf([...november.slice(5), first], 'base', new Set()).length, 0, 'part of a month');
  const unlocked = november.map((one, i) => i === 3 ? { ...one, locked: 0, actual_net_minor: null } : one);
  assert.equal(paidPeriodsOf([...unlocked, first], 'base', new Set()).length, 0, 'not all corrected');
  const withheld = november.map(one => ({ ...one, withholding_minor: 2 }));
  assert.equal(paidPeriodsOf([...withheld, first], 'base', new Set()).length, 0, 'withholding has its own rules');
  assert.equal(paidPeriodsOf([...november], 'base', new Set()).length, 0, 'no day after to read the close from');
});

/** A savings account paid once a month, with money taken out on the 1st of each month. */
async function account() {
  const db = new NodeSqlDriver();
  await migrate(db, MIGRATION_SOURCES);
  const accounts = new AccountsRepository(db, NOW);
  const categories = new CategoriesRepository(db, NOW);
  const transactions = new TransactionsRepository(db, NOW);
  const yields = new YieldsRepository(db, NOW);
  const tax = new TaxParametersRepository(db, NOW);
  const engine = new AccrualEngine(db, yields, tax);
  const id = await accounts.create({
    name: 'Banco Ensayo', type: 'debit', currency_code: 'COP', builtin_icon: 'wallet',
    opening_balance_minor: 800_000_000, opened_on: '2026-01-01',
  });
  const spend = await categories.create({ name: 'Facturas', kind: 'expense', builtin_icon: 'receipt' });
  await yields.enrol({ account_id: id, opening_on: '2026-08-31', withholding: false });
  await yields.setRate({ account_id: id, valid_from: '2026-09-01', annual_rate_scaled: pct(10), payout: 'monthly' });
  for (const on of ['2026-10-01', '2026-11-01']) {
    await transactions.create({ account_id: id, category_id: spend, occurred_on: on, amount_minor: -20_000_000, source: 'manual' });
  }
  return { db, yields, engine, id };
}

test('a monthly payment counts each day on that day\'s close: the 1st after what left it', async () => {
  const { yields, engine, id } = await account();
  await engine.accrue(id, '2026-11-02');
  const days = await yields.days(id);
  const on = date => days.find(day => day.on_date === date);
  const paidBy = date => sum(days.filter(day => day.paid_on <= date).map(day => day.net_minor));
  // What it closed with: everything put in and taken out, and the two payments.
  const closed = 800_000_000 - 2 * 20_000_000 + paidBy('2026-11-01');
  assert.equal(on('2026-11-01').balance_minor, closed, 'the 1st earns on what it closed with');
  assert.equal(on('2026-11-01').close_minor, closed);
  assert.equal(on('2026-11-02').balance_minor, closed);
});

test('a corrected month teaches the bank\'s way, and the next month is worked out with it', async () => {
  const { yields, engine, id } = await account();
  await engine.accrue(id, '2026-12-01');
  const [product] = await yields.products(id);
  const october = (await yields.days(id)).filter(day => day.paid_on === '2026-11-01');
  // A bank that spreads the rate over a year of 360 days paid this for October
  // (the second period: September is paid on 1 October).
  const periods = paidPeriodsOf((await yields.productDays(product.id)).map(day => ({ ...day, locked: 1, actual_net_minor: 0 })),
    'base', new Set());
  const bank = sum(periodYields(periods[1].days, { ...DEFAULT_METHOD, year: 360 }));
  assert.equal(october.length, 31);
  await yields.correctPayment(product.id, 'base', '2026-11-01', bank);
  await engine.accrue(id, '2026-12-01');

  const learned = (await yields.payMethods())[`${product.id}|base`];
  assert.equal(learned.year, 360);
  assert.equal(learned.gap, 0);
  const november = (await yields.days(id)).filter(day => day.paid_on === '2026-12-01');
  const expected = sum(periodYields(november.map(day => ({
    open: day.open_minor, close: day.close_minor, annual_rate_scaled: day.annual_rate_scaled,
  })), { ...DEFAULT_METHOD, year: 360 }));
  assert.equal(sum(november.map(day => day.net_minor)), expected, 'November is worked out the way October taught');
});
