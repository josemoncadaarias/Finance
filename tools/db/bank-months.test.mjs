// What the bank's statement says an account earned in a month (migration 071).
//
//   node --import ./tools/db/register-ts.mjs --test tools/db/bank-months.test.mjs
//
// Jose, 2026-12-30: the months before the app began working an account out
// were only an estimate, well above what some banks paid and with no
// withholding. A month typed from the statement replaces whatever the app had
// for that account and month, in the summary and in the income-tax form.
// Invented accounts and amounts only.

import test from 'node:test';
import assert from 'node:assert/strict';

import { NodeSqlDriver } from './node-sql-driver.mjs';
import { migrate } from '../../src/app/core/database/migrations/migration-runner.ts';
import { MIGRATION_SOURCES } from '../../src/app/core/database/migrations/statements.generated.ts';
import { AccountsRepository } from '../../src/app/core/database/repositories/accounts.repository.ts';
import {
  bankMonths, bankProductId, clearBankMonth, daysOfMonth, isBankProductId, monthIsOver,
  setBankMonth, withBankMonths,
} from '../../src/app/core/yields/bank-months.ts';
import { yieldsOfTaxYear } from '../../src/app/core/report/yields-for-tax.ts';
import { yieldNotes, yieldHeadline } from '../../src/app/core/report/sections-yields.ts';
import { TEST_WORDS } from '../../src/app/core/report/report-words.ts';

const day = (account_id, on_date, gross, { withheld = 0, estimated = false, product = account_id * 10, balance = 1_000_000_00 } = {}) => ({
  account_id, product_id: estimated ? -account_id : product, component: 'base', on_date, paid_on: on_date,
  balance_minor: balance, annual_rate_scaled: 0, gross_minor: gross, withholding_minor: withheld,
  net_minor: gross - withheld, actual_net_minor: null, locked: 0,
  ...(estimated ? { estimated: true } : {}),
});

/** One row per day of the month for one account. */
const month = (account_id, ym, gross, options) => daysOfMonth(ym).map(on => day(account_id, on, gross, options));

const total = (days, field) => days.reduce((sum, one) => sum + one[field], 0);

test('the days of a month, February of a leap year included', () => {
  assert.equal(daysOfMonth('2026-04').length, 30);
  assert.equal(daysOfMonth('2028-02').length, 29);
  assert.equal(daysOfMonth('2026-02').at(-1), '2026-02-28');
});

test('only a month already over takes a figure', () => {
  assert.equal(monthIsOver('2026-11', '2026-12-30'), true);
  assert.equal(monthIsOver('2026-12', '2026-12-30'), false, 'the month still running');
  assert.equal(monthIsOver('2027-01', '2026-12-30'), false);
  assert.equal(monthIsOver('2026-13', '2027-05-01'), false, 'not a month');
});

test('a bank product id never looks like a product, an estimate or an investment', () => {
  assert.equal(isBankProductId(bankProductId(7)), true);
  assert.equal(isBankProductId(-7), false, 'an estimated row');
  assert.equal(isBankProductId(70), false);
  assert.equal(isBankProductId(-1_000_000_007), false, 'an investment row in the comparison');
});

test('a typed month replaces the estimate of that month and nothing else', () => {
  const days = [
    ...month(1, '2026-03', 1_000_00, { estimated: true }),   // 31 000,00 estimated
    ...month(1, '2026-04', 1_000_00, { estimated: true }),
    ...month(2, '2026-03', 50_00),                           // another account, same month
  ];
  const got = withBankMonths(days, [{ account_id: 1, month: '2026-03', gross_minor: 20_000_00, withholding_minor: 1_400_00, note: null }], '2026-12-29');

  const march = got.filter(one => one.account_id === 1 && one.on_date.startsWith('2026-03'));
  assert.equal(march.length, 31, 'one day per calendar day');
  assert.ok(march.every(one => one.fromBank && !one.estimated && isBankProductId(one.product_id)));
  assert.equal(total(march, 'gross_minor'), 20_000_00, 'the figure to the centavo');
  assert.equal(total(march, 'withholding_minor'), 1_400_00);
  assert.equal(total(march, 'net_minor'), 18_600_00);
  assert.ok(march.every(one => one.balance_minor === 1_000_000_00), 'the balance of the days it replaced');
  assert.ok(march.every(one => one.estimatedBase), 'that balance was only an estimate');

  assert.equal(total(got.filter(one => one.account_id === 1 && one.on_date.startsWith('2026-04')), 'gross_minor'), 30_000_00, 'April untouched');
  assert.equal(total(got.filter(one => one.account_id === 2), 'gross_minor'), 31 * 50_00, 'the other account untouched');
});

test('a typed month replaces worked-out days too, and adds up the products that were earning', () => {
  const days = [
    ...month(1, '2026-10', 100_00, { product: 10, balance: 3_000_000_00 }),
    ...month(1, '2026-10', 10_00, { product: 11, balance: 500_000_00 }),
  ];
  const got = withBankMonths(days, [{ account_id: 1, month: '2026-10', gross_minor: 2_999_99, withholding_minor: 0, note: null }], '2026-12-29');
  assert.equal(got.length, 31, 'two products become one row a day');
  assert.equal(total(got, 'gross_minor'), 2_999_99, 'an uneven figure still adds up exactly');
  assert.ok(got.every(one => one.balance_minor === 3_500_000_00));
  assert.ok(got.every(one => !one.estimatedBase), 'balances on record');
});

