// The payslip (colilla) of each month in the income-tax simulator
// (`payslipOf`, `usualPayslipOf` in cedula-general.ts): what reaches the
// account each month, before the year's average (Jose, 2026-12-24).
//
//   node --import ./tools/db/register-ts.mjs --test tools/db/tax-payslip.test.mjs
//
// Every salary here is invented.

import test from 'node:test';
import assert from 'node:assert/strict';

import { freeOfMonth, payslipOf, simulate, usualPayslipOf } from '../../src/app/core/tax/cedula-general.ts';
import { defaultInputs } from '../../src/app/core/tax/defaults.ts';

const TODAY = new Date(2026, 11, 24);
const pesos = value => Math.round(value * 100);

/** An ordinary salary in 2026, nothing else on the form. */
const ordinary = (overrides = {}) => ({
  ...defaultInputs(2026, TODAY),
  employment: 'ordinary', dependents: 0, monthsWorked: 12,
  monthlySalaryMinor: pesos(5_000_000), minimumWageMinor: pesos(1_750_905),
  ...overrides,
});

const sum = list => list.reduce((total, one) => total + one, 0);

test('5 million a month, worked out by hand: a usual month, the primas and January', () => {
  const months = payslipOf(ordinary());
  assert.equal(months.length, 12);
  // 4% health and 4% pension of 5 million; about 95 UVT, so no withholding.
  for (const month of months) {
    assert.equal(month.contributionsMinor, pesos(400_000));
    assert.equal(month.withheldMinor, 0);
  }
  // A usual month: 5 million less 400,000.
  assert.equal(months[2].netMinor, pesos(4_600_000));
  // The prima, a month of salary, half in June and half in December.
  assert.equal(months[5].primaMinor, pesos(2_500_000));
  assert.equal(months[5].netMinor, pesos(7_100_000));
  assert.equal(months[11].netMinor, pesos(7_100_000));
  // January brings the interest on last year's cesantías (12% of a month).
  assert.equal(months[0].interestMinor, pesos(600_000));
  assert.equal(months[0].netMinor, pesos(5_200_000));
  // February: the cesantías go to the fund, never to the payslip.
  assert.equal(months[1].netMinor, pesos(4_600_000));

  const usual = usualPayslipOf(months);
  assert.deepEqual(usual, { netMinor: pesos(4_600_000), month: 1, count: 9 });
});

test('the twelve payslips average to what is left from the salary', () => {
  const cases = [
    ordinary(),
    ordinary({ monthlySalaryMinor: pesos(25_000_000), dependents: 2, healthPolicyMinor: pesos(6_000_000),
      voluntaryPayrollMinor: pesos(12_000_000), otherLabourIncomeMinor: pesos(3_600_000) }),
    ordinary({ employment: 'integral', monthlySalaryMinor: pesos(30_000_000), previousEmployment: 'integral' }),
    ordinary({ monthlySalaryMinor: pesos(9_000_000), monthlySalaryOverridesMinor:
      [null, null, null, null, null, null, null, null, null, pesos(40_000_000), null, null] }),
  ];
  for (const inputs of cases) {
    const months = payslipOf(inputs);
    const result = simulate(inputs);
    const average = sum(months.map(month => month.netMinor)) / 12;
    assert.ok(Math.abs(average - result.payrollLeftPerMonthMinor) <= 100,
      `${inputs.employment} ${inputs.monthlySalaryMinor}: ${average} against ${result.payrollLeftPerMonthMinor}`);
    // The withholding of the twelve payslips is the year's payroll withholding.
    assert.equal(sum(months.map(month => month.withheldMinor)), result.monthlyWithheldMinor);
  }
});

test('an integral salary has no prima on its payslip', () => {
  const months = payslipOf(ordinary({ employment: 'integral', monthlySalaryMinor: pesos(30_000_000), previousEmployment: 'integral' }));
  assert.ok(months.every(month => month.primaMinor === 0 && month.interestMinor === 0));
  const usual = usualPayslipOf(months);
  assert.equal(usual.count, 12);
});

