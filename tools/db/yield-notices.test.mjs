// A bank's message that only reports a yield paid in is not offered, and
// does not ring, for an account whose yields the app works out by itself:
// that yield is already on record, and saving the message would count it
// twice (Jose, 2027-01-01). Every bank, account and figure here is invented.
//
//   node --import ./tools/db/register-ts.mjs --test tools/db/yield-notices.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';

import { SEVERAL_ACCOUNTS, readNotices } from '../../src/app/core/notices/notice-proposals.ts';
import { saysYieldPaid } from '../../src/app/core/notices/read-notice.ts';
import { earningForPhone, moldFrom, quietForPhone } from '../../src/app/core/notices/molds.ts';

const AT = Date.parse('2027-01-01T08:00:00');
const P = pesos => Math.round(pesos * 100);
const account = (id, name, extra = {}) => ({ id, name, archived: 0, currency_code: 'COP', type: 'debit', ...extra });
const SMS = 'com.android.messaging|890123';
const sms = (text, extra = {}) => ({ package: 'com.android.messaging', app: 'Mensajes', sender: '890123', title: '890123', text, postedAt: AT, ...extra });

const YIELD_SMS = 'CofreCF: ¡Buenas noticias! Tu bolsillo Principal ha crecido. Recibiste $12.345,67 como abono de rendimientos. Revisa tu app. 01/01/2027';

test('the words of a yield paid in, and nothing else, say a yield was paid', () => {
  assert.equal(saysYieldPaid(YIELD_SMS), true);
  assert.equal(saysYieldPaid('Banco Azul: te abonamos intereses por $1.234,56 en tu cuenta de ahorros'), true);
  assert.equal(saysYieldPaid('Tus rendimientos del dia: recibiste $ 3.210,05'), true);
  assert.equal(saysYieldPaid('You earned interest: $4.10 was credited to your savings'), true);
  // Money in that is no yield.
  assert.equal(saysYieldPaid('CofreCF: Recibiste $300.000,00 de JUAN PEREZ'), false);
  assert.equal(saysYieldPaid('Recibiste tu nomina por $4.500.000'), false);
  // Interest of a debt, paid by the person or charged.
  assert.equal(saysYieldPaid('Recibimos tu abono de intereses por $50.000 a tu credito 1234'), false);
  assert.equal(saysYieldPaid('Se generaron intereses por $12.000 en tu tarjeta *1234'), false);
  assert.equal(saysYieldPaid('Pagaste $80.000 de intereses de tu prestamo'), false);
  // Money out, or an offer.
  assert.equal(saysYieldPaid('Retiraste $100.000 de tus rendimientos'), false);
  assert.equal(saysYieldPaid('Gana rendimientos de hasta 12% EA. Abre tu cuenta ya'), false);
});

test('a yield of an account the app works out is not offered; every other income still is', () => {
  const accounts = [account(1, 'Cofre'), account(2, 'Banco Azul')];
  const assigned = new Map([[SMS, SEVERAL_ACCOUNTS]]);
  const kept = [
    sms(YIELD_SMS),
    sms('CofreCF: Recibiste $300.000,00 de JUAN PEREZ en tu cuenta', { postedAt: AT + 60_000 }),
    sms('CofreCF: Compraste $45.900,00 en TIENDA CENTRAL', { postedAt: AT + 120_000 }),
  ];
  const { fresh } = readNotices(kept, new Set(), [], accounts, [], { assigned, earning: new Set([1]) });
  assert.deepEqual(fresh.map(one => one.proposal.amount_minor).sort((a, b) => a - b), [P(-45900), P(300000)]);
  assert.ok(fresh.every(one => one.proposal.account_id === 1));
});

test('a yield of an account the app does not work out is still offered, to the cent', () => {
  const accounts = [account(1, 'Cofre'), account(2, 'Banco Azul')];
  const assigned = new Map([[SMS, SEVERAL_ACCOUNTS]]);
  // Another account earns, not this one; and with nothing earning at all.
  for (const earning of [new Set([2]), new Set(), undefined]) {
    const { fresh } = readNotices([sms(YIELD_SMS)], new Set(), [], accounts, [], { assigned, earning });
    assert.equal(fresh.length, 1);
    assert.equal(fresh[0].proposal.amount_minor, P(12345.67));
    assert.equal(fresh[0].proposal.account_id, 1);
  }
});

test('a yield whose account is not known is still offered, to be asked', () => {
  const accounts = [account(1, 'Ahorros Norte'), account(2, 'Banco Azul')];
  const { fresh } = readNotices([sms('Recibiste $1.500,25 como abono de rendimientos')], new Set(), [], accounts, [],
    { assigned: new Map([[SMS, SEVERAL_ACCOUNTS]]), earning: new Set([1, 2]) });
  assert.equal(fresh.length, 1);
  assert.equal(fresh[0].proposal.account_id, null);
});

test('a source tied to an earning account holds back its yields too', () => {
  const accounts = [account(1, 'Ahorros Norte'), account(2, 'Banco Azul')];
  const app = { package: 'com.norte.app', app: 'Norte', title: 'Norte', postedAt: AT };
  const { fresh } = readNotices([
    { ...app, text: 'Te abonamos intereses por $ 8.765,43 en tu cuenta' },
    { ...app, text: 'Recibiste $ 50.000 de ANA GOMEZ', postedAt: AT + 60_000 },
  ], new Set(), [], accounts, [], { assigned: new Map([['com.norte.app', 1]]), earning: new Set([1]) });
  assert.deepEqual(fresh.map(one => one.proposal.amount_minor), [P(50000)]);
});

test('a yield the person saved before keeps being offered', () => {
  const accounts = [account(1, 'Cofre')];
  const mold = moldFrom({ source: SMS, text: YIELD_SMS.replace('12.345,67', '11.111,11'), amountMinor: P(11111.11),
    merchant: null, accountId: 1, categoryId: null, at: AT - 86_400_000 * 31 });
  assert.ok(mold);
  const { fresh } = readNotices([sms(YIELD_SMS)], new Set(), [], accounts, [],
    { molds: [mold], assigned: new Map([[SMS, 1]]), earning: new Set([1]) });
  assert.equal(fresh.length, 1);
  assert.equal(fresh[0].proposal.amount_minor, P(12345.67));
});

test('the phone is told which sources and accounts earn, by the names signedBy reads', () => {
  const accounts = [account(1, 'Cofre'), account(2, 'Banco Azul'), account(3, 'Viejo', { archived: 1 })];
  const assigned = new Map([['com.cofre.app', 1], [SMS, SEVERAL_ACCOUNTS], ['com.azul.app', 2], ['com.viejo.app', 3]]);
  const earning = earningForPhone(assigned, accounts, new Set([1, 3]));
  assert.deepEqual(earning.sources, ['com.cofre.app']);
  assert.deepEqual(earning.accounts, [
    { whole: 'cofre', words: ['cofre'], earns: true },
    { whole: 'bancoazul', words: ['azul'], earns: false },
  ]);
  const handed = JSON.parse(quietForPhone({ notMolds: [], strict: [] }, [], {}, null, -1, earning));
  assert.deepEqual(handed.earning, earning);
  assert.equal(JSON.parse(quietForPhone({ notMolds: [], strict: [] }, [])).earning, undefined);
});
