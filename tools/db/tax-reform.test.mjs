// The income-tax simulator under the 2027 reform (src/app/core/tax/law.ts).
//
//   node --import ./tools/db/register-ts.mjs --test tools/db/tax-reform.test.mjs
//
// Every figure here is invented. The law's own figures are those of the Ley
// de Rescate Económico as both plenaries approved it on 2026-12-18 (read in
// the press on 2026-12-19; conciliation pending) and Ley 2381 de 2024.

import test from 'node:test';
import assert from 'node:assert/strict';

import { monthsOfPay, simulate, taxInUvt } from '../../src/app/core/tax/cedula-general.ts';
import { defaultInputs, withDefaults } from '../../src/app/core/tax/defaults.ts';
import {
  RATE_BANDS_CURRENT, RATE_BANDS_REFORM, WITHHOLDING_BANDS, WITHHOLDING_BANDS_REFORM, rateBandsOf,
  underReform, withholdingBandsOf, withReform,
} from '../../src/app/core/tax/law.ts';

const TODAY = new Date(2027, 0, 15);
const pesos = value => Math.round(value * 100);
const near = (a, b, story) => assert.ok(Math.abs(a - b) < 1e-6, `${story}: ${a} against ${b}`);

test('the new table of art. 241: 9% from 720 to 1,090 UVT, then today\'s plus 33.3', () => {
  const t = uvt => taxInUvt(uvt, RATE_BANDS_REFORM);
  near(t(720), 0, 'nothing up to 720');
  near(t(1000), 25.2, '280 UVT at 9%');
  near(t(1090), 33.3, 'the 9% band whole');
  // From 1,090 UVT, exactly today's table plus 33.3 UVT (Jose, 2026-12-14).
  for (const uvt of [1500, 1700, 2770.1, 4100, 8670, 10_000, 20_000, 40_000]) {
    near(t(uvt), taxInUvt(uvt, RATE_BANDS_CURRENT) + 33.3, `today's + 33.3 at ${uvt}`);
  }
});

test('the reform\'s monthly withholding: 9% from 65 to 95 UVT, then today\'s plus 2.7', () => {
  const t = uvt => taxInUvt(uvt, WITHHOLDING_BANDS_REFORM);
  near(t(65), 0, 'nothing up to 65');
  near(t(80), 1.35, '15 UVT at 9%');
  near(t(95), 2.7, 'the 9% band whole');
  for (const uvt of [100, 150, 202.5, 360, 640, 945, 2300, 3000]) {
    near(t(uvt), taxInUvt(uvt, WITHHOLDING_BANDS) + 2.7, `today's + 2.7 at ${uvt}`);
  }
  assert.equal(withholdingBandsOf({ year: 2027 }), WITHHOLDING_BANDS_REFORM);
  assert.equal(withholdingBandsOf({ year: 2027, reform: false }), WITHHOLDING_BANDS);
  assert.equal(withholdingBandsOf({ year: 2026 }), WITHHOLDING_BANDS);
});

test('only 2027 on is under the reform, and it can be turned off', () => {
  assert.equal(underReform({ year: 2026 }), false);
  assert.equal(underReform({ year: 2026, reform: true }), false, 'never before 2027');
  assert.equal(underReform({ year: 2027 }), true);
  assert.equal(underReform({ year: 2027, reform: false }), false);
  assert.equal(rateBandsOf({ year: 2026 }), RATE_BANDS_CURRENT);
  assert.equal(rateBandsOf({ year: 2028 }), RATE_BANDS_REFORM);
});

test('2026 is worked out exactly as before', () => {
  const inputs = { ...defaultInputs(2026, new Date(2026, 8, 11)), monthlySalaryMinor: pesos(15_000_000), dependents: 2 };
  assert.equal(inputs.labourExemptCapUvt, 790);
  assert.equal(inputs.globalCapUvt, 1340);
  assert.equal(inputs.dependentUvt, 72);
  const result = simulate(inputs);
  // 4% health on the whole salary, 1% solidarity from 4 minimum wages.
  assert.equal(result.healthMinor, pesos(15_000_000 * 0.04 * 12));
  assert.equal(result.solidarityMinor, pesos(15_000_000 * 0.01 * 12));
});

test('2027 starts with the reform\'s caps: 630, 1,180, and 36 UVT per dependent outside the cap', () => {
  const inputs = defaultInputs(2027, TODAY);
  assert.equal(inputs.labourExemptCapUvt, 630);
  assert.equal(inputs.globalCapUvt, 1180);
  assert.equal(inputs.dependentUvt, 36);
  const result = simulate({ ...inputs, monthlySalaryMinor: pesos(10_000_000), dependents: 3 });
  assert.equal(result.dependentsMinor, 3 * 36 * inputs.uvtMinor, 'outside the cap, as today');
  assert.equal(result.dependentsInCapMinor, 0, 'nothing inside it');
  assert.ok(result.dependentDeductionMinor > 0, 'the 10% of art. 387 stays');
});

