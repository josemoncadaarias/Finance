// A spending limit's phone notification (core/limits/limit-notice.ts): its
// words with the peso sign and no ",00", the bar, and where a tap goes.
//
//   node --import ./tools/db/register-ts.mjs --test tools/db/limit-notice.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';

import { SPANISH } from '../../src/app/core/i18n/translations.ts';
import {
  LIMIT_NOTICE_KIND, closeNotice, noticeMoney, noticeRoute, passedNotice, progressBar, totalNotice,
} from '../../src/app/core/limits/limit-notice.ts';

// The app's own Spanish, filled as the service fills it (".one" when count is 1).
const t = (key, values = {}) => {
  const phrase = (values.count === 1 && SPANISH[`${key}.one`]) || SPANISH[key];
  assert.ok(phrase, `missing phrase ${key}`);
  return phrase.replace(/\{(\w+)\}/g, (whole, name) => (name in values ? String(values[name]) : whole));
};
const nbsp = text => text.replace(/\u00a0/g, ' ');

const invented = over => ({
  id: 7, name: 'Comida', spentMinor: 80_000_000, amountMinor: 100_000_000,
  remainingMinor: 20_000_000, overMinor: 0, percent: 80, daysLeft: 3, ...over,
});

test('money in a notice: the peso sign, whole pesos, no ",00"', () => {
  assert.equal(nbsp(noticeMoney(29_350_600)), '$ 293.506');
  assert.doesNotMatch(noticeMoney(29_350_600), /,00$/);
});

test('the bar has ten dots, one per whole 10 %, and stops full past the limit', () => {
  assert.equal(progressBar(80), '●●●●●●●●○○  80 %');
  assert.equal(progressBar(0), '○○○○○○○○○○  0 %');
  assert.equal(progressBar(87), '●●●●●●●●○○  87 %');
  assert.equal(progressBar(135), '●●●●●●●●●●  135 %');
});

test('at 80 %: left of how much on the folded line; bar, spent and days when opened', () => {
  const n = closeNotice(invented(), t);
  assert.equal(n.title, 'Llevas el 80 % de tu tope de Comida');
  assert.equal(nbsp(n.body), 'Te quedan $ 200.000 de $ 1.000.000 para 3 días');
  assert.equal(nbsp(n.largeBody), '●●●●●●●●○○  80 %\nLlevas $ 800.000 de $ 1.000.000\nTe quedan $ 200.000 para 3 días');
  assert.equal(n.limitId, 7);
  const lastDay = closeNotice(invented({ daysLeft: 1 }), t);
  assert.equal(nbsp(lastDay.body), 'Te quedan $ 200.000 de $ 1.000.000 para hoy');
});

test('past the limit: spent of how much and by how much over', () => {
  const n = passedNotice(invented({ spentMinor: 112_000_000, remainingMinor: 0, overMinor: 12_000_000, percent: 112 }), t);
  assert.equal(n.title, 'Pasaste tu tope de Comida');
  assert.equal(nbsp(n.body), 'Llevas $ 1.120.000 de $ 1.000.000 · $ 120.000 por encima del tope');
  assert.equal(nbsp(n.largeBody), '●●●●●●●●●●  112 %\nLlevas $ 1.120.000 de $ 1.000.000\nTe pasaste por $ 120.000');
});

test('the total opens Presupuestos, a limit opens its own page, anything else is not ours', () => {
  const n = totalNotice({ spentMinor: 330_000_000, amountMinor: 300_000_000, overMinor: 30_000_000, percent: 110, passedCount: 1 }, t);
  assert.equal(n.limitId, null);
  assert.equal(nbsp(n.body), '$ 300.000 por encima de tu tope este mes · 1 tope superado');
  assert.deepEqual(noticeRoute({ kind: LIMIT_NOTICE_KIND, limitId: 7 }), ['/plans', '7']);
  assert.deepEqual(noticeRoute({ kind: LIMIT_NOTICE_KIND, limitId: null }), ['/plans']);
  assert.equal(noticeRoute({ kind: 'cardDue', accountId: 4 }), null);
  assert.equal(noticeRoute(undefined), null);
});
