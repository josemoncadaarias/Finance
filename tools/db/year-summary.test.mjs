// The year's summary (Jose, 2026-12-31): the Reporte on a calendar year adds
// "Tu {año} en resumen" and "Tus topes de gasto en el año", and the phone says
// on 1 January that the year can be looked at. Invented data only.
//
//   node --import ./tools/db/register-ts.mjs --test tools/db/year-summary.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';

import { NodeSqlDriver } from './node-sql-driver.mjs';
import { migrate } from '../../src/app/core/database/migrations/migration-runner.ts';
import { MIGRATION_SOURCES } from '../../src/app/core/database/migrations/statements.generated.ts';
import { AccountsRepository } from '../../src/app/core/database/repositories/accounts.repository.ts';
import { CategoriesRepository } from '../../src/app/core/database/repositories/categories.repository.ts';
import { TransfersRepository } from '../../src/app/core/database/repositories/transfers.repository.ts';
import { YieldsRepository } from '../../src/app/core/database/repositories/yields.repository.ts';
import { LimitsRepository } from '../../src/app/core/limits/limits.repository.ts';
import { buildReport, categoryBreakdown } from '../../src/app/core/report/sections.ts';
import { TaxSimulationsRepository } from '../../src/app/core/database/repositories/tax-simulations.repository.ts';
import { defaultInputs } from '../../src/app/core/tax/defaults.ts';
import { capsKept, capsOfYear, finishedMonths, isCalendarYear, yearAtAGlance } from '../../src/app/core/report/sections-year.ts';
import { cashbackInYear, debtPaidInYear, ownYields, typedInSimulation } from '../../src/app/core/report/year-extras.ts';
import { TEST_WORDS } from '../../src/app/core/report/report-words.ts';
import { reportSectionFree } from '../../src/app/core/paywall/plan.ts';
import { monthNoticeSkipped, yearNoticeAt, yearPeriod, yearToShow } from '../../src/app/core/summary/year-summary.ts';

const pesos = value => Math.round(value * 100);
let nextId = 1;

function movement(on, amount, flow) {
  return {
    transaction: {
      id: nextId++, account_id: 1, category_id: 1, occurred_on: on,
      amount_minor: amount, amount_base_minor: amount, description: null, transfer_id: null,
    },
    accountName: 'Cuenta', accountType: 'debit', currency: 'COP', label: 'Mercado',
    icon: null, customIconId: null, accountIcon: null, accountCustomIconId: null, flow,
  };
}
const spend = (on, value) => movement(on, -pesos(value), 'out');
const earn = (on, value) => movement(on, pesos(value), 'in');

function yearData(movements, extra = {}) {
  return {
    period: { kind: 'year', from: '2026-01-01', to: '2026-12-31' },
    periodLabel: '2026', account: null, accounts: [], movements,
    basis: 'base', currency: 'COP', before: null,
    today: '2027-01-02', locale: 'es-CO', words: TEST_WORDS, ...extra,
  };
}

const figure = (block, key) => block.figures.find(one => one.label === TEST_WORDS[key]);

test('only a calendar year gets the year\'s sections', () => {
  assert.ok(isCalendarYear({ period: { kind: 'year', from: '2026-01-01', to: '2026-12-31' } }));
  assert.ok(!isCalendarYear({ period: { kind: 'month', from: '2026-12-01', to: '2026-12-31' } }));
  assert.ok(!isCalendarYear({ period: { kind: 'range', from: '2026-01-01', to: '2026-12-31' } }));
  const month = yearData([spend('2026-12-03', 100)], { period: { kind: 'month', from: '2026-12-01', to: '2026-12-31' } });
  assert.equal(yearAtAGlance(month), null);
  assert.equal(capsOfYear(month), null);
});

test('the dearest, the cheapest, the month that left the most and the months in red', () => {
  const block = yearAtAGlance(yearData([
    earn('2026-01-15', 5_000_000), spend('2026-01-20', 2_000_000),   // 3.0 M left
    earn('2026-02-15', 5_000_000), spend('2026-02-20', 6_000_000),   // red
    earn('2026-03-15', 5_000_000), spend('2026-03-20', 1_000_000),   // 4.0 M left, cheapest
    spend('2026-04-20', 9_000_000),                                 // red, dearest
  ]));
  assert.equal(block.id, 'year');
  assert.equal(figure(block, 'report.year.dearest').value.minor, pesos(9_000_000));
  assert.equal(figure(block, 'report.year.dearest').note, 'Abril');
  assert.equal(figure(block, 'report.year.cheapest').note, 'Marzo');
  assert.equal(figure(block, 'report.year.bestLeft').value.minor, pesos(4_000_000));
  assert.equal(figure(block, 'report.year.redMonths').value.value, 2);
  // Months with nothing at all (May to December) are not "cheap" months.
  assert.match(figure(block, 'report.year.redMonths').note, /4/);
});

