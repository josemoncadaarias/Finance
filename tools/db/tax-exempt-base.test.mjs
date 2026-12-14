// The order the DIAN works the cedula general out in, as the simulator must
// follow it: the 25% of art. 206 num. 10 after the deductions and the other
// exempt income, each item held to its own limit, the dependents of art. 387
// and art. 336 num. 3, and the room left for a voluntary contribution.
//
//   node --import ./tools/db/register-ts.mjs --test tools/db/tax-exempt-base.test.mjs
//
// Sources, read 2026-12-14: the DIAN's instructions for form 210 (AG 2025,
// casillas 35-41, 92 and 139), Decreto 2231 de 2023 and DIAN Concepto 3966
// de 2023. Every salary here is invented; every figure is worked out by hand.

import test from 'node:test';
import assert from 'node:assert/strict';

import { simulate } from '../../src/app/core/tax/cedula-general.ts';
import { defaultInputs } from '../../src/app/core/tax/defaults.ts';

const TODAY = new Date(2026, 11, 14);
const pesos = value => Math.round(value * 100);
const UVT = pesos(52_374);

/** 2026, nothing typed but what each case says; no prima nor cesantías. */
const year = (overrides = {}) => ({
  ...defaultInputs(2026, TODAY),
  employment: 'ordinary', dependents: 0, monthsWorked: 12,
  monthlySalaryMinor: pesos(10_000_000), minimumWageMinor: pesos(1_750_905),
  servicePrimaMinor: 0, severanceMinor: 0, severanceInterestMinor: 0,
  ...overrides,
});

test('the 25% is worked out after the deductions, as art. 206 num. 10 says', () => {
  const result = simulate(year({
    dependents: 1, housingInterestMinor: pesos(4_000_000), healthPolicyMinor: pesos(2_000_000),
  }));
  // 120 million a year. Health 4%, pension 4% and solidarity 1% (5.7 minimum
  // wages) of 10 million: 900,000 a month, 10.8 million a year.
  assert.equal(result.grossLabourMinor, pesos(120_000_000));
  assert.equal(result.contributionsMinor, pesos(10_800_000));
  assert.equal(result.labourNetMinor, pesos(109_200_000));
  // The 10% for a dependent: 12 million, under its 384 UVT.
  assert.equal(result.dependentDeductionMinor, pesos(12_000_000));
  // Base: 109.2 - 4 (housing) - 2 (health) - 12 (dependent) = 91.2 million.
  assert.equal(result.labourExemptBaseMinor, pesos(91_200_000));
  assert.equal(result.labourExemptMinor, pesos(22_800_000));
  // 4 + 2 + 12 + 22.8 = 40.8, under the cap (40% of 109.2 = 43.68).
  assert.equal(result.beforeCapMinor, pesos(40_800_000));
  assert.equal(result.cappedMinor, pesos(40_800_000));
  // 72 UVT for the dependent, outside the cap.
  assert.equal(result.dependentsMinor, 72 * UVT);
  assert.equal(result.taxableMinor, pesos(109_200_000 - 40_800_000) - 72 * UVT);
});

test('the cesantías get no 25%, the exempt part of their interest is taken off as exempt income', () => {
  // 5 million a month: 2.9 million cesantías and 348,000 interest, all exempt
  // (under 350 UVT). Base = net - 2.9 - 0.348.
  const result = simulate(year({
    monthlySalaryMinor: pesos(5_000_000),
    severanceMinor: pesos(2_900_000), severanceInterestMinor: pesos(348_000),
  }));
  assert.equal(result.severanceExemptMinor, pesos(3_248_000));
  assert.equal(result.labourExemptBaseMinor, result.labourNetMinor - pesos(3_248_000));
  // With the cesantías only half exempt (an average past 530 UVT), the whole
  // of them still leaves the base, and only the exempt half of the interest.
  const half = simulate(year({
    monthlySalaryMinor: pesos(5_000_000), severanceAverageSalaryMinor: pesos(30_000_000),
    severanceMinor: pesos(2_000_000), severanceInterestMinor: pesos(240_000),
  }));
  assert.equal(half.severanceExemptScaled, 400_000);
  assert.equal(half.severanceExemptMinor, pesos(896_000));
  assert.equal(half.labourExemptBaseMinor, half.labourNetMinor - pesos(2_000_000 + 96_000));
});