test('a month with no days of its own still takes the figure, and a period ending mid-month holds its part', () => {
  const got = withBankMonths([], [{ account_id: 3, month: '2026-06', gross_minor: 30_000_00, withholding_minor: 0, note: null }], '2026-06-10');
  assert.equal(got.length, 10, 'up to the end asked for');
  assert.equal(total(got, 'gross_minor'), 10_000_00);
  assert.ok(got.every(one => one.balance_minor === 0));
});

test('the income-tax form counts a typed month as real, with its withholding', () => {
  const days = withBankMonths([
    ...month(1, '2026-02', 500_00, { estimated: true }),
    day(1, '2026-09-10', 1_000_00, { withheld: 70_00 }),
  ], [{ account_id: 1, month: '2026-02', gross_minor: 9_000_00, withholding_minor: 630_00, note: null }], '2026-12-29');
  const got = yieldsOfTaxYear({
    accounts: [{ id: 1, type: 'debit', currency_code: 'COP', is_mine: 1 }],
    days, inReportCurrency: minor => minor,
  }, 2026);
  assert.equal(got.estimatedMinor, 0, 'the estimate of February is gone');
  assert.equal(got.fromBankMinor, 9_000_00);
  assert.equal(got.bankMonths, 1);
  assert.equal(got.workedMinor, 1_000_00);
  assert.equal(got.withheldMinor, 630_00 + 70_00);
});

test('an account that is not the person\'s own stays out of the income-tax form', () => {
  const got = yieldsOfTaxYear({
    accounts: [
      { id: 1, type: 'debit', currency_code: 'COP', is_mine: 1 },
      { id: 2, type: 'debit', currency_code: 'COP', is_mine: 0 },
    ],
    days: [day(1, '2026-05-01', 100_00), day(2, '2026-05-01', 900_00, { withheld: 63_00 }), day(2, '2026-04-01', 50_00, { estimated: true })],
    inReportCurrency: minor => minor,
  }, 2026);
  assert.equal(got.workedMinor, 100_00);
  assert.equal(got.withheldMinor, 0);
  assert.equal(got.estimatedMinor, 0);
});

test('the summary counts a typed month as earned, says where it came from, and does not call it an estimate', () => {
  const days = withBankMonths(month(1, '2026-08', 1_000_00, { estimated: true }),
    [{ account_id: 1, month: '2026-08', gross_minor: 12_400_00, withholding_minor: 0, note: null }], '2026-08-31');
  const facts = {
    period: { kind: 'month', from: '2026-08-01', to: '2026-08-31' },
    periodLabel: 'Agosto 2026', account: null,
    accounts: [{ id: 1, name: 'Ahorro Verde', currency_code: 'COP', builtin_icon: 'wallet', custom_icon_id: null, opened_on: '2025-01-01' }],
    products: [], days, before: null, inReportCurrency: minor => minor, currency: 'COP',
    today: '2026-12-29', locale: 'es-CO', words: TEST_WORDS, inflation: [], investments: [],
  };
  const net = yieldHeadline(facts).figures.find(one => one.label === TEST_WORDS['report.yields.net']).value;
  assert.equal(net.minor, 12_400_00);
  const lines = yieldNotes(facts).lines.map(one => one.text);
  assert.ok(lines.some(text => /extracto del banco/.test(text) && /Ahorro Verde/.test(text)));
  assert.ok(!lines.some(text => /son un estimado/.test(text)), 'no note of an estimate');
});

test('a month is kept, replaced, refused while still running, travels in a backup and can be cleared', async () => {
  const db = new NodeSqlDriver();
  await migrate(db, MIGRATION_SOURCES);
  const id = await new AccountsRepository(db).create({
    name: 'Ahorro Verde', type: 'debit', currency_code: 'COP', builtin_icon: 'wallet', opened_on: '2026-01-01',
  });
  await setBankMonth(db, { account_id: id, month: '2026-03', gross_minor: 100, withholding_minor: 0 }, '2026-12-29');
  await setBankMonth(db, { account_id: id, month: '2026-03', gross_minor: 20_000_00, withholding_minor: 1_400_00, note: '  extracto  ' }, '2026-12-29');
  assert.deepEqual((await bankMonths(db)).map(one => ({ ...one })), [{ account_id: id, month: '2026-03', gross_minor: 20_000_00, withholding_minor: 1_400_00, note: 'extracto' }]);
  assert.deepEqual(await bankMonths(db, [id + 1]), []);

  await assert.rejects(setBankMonth(db, { account_id: id, month: '2026-12', gross_minor: 1, withholding_minor: 0 }, '2026-12-29'));
  await assert.rejects(setBankMonth(db, { account_id: id, month: '2026-05', gross_minor: 1, withholding_minor: 2 }, '2026-12-29'));
  await assert.rejects(db.run(
    `INSERT INTO bank_yield_months (account_id, month, gross_minor, withholding_minor, created_at, updated_at)
     VALUES (?, '2026-04', 10, 20, 'x', 'x')`, [id]), 'the table refuses it too');

  const { TABLES } = await import('../../src/app/core/database/export/export-backup.ts');
  assert.ok(TABLES.indexOf('bank_yield_months') > TABLES.indexOf('accounts'));

  await clearBankMonth(db, id, '2026-03');
  assert.deepEqual(await bankMonths(db), []);
});