test('a year still running counts only the months that ended', () => {
  const data = yearData([spend('2026-11-10', 100), spend('2026-12-10', 999_999)], { today: '2026-12-20' });
  assert.deepEqual(finishedMonths(data).slice(-2), ['2026-10', '2026-11']);
  const block = yearAtAGlance(data);
  // Only November has anything: one month is not enough to compare months.
  assert.equal(figure(block ?? { figures: [] }, 'report.year.dearest'), undefined);
});

test('debts, yields, cashback and 4x1000 show with every account, in pesos', () => {
  const movements = [spend('2026-01-10', 100), spend('2026-02-10', 200)];
  const year = { year: 2026, debtPaidMinor: pesos(12_000_000), interestNetMinor: pesos(850_000), investedMinor: pesos(1_700_000), cashbackMinor: pesos(40_000), gmfMinor: pesos(90_000), caps: [] };
  const all = yearAtAGlance(yearData(movements, { year }));
  assert.equal(figure(all, 'report.year.debtPaid').value.minor, pesos(12_000_000));
  assert.equal(figure(all, 'report.year.yields').value.minor, pesos(850_000));
  assert.equal(figure(all, 'report.year.invested').value.minor, pesos(1_700_000), 'a fund\'s growth apart from the interest');
  assert.equal(figure(all, 'report.year.cashback').value.minor, pesos(40_000));
  assert.equal(figure(all, 'report.year.gmf').value.minor, pesos(90_000));
  const one = yearAtAGlance(yearData(movements, { year, account: { id: 1, name: 'Cuenta', currency_code: 'COP' } }));
  assert.equal(figure(one, 'report.year.debtPaid'), undefined, 'one account in view: only its months');
  const dollars = yearAtAGlance(yearData(movements, { year, currency: 'USD' }));
  assert.equal(figure(dollars, 'report.year.yields'), undefined, 'yields are pesos: not beside a report in dollars');
});

test('each cap counts the months it existed and ended, by Presupuestos\' own state', () => {
  const months = ['2026-09', '2026-10', '2026-11', '2026-12'];
  const states = { '1|2026-09': 'good', '1|2026-10': 'passed', '1|2026-11': 'close', '1|2026-12': 'good', '2|2026-11': 'passed', '2|2026-12': 'passed' };
  const caps = capsKept(
    [{ id: 1, name: 'Mercado', createdOn: '2026-01-05' }, { id: 2, name: 'Restaurante', createdOn: '2026-11-20' }],
    months, (id, month) => states[`${id}|${month}`] ?? null);
  assert.deepEqual(caps, [{ name: 'Mercado', kept: 3, months: 4 }, { name: 'Restaurante', kept: 0, months: 2 }]);
  const block = capsOfYear(yearData([], { year: { caps } }));
  assert.equal(block.rows[0].label, 'Restaurante', 'the worst kept first');
  assert.equal(block.rows[0].tone, 'bad');
  assert.match(block.rows[1].value.value, /3 de 4/);
});

test('the year\'s sections sit right under the headline', () => {
  const blocks = buildReport(yearData([earn('2026-01-01', 10), spend('2026-01-10', 5), spend('2026-02-10', 7)]));
  assert.deepEqual(blocks.slice(0, 2).map(b => b.id), ['headline', 'year']);
  assert.ok(reportSectionFree('year'), 'the card the notice promises is free');
});

