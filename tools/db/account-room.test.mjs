// "Puedes gastar hoy" for one account (mockups 54a-54h; Jose, 2026-11-01).
// Figures invented, the same as the mockups.
//
//   node --import ./tools/db/register-ts.mjs --test tools/db/account-room.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';

import { accountRoom } from '../../src/app/core/assistant/account-room.ts';

const P = pesos => Math.round(pesos * 100);
const months = (inP, recP, outP) => ['2026-08', '2026-09', '2026-10'].map(month => ({ month, inMinor: P(inP), receivedMinor: P(recP), outMinor: P(outP) }));
const today = '2026-11-01';

test('a salary account: what comes in, less savings, what left and what is to pay (54b)', () => {
  const r = accountRoom({
    kind: 'money', months: months(9_000_000, 0, 0), savePct: 20,
    thisMonth: { outMinor: P(1_950_000), sentMinor: P(1_000_000) },
    payments: [{ kind: 'fixed', name: 'Arriendo', amountMinor: P(710_000), dueOn: null }],
    holdsMinor: P(6_140_000), keptMinor: 0, today,
  });
  assert.equal(r.mode, 'income');
  assert.equal(r.saveMinor, P(1_800_000));
  assert.equal(r.leftMinor, P(3_540_000));
  assert.equal(r.perDayMinor, P(118_000));
  assert.equal(r.capped, false);
});

test('the savings share is taken from income only, never from transfers received', () => {
  const r = accountRoom({ kind: 'money', months: months(4_000_000, 1_000_000, 0), savePct: 20,
    thisMonth: { outMinor: 0, sentMinor: 0 }, payments: [], holdsMinor: P(50_000_000), keptMinor: 0, today });
  assert.equal(r.mode, 'income');
  assert.equal(r.saveMinor, P(800_000));
  assert.equal(r.leftMinor, P(4_200_000));
});

test('never more than it holds free today', () => {
  const r = accountRoom({ kind: 'money', months: months(2_000_000, 0, 0), savePct: 0,
    thisMonth: { outMinor: 0, sentMinor: 0 }, payments: [], holdsMinor: P(380_000), keptMinor: 0, today });
  assert.equal(r.capped, true);
  assert.equal(r.leftMinor, P(380_000));
  assert.equal(r.perDayMinor, 1_266_666, '380.000 over 30 days, to the cent, rounded down');
});

test('an account fed only by transfers is spent from what it holds, less its goals and payments', () => {
  const r = accountRoom({ kind: 'money', months: months(0, 1_500_000, 0), savePct: 20,
    thisMonth: { outMinor: P(120_000), sentMinor: 0 },
    payments: [{ kind: 'fixed', name: 'Música', amountMinor: P(64_000), dueOn: null }],
    holdsMinor: P(1_380_000), keptMinor: P(300_000), today });
  assert.equal(r.mode, 'balance');
  assert.equal(r.leftMinor, P(1_016_000));
  assert.equal(r.saveMinor, 0);
});

test('an account refilled from other accounts, with a little income, is spent from what it holds', () => {
  // Interest of ~9 mil a month beside ~1,8 millones of refills; this month
  // already spent more than a month's average, refilled again and holds 2,3 M.
  const r = accountRoom({ kind: 'money', months: months(9_000, 1_786_000, 1_500_000), savePct: 20,
    thisMonth: { outMinor: P(1_892_000), sentMinor: 0 },
    payments: [{ kind: 'fixed', name: 'Mercado', amountMinor: P(1_149_000), dueOn: null }],
    holdsMinor: P(2_300_000), keptMinor: 0, today: '2026-12-10' });
  assert.equal(r.mode, 'balance');
  assert.equal(r.leftMinor, P(1_151_000));
  assert.ok(r.perDayMinor > 0);
});

test('a goal never keeps more than the account holds', () => {
  const r = accountRoom({ kind: 'money', months: [], savePct: 20, thisMonth: { outMinor: 0, sentMinor: 0 },
    payments: [], holdsMinor: P(100_000), keptMinor: P(900_000), today });
  assert.equal(r.keptMinor, P(100_000));
  assert.equal(r.leftMinor, 0);
});

