// The prima de servicios, the cesantías and their interest of an ordinary
// salary in the income-tax simulator (benefitsOf in cedula-general.ts).
//
//   node --import ./tools/db/register-ts.mjs --test tools/db/tax-benefits.test.mjs
//
// Every salary here is invented. The law: CST art. 306 (prima), art. 27
// num. 3 E.T. (cesantías are income when consigned or paid), Ley 52 de 1975
// (12% interest), art. 206 num. 4 and num. 10 E.T. (the exempt shares).

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  benefitsOf, severanceExemptShare, simulate,
} from '../../src/app/core/tax/cedula-general.ts';
import { defaultInputs } from '../../src/app/core/tax/defaults.ts';

const TODAY = new Date(2026, 11, 14);
const pesos = value => Math.round(value * 100);
const UVT_2026 = pesos(52_374);

/** An ordinary salary in 2026, nothing else on the form. */
const ordinary = (overrides = {}) => ({
  ...defaultInputs(2026, TODAY),
  employment: 'ordinary', dependents: 0, monthsWorked: 12,
  monthlySalaryMinor: pesos(5_000_000), minimumWageMinor: pesos(1_750_905),
  ...overrides,
});

test('a year of 5 million a month: worked out by hand', () => {
  const inputs = ordinary();
  const benefits = benefitsOf(inputs);
  assert.equal(benefits.primaMinor, pesos(5_000_000), 'a month of salary, half in June and half in December');
  assert.equal(benefits.severanceMinor, pesos(5_000_000), 'a month of salary, last year\'s, consigned in February');
  assert.equal(benefits.severanceInterestMinor, pesos(600_000), '12% of the cesantías');
  // 5 million is about 95 UVT a month, far under 350: all of it exempt.
  assert.equal(benefits.exemptShareScaled, 1_000_000);
  assert.equal(benefits.exemptMinor, pesos(5_600_000));

  const result = simulate(inputs);
  // Casilla 32: twelve months, the prima, the cesantías and their interest.
  assert.equal(result.grossLabourMinor, pesos(60_000_000 + 5_000_000 + 5_000_000 + 600_000));
  // Contributions only on the monthly salary: 4% and 4% of 60 million, and
  // under 4 minimum wages no solidarity.
  assert.equal(result.contributionsMinor, pesos(4_800_000));
  assert.equal(result.labourNetMinor, pesos(65_800_000));
  assert.equal(result.severanceExemptMinor, pesos(5_600_000));
  // The 25% is worked out without the cesantías already exempt.
  assert.equal(result.labourExemptMinor, pesos(15_050_000));
  assert.equal(result.beforeCapMinor, pesos(5_600_000 + 15_050_000));
});

test('the prima, the cesantías and their interest are no part of the IBC', () => {
  const none = simulate(ordinary({ servicePrimaMinor: 0, severanceMinor: 0, severanceInterestMinor: 0 }));
  const all = simulate(ordinary());
  assert.equal(all.contributionsMinor, none.contributionsMinor);
  assert.equal(all.monthlyBaseMinor, none.monthlyBaseMinor);
  assert.equal(all.grossLabourMinor - none.grossLabourMinor, pesos(10_600_000));
});

test('the exempt share of art. 206 num. 4, step by step', () => {
  const share = uvt => severanceExemptShare(Math.round(uvt * UVT_2026), UVT_2026);
  assert.equal(share(100), 1_000_000);
  assert.equal(share(350), 1_000_000, '350 UVT itself does not exceed 350');
  assert.equal(share(350.01), 900_000);
  assert.equal(share(410), 900_000);
  assert.equal(share(450), 800_000);
  assert.equal(share(500), 600_000);
  assert.equal(share(560), 400_000);
  assert.equal(share(650), 200_000);
  assert.equal(share(650.01), 0, 'above 650 UVT nothing is exempt');
});

test('a salary of 25 million: 60% of the cesantías exempt, on the whole amount', () => {
  // 25 million is about 477 UVT a month: the step from 470 to 530.
  const result = simulate(ordinary({ monthlySalaryMinor: pesos(25_000_000) }));
  assert.equal(result.severanceExemptScaled, 600_000);
  assert.equal(result.severanceExemptMinor, pesos((25_000_000 + 3_000_000) * 0.6));
});

test('what is typed wins, and the interest follows the cesantías typed', () => {
  const benefits = benefitsOf(ordinary({ severanceMinor: pesos(4_200_000), servicePrimaMinor: pesos(4_900_000) }));
  assert.equal(benefits.primaMinor, pesos(4_900_000));
  assert.equal(benefits.severanceMinor, pesos(4_200_000));
  assert.equal(benefits.severanceInterestMinor, pesos(504_000));

  const typed = benefitsOf(ordinary({ severanceInterestMinor: pesos(250_000) }));
  assert.equal(typed.severanceInterestMinor, pesos(250_000));

  // A higher average salary typed takes a smaller exempt share.
  const average = benefitsOf(ordinary({ severanceAverageSalaryMinor: pesos(30_000_000) }));
  assert.equal(average.exemptShareScaled, 400_000, '30 million is about 573 UVT');
  assert.equal(average.exemptMinor, pesos(5_600_000 * 0.4));
});

test('the prima follows each semester\'s salary, and leaves the non-salary payments out', () => {
  // Paid 4 million from January to June and 6 million from July: each
  // semester's prima is half its salary, 2 and 3 million.
  const raise = ordinary({
    monthlySalaryMinor: pesos(6_000_000),
    monthlySalaryOverridesMinor: Array.from({ length: 12 }, (_, at) => (at < 6 ? pesos(4_000_000) : null)),
  });
  assert.equal(benefitsOf(raise).primaMinor, pesos(5_000_000));

  // 2 of the 8 million are bonuses agreed as non-salary: no base for the prima
  // nor the cesantías (CST art. 128).
  const bonuses = benefitsOf(ordinary({ monthlySalaryMinor: pesos(8_000_000), nonSalaryMonthlyMinor: pesos(2_000_000) }));
  assert.equal(bonuses.primaMinor, pesos(6_000_000));
  assert.equal(bonuses.severanceMinor, pesos(6_000_000));

  // Started in July: half a year, half a prima.
  const july = ordinary({ monthlySalaryOverridesMinor: [0, 0, 0, 0, 0, 0] });
  assert.equal(benefitsOf(july).primaMinor, pesos(2_500_000));
});

test('an integral salary and someone independent have none of it', () => {
  for (const employment of ['integral', 'independent']) {
    const inputs = ordinary({
      employment, monthlySalaryMinor: pesos(30_000_000),
      servicePrimaMinor: pesos(1_000_000), severanceMinor: pesos(1_000_000),
    });
    const result = simulate(inputs);
    assert.equal(result.severanceExemptMinor, 0, employment);
    assert.equal(benefitsOf(inputs).primaMinor, 0, employment);
    assert.equal(result.grossLabourMinor, pesos(360_000_000), `${employment}: only the twelve months`);
  }
});

test('the cesantías exempt count against the 40% limit', () => {
  // A full cap: what the cesantías take is room the voluntary contributions lose.
  const result = simulate(ordinary({ voluntaryOwnMinor: pesos(40_000_000) }));
  assert.ok(result.beforeCapMinor > result.capMinor);
  assert.equal(result.cappedMinor, result.capMinor);
  // 40 million passes 30% of the year's income (70.6 million): only 21.18 is exempt.
  assert.equal(result.voluntaryExemptMinor, pesos(21_180_000));
  assert.equal(result.beforeCapMinor,
    result.voluntaryExemptMinor + result.severanceExemptMinor + result.labourExemptMinor);
});