test('housing interest and voluntary contributions are held to their own limits', () => {
  const result = simulate(year({ housingInterestMinor: pesos(70_000_000), voluntaryOwnMinor: pesos(50_000_000) }));
  // Art. 119: 1,200 UVT a year.
  assert.equal(result.housingDeductionMinor, 1200 * UVT);
  // Arts. 126-1 and 126-4: 30% of 120 million.
  assert.equal(result.voluntaryCeilingMinor, pesos(36_000_000));
  assert.equal(result.voluntaryExemptMinor, pesos(36_000_000));
  assert.equal(result.voluntaryMinor, pesos(50_000_000), 'what was put in stays on its own row');
});

test('without an employment contract, a dependent gives the 10% or the 72 UVT, never both', () => {
  // Independent, 10 million a month: contributions on 40% (4 million) at
  // 12.5% + 16% = 1.14 million a month, 13.68 a year; net 106.32 million.
  // Two dependents. With the 10% for one and 72 UVT for the other:
  //   base 106.32 - 12 = 94.32, 25% = 23.58; capped 12 + 23.58 = 35.58;
  //   plus 72 UVT once: 39,350,928.
  // With 72 UVT for both: 25% of 106.32 = 26.58; plus 144 UVT: 34,121,856.
  const result = simulate(year({ employment: 'independent', dependents: 2 }));
  assert.equal(result.labourNetMinor, pesos(106_320_000));
  assert.equal(result.dependentDeductionMinor, pesos(12_000_000));
  assert.equal(result.labourExemptMinor, pesos(23_580_000));
  assert.equal(result.cappedMinor, pesos(35_580_000));
  assert.equal(result.dependentsMinor, 72 * UVT, 'only the dependent the 10% did not use');
  // An employee takes both for the same dependents.
  const employee = simulate(year({ dependents: 2 }));
  assert.equal(employee.dependentDeductionMinor, pesos(12_000_000));
  assert.equal(employee.dependentsMinor, 144 * UVT);
});

test('the 72 UVT never pass the renta liquida ordinaria of the labour columns', () => {
  const result = simulate(year({ monthlySalaryMinor: pesos(1_750_905), dependents: 4 }));
  const ordinary = result.labourNetMinor + result.feeNetMinor - result.cappedMinor;
  assert.ok(ordinary < 4 * 72 * UVT);
  assert.equal(result.dependentsMinor, ordinary);
});

test('fees with no costs claimed take the 25% too; with costs they do not', () => {
  const fees = { monthlySalaryMinor: 0, monthsWorked: 0, feeIncomeMinor: pesos(50_000_000) };
  assert.equal(simulate(year(fees)).labourExemptMinor, pesos(12_500_000));
  assert.equal(simulate(year({ ...fees, feeCostsMinor: pesos(1_000_000) })).labourExemptMinor, 0);
});

test('the room left is the voluntary contribution that fills the cap exactly', () => {
  // A salary whose 25% stays under its 790 UVT, so each peso of voluntary
  // contribution takes a quarter peso off the 25%.
  const base = year({ dependents: 1, housingInterestMinor: pesos(4_000_000), healthPolicyMinor: pesos(2_000_000) });
  const room = simulate(base).roomMinor;
  // Cap 43.68 - (4 + 2 + 12) = 25.68 = v + 25% of (91.2 - v) = 22.8 + 0.75 v
  // -> v = 2.88 / 0.75 = 3.84 million (not the 2.88 the cap seems to leave).
  assert.equal(room, pesos(3_840_000));
  const filled = simulate({ ...base, voluntaryOwnMinor: room });
  assert.equal(filled.beforeCapMinor, filled.capMinor);
  const past = simulate({ ...base, voluntaryOwnMinor: room + pesos(100_000) });
  assert.ok(past.beforeCapMinor > past.capMinor);
});