test('debts paid: money into cards and loans, never between two debts', async () => {
  const db = new NodeSqlDriver();
  await migrate(db, MIGRATION_SOURCES);
  const now = () => '2026-12-31T12:00:00Z';
  const accounts = new AccountsRepository(db, now);
  const make = (name, extra = {}) => accounts.create({ name, type: 'debit', currency_code: 'COP', builtin_icon: 'wallet', opened_on: '2025-01-01', ...extra });
  const bank = await make('Banco Azul');
  const card = await make('Tarjeta Roja', { type: 'credit' });
  const card2 = await make('Tarjeta Verde', { type: 'credit' });
  const theirs = await make('Tarjeta de otra persona', { type: 'credit', is_mine: false });
  const move = new TransfersRepository(db, now);
  const pay = (from, to, on, value) => move.create({ occurred_on: on, from: { account_id: from, amount_minor: pesos(value) }, to: { account_id: to, amount_minor: pesos(value) } });
  await pay(bank, card, '2026-03-05', 1_000_000);
  await pay(bank, card, '2026-12-31', 250_000.5);
  await pay(bank, card, '2025-12-31', 999);      // the year before
  await pay(card2, card, '2026-06-01', 777);     // one debt to another
  await pay(bank, theirs, '2026-06-01', 555);    // a card not in the person's name still counts: money paid
  assert.equal(await debtPaidInYear(db, 2026), pesos(1_250_555.5));

  const yields = new YieldsRepository(db, now);
  await yields.adjust({ account_id: bank, on_date: '2026-09-10', amount_minor: pesos(300), kind: 'cashback' });
  await yields.adjust({ account_id: bank, on_date: '2027-01-10', amount_minor: pesos(999), kind: 'cashback' });
  // Typed on 1 January: December's, by the default for the first days (migration 073).
  await yields.adjust({ account_id: bank, on_date: '2027-01-01', amount_minor: pesos(0.5), kind: 'cashback' });
  assert.equal(await cashbackInYear(db, 2026), pesos(300.5));

  // A cap knows when it was made.
  const limits = new LimitsRepository(db, () => '2026-11-20T10:00:00Z');
  const food = await new CategoriesRepository(db).create({ name: 'Mercado', kind: 'expense', builtin_icon: 'cart', color: '#ff8a4c' });
  const id = await limits.create({ amountMinor: pesos(500_000), accountId: null, warnAt80: true, categoryIds: [food] });
  assert.equal((await limits.createdOn()).get(id), '2026-11-20');
});

test('the notice rings on 1 January at 9, in place of December\'s', () => {
  const at = yearNoticeAt(new Date(2026, 11, 31, 23, 0));
  assert.deepEqual([at.getFullYear(), at.getMonth(), at.getDate(), at.getHours()], [2027, 0, 1, 9]);
  assert.ok(monthNoticeSkipped(new Date(2026, 11, 5)));
  assert.ok(!monthNoticeSkipped(new Date(2026, 10, 5)));
  assert.deepEqual(yearPeriod(2026), { kind: 'year', from: '2026-01-01', to: '2026-12-31' });
});

test('last year waits in Más until the end of March, unless it was seen', () => {
  assert.equal(yearToShow(new Date(2027, 0, 1), null), 2026);
  assert.equal(yearToShow(new Date(2027, 2, 31), 2025), 2026, 'installed late: still there');
  assert.equal(yearToShow(new Date(2027, 1, 3), 2026), null, 'seen');
  assert.equal(yearToShow(new Date(2027, 3, 1), null), null, 'April: no longer waiting');
  assert.equal(yearToShow(new Date(2026, 11, 31), null), null, 'the last day of the year is not yet its summary');
});

test('own yields: interest and an investment\'s growth apart, never someone else\'s account', () => {
  const day = (account_id, on_date, net) => ({ account_id, on_date, product_id: 1, net_minor: net, actual_net_minor: null, gross_minor: net, withholding_minor: 0, balance_minor: 1_000_000, estimated: false });
  const data = {
    period: { kind: 'range', from: '2026-01-01', to: '2026-12-31' }, today: '2026-12-31',
    accounts: [{ id: 1, is_mine: 1, type: 'debit' }, { id: 2, is_mine: 0, type: 'debit' }],
    days: [day(1, '2026-03-01', pesos(1_000)), day(2, '2026-03-01', pesos(500))],
    investments: [], inReportCurrency: minor => minor,
  };
  assert.deepEqual(ownYields(data), { interestMinor: pesos(1_000), investedMinor: 0 });
  assert.equal(ownYields({ ...data, accounts: [{ id: 2, is_mine: 0, type: 'debit' }] }), null);
});

test('cashback and 4x1000 add what was typed apart in the tax simulator, and say so', async () => {
  const movements = [spend('2026-01-10', 100), spend('2026-02-10', 200)];
  const year = { year: 2026, debtPaidMinor: 0, interestNetMinor: null, investedMinor: null, cashbackMinor: pesos(10_000), gmfMinor: pesos(190_000), cashbackTypedMinor: pesos(470_000), gmfTypedMinor: pesos(26_000), caps: [] };
  const block = yearAtAGlance(yearData(movements, { year }));
  assert.equal(figure(block, 'report.year.cashback').value.minor, pesos(480_000));
  assert.equal(figure(block, 'report.year.cashback').note, TEST_WORDS['report.year.withTyped']);
  assert.equal(figure(block, 'report.year.gmf').value.minor, pesos(216_000));

  const db = new NodeSqlDriver();
  await migrate(db, MIGRATION_SOURCES);
  assert.deepEqual(await typedInSimulation(db, 2026), { cashbackMinor: 0, gmfMinor: 0 }, 'no simulation: nothing');
  await new TaxSimulationsRepository(db).save(2026, { ...defaultInputs(2026), typedCashbackMinor: pesos(470_000), gmfTypedMinor: pesos(26_000), typedYieldMinor: pesos(2_000_000) });
  assert.deepEqual(await typedInSimulation(db, 2026), { cashbackMinor: pesos(470_000), gmfMinor: pesos(26_000) }, 'typed yields are not added: a fund\'s growth already holds them');
});