const card = (all, availableMinor, extra = {}) => accountRoom({
  kind: 'card', months: [], savePct: 20, thisMonth: { outMinor: 0, sentMinor: 0 }, payments: [],
  holdsMinor: 0, keptMinor: 0, availableMinor, all, today: '2026-12-19', ...extra,
});

test('a card: what every account leaves this month, spread over the days left', () => {
  // 19 Dec: 13 days left. Spent past this card's usual month, but the
  // person's money still leaves 1.3 million: the card says so, not 0.
  const r = card({ leftMinor: P(1_300_000), noIncome: false }, P(12_797_262));
  assert.equal(r.mode, 'card');
  assert.equal(r.daysLeft, 13);
  assert.equal(r.allMinor, P(1_300_000));
  assert.equal(r.capped, false);
  assert.equal(r.leftMinor, P(1_300_000));
  assert.equal(r.perDayMinor, P(100_000));
});

test('a card: never past the credit still available on it', () => {
  const r = card({ leftMinor: P(1_300_000), noIncome: false }, P(260_000));
  assert.equal(r.capped, true);
  assert.equal(r.capMinor, P(260_000));
  assert.equal(r.wantedMinor, P(1_300_000));
  assert.equal(r.leftMinor, P(260_000));
  assert.equal(r.perDayMinor, P(20_000));
});

test('a card past its limit says 0, never a negative credit', () => {
  const r = card({ leftMinor: P(1_300_000), noIncome: false }, P(-50_000));
  assert.equal(r.capped, true);
  assert.equal(r.leftMinor, 0);
  assert.equal(r.perDayMinor, 0);
});

test('a card when the month is already over-spent with all accounts: over, whatever the credit', () => {
  const r = card({ leftMinor: P(-138_000), noIncome: false }, P(12_797_262));
  assert.equal(r.capped, false);
  assert.equal(r.leftMinor, P(-138_000));
  assert.equal(r.perDayMinor, 0);
});

test('a card with no limit on record (or in another currency) has no ceiling', () => {
  const r = card({ leftMinor: P(650_000), noIncome: false }, null);
  assert.equal(r.capMinor, null);
  assert.equal(r.capped, false);
  assert.equal(r.leftMinor, P(650_000));
});

test('a card with no income in the months looked at has no figure', () => {
  const r = card({ leftMinor: P(-400_000), noIncome: true }, P(5_000_000));
  assert.equal(r.noIncome, true);
  assert.equal(r.leftMinor, 0);
  assert.equal(r.perDayMinor, 0);
});

test('an account holding less than the payments usually made from it is short, not over-spent', () => {
  const r = accountRoom({ kind: 'money', months: months(5_000, 1_500_000, 1_400_000), savePct: 20,
    thisMonth: { outMinor: P(1_300_000), sentMinor: 0 },
    payments: [{ kind: 'fixed', name: 'Mercado', amountMinor: P(1_100_000), dueOn: null }],
    holdsMinor: P(300_000), keptMinor: 0, today: '2026-12-30' });
  assert.equal(r.mode, 'balance');
  assert.equal(r.short, true);
  assert.equal(r.leftMinor, P(-800_000));
  assert.equal(r.perDayMinor, 0);
});

test('a salary account that spent past what came in is over-spent, not short', () => {
  const r = accountRoom({ kind: 'money', months: months(3_000_000, 0, 0), savePct: 0,
    thisMonth: { outMinor: P(3_500_000), sentMinor: 0 }, payments: [], holdsMinor: P(1_000_000), keptMinor: 0, today });
  assert.equal(r.mode, 'income');
  assert.ok(r.leftMinor < 0);
  assert.equal(r.short, false);
});

test('an account with no payments to make is never short', () => {
  const r = accountRoom({ kind: 'money', months: months(0, 1_000_000, 0), savePct: 20,
    thisMonth: { outMinor: 0, sentMinor: 0 }, payments: [], holdsMinor: P(200_000), keptMinor: 0, today });
  assert.equal(r.short, false);
  assert.equal(r.leftMinor, P(200_000));
});