test('turning the reform off brings back today\'s caps, and a typed cap stays', () => {
  const on = defaultInputs(2027, TODAY);
  const off = withReform(on, false);
  assert.equal(off.reform, false);
  assert.deepEqual([off.labourExemptCapUvt, off.globalCapUvt, off.dependentUvt], [790, 1340, 72]);
  const back = withReform(off, true);
  assert.deepEqual([back.labourExemptCapUvt, back.globalCapUvt, back.dependentUvt], [630, 1180, 36]);
  const typed = withReform({ ...on, globalCapUvt: 1500 }, false);
  assert.equal(typed.globalCapUvt, 1500);
});

test('a 2027 simulation saved before the reform moves its caps', () => {
  const stored = { monthlySalaryMinor: pesos(9_000_000), labourExemptCapUvt: 790, globalCapUvt: 1340, dependentUvt: 72 };
  const opened = withDefaults(2027, stored);
  assert.deepEqual([opened.labourExemptCapUvt, opened.globalCapUvt, opened.dependentUvt], [630, 1180, 36]);
  const old2026 = withDefaults(2026, stored);
  assert.deepEqual([old2026.labourExemptCapUvt, old2026.globalCapUvt, old2026.dependentUvt], [790, 1340, 72]);
  const chosenOff = withDefaults(2027, { ...stored, reform: false });
  assert.deepEqual([chosenOff.labourExemptCapUvt, chosenOff.globalCapUvt], [790, 1340]);
});

test('health by steps of the IBC: an employee 4% to 6.5%, someone independent 12.5% to 14%', () => {
  const wage = pesos(1_000_000);
  const base = { ...defaultInputs(2027, TODAY), minimumWageMinor: wage };
  const rateAt = (employment, wages) => {
    const share = employment === 'independent' ? 0.4 : 1;
    const inputs = { ...base, employment, monthlySalaryMinor: Math.round(wage * wages / share) };
    return monthsOfPay(inputs)[0].healthRateScaled;
  };
  assert.equal(rateAt('ordinary', 2), 40_000, 'up to 3 minimum wages, 4%');
  assert.equal(rateAt('ordinary', 3), 40_000, '3 itself is still 4%');
  assert.equal(rateAt('ordinary', 3.5), 45_000);
  assert.equal(rateAt('ordinary', 4), 45_000);
  assert.equal(rateAt('ordinary', 4.5), 55_000);
  assert.equal(rateAt('ordinary', 10), 55_000);
  assert.equal(rateAt('ordinary', 12), 60_000);
  assert.equal(rateAt('ordinary', 20), 60_000);
  assert.equal(rateAt('ordinary', 22), 65_000);
  assert.equal(rateAt('integral', 30), 65_000, 'the base stops at 25');
  assert.equal(rateAt('independent', 3), 125_000);
  assert.equal(rateAt('independent', 3.5), 130_000);
  assert.equal(rateAt('independent', 4.5), 135_000);
  assert.equal(rateAt('independent', 10), 135_000);
  assert.equal(rateAt('independent', 12), 140_000);
  assert.equal(rateAt('independent', 22), 140_000);
  // A health rate typed in the box still wins over the steps.
  const typed = { ...base, employment: 'ordinary', monthlySalaryMinor: wage * 8, healthScaled: 40_000 };
  assert.equal(monthsOfPay(typed)[0].healthRateScaled, 40_000);
});

test('the solidarity fund follows Ley 2381 from April 2027', () => {
  const wage = pesos(1_000_000);
  const at = wages => ({
    ...defaultInputs(2027, TODAY), employment: 'ordinary', minimumWageMinor: wage,
    monthlySalaryMinor: wage * wages,
  });
  const rates = wages => monthsOfPay(at(wages)).map(month => month.solidarityRateScaled);
  // January to March: Ley 797 (1% from 4); from April: Ley 2381.
  assert.deepEqual(rates(5).slice(2, 4), [10_000, 15_000]);
  assert.equal(rates(8)[3], 18_000);
  assert.equal(rates(12)[3], 25_000);
  assert.equal(rates(20)[3], 28_000, '19 to 20 inclusive');
  assert.equal(rates(21)[3], 30_000);
  assert.equal(rates(21)[0], 20_000, 'January keeps the old top');
  assert.equal(rates(3)[5], 0, 'nothing under 4');
  // 2028 is Ley 2381 the whole year. Ley 2381 is law, so the bill's switch
  // does not move it: off, April on is still Ley 2381.
  assert.equal(monthsOfPay({ ...at(5), year: 2028 })[0].solidarityRateScaled, 15_000);
  assert.equal(monthsOfPay({ ...at(5), reform: false })[11].solidarityRateScaled, 15_000);
  assert.equal(monthsOfPay({ ...at(5), reform: false })[0].solidarityRateScaled, 10_000);
});

test('the same pay owes more in 2027 under the reform', () => {
  const salary = { employment: 'ordinary', monthlySalaryMinor: pesos(9_000_000), dependents: 1 };
  const reform = simulate({ ...defaultInputs(2027, TODAY), ...salary });
  const today = simulate(withReform({ ...defaultInputs(2027, TODAY), ...salary }, false));
  assert.ok(reform.taxMinor > today.taxMinor, `${reform.taxMinor} > ${today.taxMinor}`);
  assert.ok(reform.healthMinor > today.healthMinor);
});