test('categories: shares of spending to one decimal, no negative spending, money set aside is not spending', () => {
  const moved = { ...spend('2026-03-01', 350_000), flow: 'moved', label: 'A CDT 2' };
  const refund = { ...movement('2026-03-02', pesos(81_000), 'refund'), label: 'Depósitos' };
  const rows = categoryBreakdown(yearData([
    spend('2026-03-01', 99_600), { ...spend('2026-03-01', 400), label: 'Cine' }, moved, refund,
  ])).rows;
  const by = label => rows.find(row => row.label === label);
  assert.equal(by('Mercado').share, 99.6);
  assert.equal(by('Cine').share, 0.4, 'not a whole-number 0 %');
  // Since 2026-12-31: money set aside has its own list, and a category that
  // got back more than it spent is no row, only the line under the total.
  assert.equal(by('A CDT 2'), undefined);
  assert.equal(by('Depósitos'), undefined);
});

test('the Reporte reads every figure to the cent, with $', async () => {
  const { formatForReading, differenceForReading } = await import('../../src/app/core/database/money.ts');
  assert.equal(formatForReading(pesos(9_283_734.6), 'COP').replace(/\s/g, ' '), '$ 9.283.734,60');
  assert.equal(formatForReading(pesos(-81_291.48), 'COP').replace(/\s/g, ' '), '-$ 81.291,48');
  assert.equal(formatForReading(pesos(5_714_764), 'COP').replace(/\s/g, ' '), '$ 5.714.764,00');
  // "Te sobró" is ingresos less gastos to the cent.
  assert.equal(differenceForReading(pesos(250_772.15), pesos(8_408_907.08), 'COP'), pesos(250_772.15) - pesos(8_408_907.08));
  assert.match(formatForReading(1234, 'USD'), /12,34/);
});

test('by account: a dollar account is in pesos, with its own figure beside it', async () => {
  const { spendingByAccount } = await import('../../src/app/core/report/sections.ts');
  const dollars = { ...movement('2026-10-05', -9_820, 'out'), currency: 'USD', accountName: 'Dólares' };
  dollars.transaction = { ...dollars.transaction, account_id: 2, amount_minor: -3 };
  const block = spendingByAccount(yearData([spend('2026-10-01', 100_000), dollars]));
  const row = block.rows.find(r => r.label === 'Dólares');
  assert.equal(row.value.minor, -(-9_820), 'pesos, from each movement\'s own day');
  assert.match(row.note, /0,03/);
  assert.equal(block.rows.find(r => r.label === 'Cuenta').note, undefined);
  assert.equal(row.share, 0.1);
});

test('the growth chart reads only the person\'s own accounts: one not theirs that joined late does not cut it', async () => {
  const { yieldGrowth } = await import('../../src/app/core/report/sections-yields.ts');
  const day = (account_id, product_id, on_date, balance, net) => ({ account_id, product_id, on_date, balance_minor: pesos(balance), net_minor: pesos(net), actual_net_minor: null, gross_minor: pesos(net), withholding_minor: 0, estimated: false, estimatedBase: false });
  const data = {
    period: { kind: 'year', from: '2026-01-01', to: '2026-12-31' }, today: '2026-12-31', locale: 'es-CO', words: TEST_WORDS, currency: 'COP',
    account: null,
    accounts: [{ id: 1, is_mine: 1, type: 'debit' }, { id: 2, is_mine: 0, type: 'debit' }],
    investments: [], inReportCurrency: minor => minor,
    days: [
      day(1, 10, '2026-09-30', 1_000_000, 100), day(1, 10, '2026-10-31', 1_100_000, 100),
      day(1, 10, '2026-11-30', 1_200_000, 100), day(1, 10, '2026-12-31', 1_300_000, 100),
      day(2, 20, '2026-11-30', 500_000, 10), day(2, 20, '2026-12-31', 500_010, 10),
    ],
  };
  const block = yieldGrowth(data);
  assert.equal(block.points[0].label.startsWith('Septiembre'), true, 'starts with the own account, not the late one');
  assert.equal(block.points.at(-1).value.minor, pesos(300_000), 'the other account adds nothing');
});