test('a payslip typed for a month carries its withholding; months not worked pay nothing', () => {
  const inputs = ordinary({
    monthlySalaryMinor: pesos(12_000_000), monthsWorked: 10,
    healthPolicyMinor: pesos(5_000_000),
    monthlyWithholdingMinor: [null, null, pesos(777_000), null, null, null, null, null, null, null, null, null],
  });
  const months = payslipOf(inputs);
  assert.equal(months[2].withheldMinor, pesos(777_000));
  assert.equal(months[10].netMinor, 0);
  // December pays no salary, but the second half of the prima is still paid.
  assert.equal(months[11].payMinor, 0);
  assert.ok(months[11].primaMinor > 0);
  assert.equal(months[11].netMinor, months[11].primaMinor - months[11].withheldMinor);
  // Prepaid health spread over the ten months worked, not twelve.
  assert.equal(months[3].healthPolicyMinor, pesos(500_000));
  assert.equal(months[10].healthPolicyMinor, 0);
  // The month typed apart is not the usual one: nine of the rest share theirs
  // less January (interest) and June (prima): seven.
  const usual = usualPayslipOf(months);
  assert.equal(usual.count, 7);
  assert.notEqual(usual.month, 2);
});

test('an independent has no payslip, and nothing worked has no usual month', () => {
  assert.deepEqual(payslipOf(ordinary({ employment: 'independent' })), []);
  assert.equal(usualPayslipOf([]), null);
  assert.equal(usualPayslipOf(payslipOf(ordinary({ monthlySalaryMinor: 0 }))), null);
});

test('in 2027 the solidarity step of April splits the year: the usual month is the most common one', () => {
  const inputs = { ...ordinary({ monthlySalaryMinor: pesos(10_000_000) }), ...{ year: 2027 } };
  const months = payslipOf({ ...defaultInputs(2027, TODAY), employment: 'ordinary', dependents: 0, monthsWorked: 12,
    monthlySalaryMinor: inputs.monthlySalaryMinor });
  const usual = usualPayslipOf(months);
  // Whatever the steps, the usual month is never a month with the prima or the interest.
  assert.ok(![0, 5, 11].includes(usual.month));
  const shared = months.filter((month, at) => ![0, 5, 11].includes(at) && month.netMinor === usual.netMinor).length;
  assert.equal(shared, usual.count);
  for (const month of months) {
    if (month.primaMinor || month.interestMinor) continue;
    assert.ok(months.filter(other => !other.primaMinor && !other.interestMinor && other.netMinor === month.netMinor).length <= usual.count);
  }
});

test('what is left free each month: the payslip less one\'s own payments, averaging to the year\'s', () => {
  const inputs = ordinary({
    monthlySalaryMinor: pesos(9_000_000), voluntaryOwnMinor: pesos(6_000_000),
    housingInterestMinor: pesos(2_400_000), feeIncomeMinor: pesos(12_000_000),
    extraWithholdingMinor: [pesos(1_200_000), 0, 0, 0],
  });
  const result = simulate(inputs);
  const months = payslipOf(inputs);
  const free = months.map(slip => freeOfMonth(slip, result));
  // By hand on a usual month: what reaches the account, plus a twelfth of the
  // fees less their withholding, less a twelfth of each own payment and the saving.
  const march = free[2];
  assert.equal(march.otherMinor, pesos(1_000_000 - 100_000));
  assert.equal(march.voluntaryOwnMinor, pesos(500_000));
  assert.equal(march.housingMinor, pesos(200_000));
  assert.equal(march.saveMinor, result.savePerMonthMinor);
  assert.equal(march.freeMinor, months[2].netMinor + pesos(900_000) - pesos(700_000) - result.savePerMonthMinor);
  // June keeps the prima: it is the payslip that changes, not the payments.
  assert.equal(free[5].freeMinor - march.freeMinor, months[5].netMinor - months[2].netMinor);
  const average = sum(free.map(month => month.freeMinor)) / 12;
  assert.ok(Math.abs(average - result.leftPerMonthMinor) <= 100, `${average} against ${result.leftPerMonthMinor}`);
});
