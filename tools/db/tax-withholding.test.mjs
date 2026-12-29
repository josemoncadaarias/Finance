// The tax simulator's rules of 2026-12-14 (Jose): cesantías of the year
// before, the 2027 reform as a switch (dependents outside the cap since
// 2026-12-19), and
// payroll withholding worked out month by month (procedimiento 1), the
// prima withheld apart and the cesantías with none (2026-12-16).
//
//   node --import ./tools/db/register-ts.mjs --test tools/db/tax-withholding.test.mjs
//
// Cases A to F are Jose's own, with the figures he worked out by hand: two
// dependents, prepaid health 497.022,40 a month, UVT 55.673, minimum wage
// 1.869.441. Every other figure is invented. The reform's cases (B, C, F)
// moved to the conciliated text (Gaceta del Congreso 2042, 2026-12-20): health
// by its new steps, 40 UVT per dependent outside the cap (art. 52), the new
// fixed sums of art. 241 (art. 48) and the new monthly table (art. 53) -
// worked by hand below; his figures were worked under the first-debate text.

import test from 'node:test';
import assert from 'node:assert/strict';

import { benefitsOf, simulate, withholdingOf } from '../../src/app/core/tax/cedula-general.ts';
import { defaultInputs, minimumWageFor, uvtFor, withDefaults } from '../../src/app/core/tax/defaults.ts';
import { RATE_BANDS_REFORM, withReform } from '../../src/app/core/tax/law.ts';
import { taxSheet, sheetValue, effectiveInput } from '../../src/app/core/tax/tax-workbook.ts';
import { formWithCaps, taxWords } from '../../src/app/core/tax/tax-words.ts';
import { rowApplies } from '../../src/app/core/tax/tax-form.ts';

const TODAY = new Date(2027, 0, 15);
const pesos = value => Math.round(value * 100);

const year2027 = (reform, extra) => withReform({
  ...defaultInputs(2027, TODAY),
  uvtMinor: pesos(55_673), minimumWageMinor: pesos(1_869_441),
  dependents: 2, healthPolicyMinor: pesos(497_022.40 * 12),
  ...extra,
}, reform);
const ordinary = { employment: 'ordinary', monthlySalaryMinor: pesos(19_345_000) };
const withSeverance = { ...ordinary, severanceMinor: pesos(19_345_000), severanceInterestMinor: pesos(2_321_400) };
const integral = { employment: 'integral', monthlySalaryMinor: pesos(22_761_765) };

/**
 * Jose's figures: tax, withholding, and the balance (+ to pay, - in favour).
 * His tax stands. His withholding added the prima to June's and December's
 * pay and the cesantías' interest to January's; the decree says otherwise
 * (2026-12-16, read on normograma.dian.gov.co): procedimiento 1 withholds
 * the legal prima APART from the pay (art. 385 E.T., art. 1.2.4.1.3 DUR 1625;
 * DIAN Oficio 68294 de 2013), and the cesantías and their interest carry no
 * withholding at all (art. 1.2.4.1.11 DUR 1625). So cases A to D withhold
 * less than his hand-worked figures; E, with no prima or cesantías, is his
 * to the peso. Each month is worked out by hand in the tests below.
 *
 * Under the plenaries' text (2026-12-19) the reform's tax moves by the health
 * the salary no longer pays, at the 28% band: B and C 2% (8% -> 6% at 10.35
 * minimum wages) of 19.345.000 x 12 = 4.642.800 more income, 1.299.984 more
 * tax; F 1.5% (7% -> 5.5% at 8.52) of 70% of 22.761.765 x 12 = 2.867.982,
 * 803.035 more. Then the 36 UVT per dependent went outside the cap
 * (2026-12-19, Jose, from both plenaries): 2 x 36 x 55.673 = 4.008.456.
 * In C the 1,180 UVT cap (65.694.140) already bound, so the whole 4.008.456
 * is new deduction: 1.122.368 less tax at 28%. In B and F the rest came to
 * 62.416.690,80, under the cap, so inside it only 731.007 of the dependents
 * had fit; outside, all of it counts: 731.007 more deduction, 204.682 less
 * tax. Withholding (procedimiento 1) does not use them.
 *
 * The conciliated text (2026-12-20) moves three more things. 40 UVT per
 * dependent (art. 52): 2 x 4 x 55.673 = 445.384 more deduction, 124.707,52
 * less tax at 28%. The fixed sums of art. 241 are whole UVT (art. 48: 149 at
 * 1,700, not 149,3): 0,3 x 55.673 = 16.701,90 less in B, C and F. And the
 * monthly table adds 13 UVT at 150 (art. 53), not 12,7: 16.702 more
 * withheld each month (an integral salary withholds 0,3 UVT more each month
 * too). B: 26.088.482,60 - 124.707,52 - 16.701,90 = 25.947.073,18.
 */
const CASES = {
  'A) ordinary, no reform, no cesantías': [year2027(false, { ...ordinary, severanceMinor: 0 }), 21_918_038, 19_263_551, 2_654_487],
  'B) ordinary, reform, no cesantías': [year2027(true, { ...ordinary, severanceMinor: 0 }), 25_947_073, 20_301_833, 5_645_240],
  'C) ordinary with cesantías and interest, reform': [year2027(true, withSeverance), 31_095_979, 20_301_833, 10_794_146],
  'D) ordinary with cesantías and interest, no reform': [year2027(false, withSeverance), 27_066_944, 19_263_551, 7_803_393],
  'E) integral, no reform': [year2027(false, integral), 29_082_267, 29_990_850, -908_583],
  'F) integral, reform': [year2027(true, integral), 33_608_251, 31_192_041, 2_416_210],
};

/** Jose rounds to the peso; the app keeps the cents. */
const toThePeso = (minor, want, what) =>
  assert.ok(Math.abs(minor / 100 - want) <= 1, `${what}: ${minor / 100} against ${want}`);

for (const [story, [inputs, tax, withheld, balance]] of Object.entries(CASES)) {
  test(`Jose's case ${story}`, () => {
    const result = simulate(inputs);
    toThePeso(result.taxMinor, tax, 'tax');
    assert.equal(result.monthlyWithheldMinor, pesos(withheld), 'withholding, the twelve months added');
    toThePeso(result.toPayMinor - result.inFavourMinor, balance, 'balance');
  });

  test(`the spreadsheet works case ${story} out the same, and its switch flips it`, () => {
    const sheet = taxSheet(inputs, TODAY);
    assert.ok(sheet.reformCell, '2027 carries the switch');
    const check = (expected, overrides, what) => {
      const { value } = evaluator(sheet.spec, overrides);
      for (const [key, { ref, format }] of Object.entries(sheet.resultCells)) {
        const want = sheetValue(expected[key], format);
        assert.ok(Math.abs(value(ref) - want) <= (format === 'money' ? 0.05 : 1e-6),
          `${what}: ${key} in ${ref} is ${value(ref)}, the app says ${want}`);
      }
    };
    check(simulate(inputs), new Map(), 'as exported');
    // The switch turned in Excel: the other scenario, caps and health with it.
    const other = withReform(inputs, !(inputs.reform ?? true));
    check(simulate(other), new Map([[sheet.reformCell, other.reform ? 1 : 0]]), 'switch flipped');
  });
}

test('case B month by month: the pay through the table, the prima apart in June and December', () => {
  const [inputs] = CASES['B) ordinary, reform, no cesantías'];
  const months = withholdingOf(inputs);
  // January: health 6% (1.160.700) + pension 4% (773.800) + solidarity 1%
  // (193.450) = 2.127.950; net 17.217.050; dependent 1.781.536 (32 UVT),
  // prepaid 497.022,40, the 25% to 3.665.139,17: 5.943.697,57 off, base
  // 11.273.352,43 = 202,4923 UVT; (202,4923 - 150) x 28% + 13 = 27,6978
  // UVT = 1.542.022 (art. 53). From April the solidarity fund is 1.8%: 1.498.689.
  assert.deepEqual(months.map(month => month.salaryWorkedMinor / 100), [
    1_542_022, 1_542_022, 1_542_022, 1_498_689, 1_498_689, 1_498_689,
    1_498_689, 1_498_689, 1_498_689, 1_498_689, 1_498_689, 1_498_689,
  ], 'June and December withhold on their pay as any month');
  const june = months[5];
  assert.equal(june.primaMinor, pesos(19_345_000 / 2), 'half the prima in June');
  assert.equal(june.incomeMinor, pesos(19_345_000), 'the prima is not added to the pay');
  // The pay's 25% took the whole month's 790/12 UVT (3.665.139,17): the
  // prima's 25% gets nothing. 9.672.500 / 55.673 = 173,738 UVT;
  // (173,738 - 150) x 28% + 13 = 19,6466 UVT.
  assert.equal(june.primaExemptMinor, 0);
  assert.equal(june.primaWorkedMinor, pesos(1_093_783));
  assert.equal(june.withheldMinor, pesos(1_498_689 + 1_093_783));
  assert.equal(months[6].primaMinor, 0);
});

test('case A: the pay used the whole month\'s 25%, so the prima has none left', () => {
  const [inputs] = CASES['A) ordinary, no reform, no cesantías'];
  const june = withholdingOf(inputs)[5];
  assert.equal(june.labourExemptMinor, pesos(3_665_139.17));
  assert.equal(june.primaExemptMinor, 0);
  // 9.672.500 / 55.673 = 173,738 UVT; (173,738 - 150) x 28% + 10 = 16,6466 UVT.
  assert.equal(june.primaWorkedMinor, pesos(926_764));
});

test('the cesantías and their interest are received, and carry no withholding', () => {
  const [inputs] = CASES['C) ordinary with cesantías and interest, reform'];
  const months = withholdingOf(inputs);
  assert.equal(months[0].interestMinor, pesos(2_321_400), 'the interest in January');
  assert.equal(months[1].severanceMinor, pesos(19_345_000), 'the cesantías in February');
  const [noSeverance] = CASES['B) ordinary, reform, no cesantías'];
  assert.deepEqual(months.map(month => month.withheldMinor),
    withholdingOf(noSeverance).map(month => month.withheldMinor), 'the same withholding as without them');
});

test('a month typed from the payslip counts as typed; the rest are worked out', () => {
  const [inputs] = CASES['B) ordinary, reform, no cesantías'];
  const typed = { ...inputs, monthlyWithholdingMinor: [pesos(1_000_000), ...Array(11).fill(null)] };
  assert.equal(simulate(typed).monthlyWithheldMinor, pesos(20_301_833 - 1_542_022 + 1_000_000));
  const sheet = taxSheet(typed, TODAY);
  assert.ok(!sheet.followingCells.includes(sheet.monthCells[0]), 'January is a figure');
  assert.ok(sheet.followingCells.includes(sheet.monthCells[1]), 'February follows the formula');
});

test('cesantías come from LAST year\'s salary, and only after an ordinary year', () => {
  const base = year2027(true, { ...ordinary, previousEmployment: 'ordinary', previousMonthlySalaryMinor: pesos(19_345_000) });
  const benefits = benefitsOf(base);
  assert.equal(benefits.severanceMinor, pesos(19_345_000));
  assert.equal(benefits.severanceInterestMinor, pesos(2_321_400));
  toThePeso(simulate(base).taxMinor, 31_095_979, 'the same as case C, worked out');

  for (const before of ['integral', 'independent', 'none']) {
    const none = benefitsOf({ ...base, previousEmployment: before, severanceMinor: pesos(5_000_000) });
    assert.equal(none.severanceMinor + none.severanceInterestMinor, 0, `after ${before}, nothing - even typed`);
  }
  // Integral this year after an ordinary year: no prima, but the cesantías arrive.
  const changed = benefitsOf(year2027(true, { ...integral, previousEmployment: 'ordinary', previousMonthlySalaryMinor: pesos(15_000_000) }));
  assert.equal(changed.primaMinor, 0);
  assert.equal(changed.severanceMinor, pesos(15_000_000));
  assert.equal(rowApplies('severance', { ...defaultInputs(2027), employment: 'integral', previousEmployment: 'ordinary' }), true);
  assert.equal(rowApplies('severance', { ...defaultInputs(2027), employment: 'ordinary', previousEmployment: 'none' }), false);
});

test('in the spreadsheet the cesantías follow last year\'s salary', () => {
  const inputs = year2027(true, { ...ordinary, previousEmployment: 'ordinary', previousMonthlySalaryMinor: pesos(10_000_000) });
  const sheet = taxSheet(inputs, TODAY);
  const salary = sheet.inputCells.previousMonthlySalaryMinor.ref;
  const raised = { ...inputs, previousMonthlySalaryMinor: pesos(19_345_000) };
  const { value } = evaluator(sheet.spec, new Map([[salary, 19_345_000]]));
  assert.equal(value(sheet.inputCells.severanceMinor.ref), 19_345_000);
  assert.equal(value(sheet.inputCells.severanceInterestMinor.ref), 2_321_400);
  assert.ok(Math.abs(value(sheet.resultCells.taxMinor.ref) - simulate(raised).taxMinor / 100) < 0.05);
  assert.equal(effectiveInput(inputs, 'previousMonthlySalaryMinor'), pesos(10_000_000));
});

test('under the reform 40 UVT per dependent, outside the cap (art. 52)', () => {
  const [on] = CASES['B) ordinary, reform, no cesantías'];
  const result = simulate(on);
  assert.equal(on.dependentUvt, 40);
  assert.equal(result.dependentsMinor, 2 * 40 * pesos(55_673), 'outside the cap, as today');
  assert.equal(result.dependentsInCapMinor, 0, 'nothing inside it');
  const [off] = CASES['A) ordinary, no reform, no cesantías'];
  assert.equal(simulate(off).dependentsInCapMinor, 0);
  assert.equal(simulate(off).dependentsMinor, 2 * 72 * pesos(55_673));
});

test('the reform\'s table: 9% from 720 to 1,090 UVT, then the law\'s own fixed sums (art. 48)', () => {
  assert.deepEqual(RATE_BANDS_REFORM.map(band => [band.fromUvt, band.rateScaled / 10_000, band.plusUvt]), [
    [0, 0, 0], [720, 9, 0], [1090, 19, 33], [1700, 28, 149], [4100, 33, 821],
    [8670, 35, 2329], [18970, 37, 5934], [31000, 39, 10385],
  ]);
});

test('the form says the caps it really uses', () => {
  const form = inputs => formWithCaps(taxWords('es').form, inputs);
  const capped = inputs => form(inputs).find(section => section.id === 'capped');
  assert.equal(capped(defaultInputs(2027, TODAY)).subtitle, 'Con límite del 40% o 1.180 UVT · Casillas 35 a 41');
  assert.equal(capped(withReform(defaultInputs(2027, TODAY), false)).subtitle, 'Con límite del 40% o 1.340 UVT · Casillas 35 a 41');
  const exempt = capped(defaultInputs(2027, TODAY)).rows.find(row => row.key === 'labourExemptMinor');
  assert.match(exempt.hint, /630 UVT/);
  for (const section of form(defaultInputs(2027, TODAY))) {
    assert.ok(!JSON.stringify(section).includes('{globalCap}'), `${section.id} has no placeholder left`);
  }
});

test('2027: UVT 55.673 (Resolución DIAN 000045) and minimum wage 1.927.746 (Decreto 1985), both official', () => {
  const inputs = defaultInputs(2027, TODAY);
  assert.equal(inputs.uvtMinor, pesos(55_673));
  assert.equal(inputs.minimumWageMinor, pesos(1_927_746));
  assert.equal(minimumWageFor(2027).standing, 'official');
  assert.equal(minimumWageFor(2027).source, 'Decreto 1985 de 2026');
  assert.equal(uvtFor(2027).standing, 'official');
  assert.equal(uvtFor(2027).source, 'Resolución DIAN 000045 de 2026');
  // A 2027 simulation saved with the scenario the app suggested before moves
  // to the agreed figure, once; a typed one stays.
  assert.equal(withDefaults(2027, { minimumWageMinor: pesos(1_869_441) }).minimumWageMinor, pesos(1_927_746));
  assert.equal(withDefaults(2027, { minimumWageMinor: pesos(1_900_000) }).minimumWageMinor, pesos(1_900_000));
  const current = { ...defaultInputs(2027, TODAY), minimumWageMinor: pesos(1_869_441) };
  assert.equal(withDefaults(2027, current).minimumWageMinor, pesos(1_869_441), 'typed after the update, it stays');
});

test('a saved simulation keeps a typed withholding; twelve zeros become the app\'s figure', () => {
  const typed = withDefaults(2026, { monthlyWithholdingMinor: [pesos(100), 0, 0] });
  assert.deepEqual(typed.monthlyWithholdingMinor.slice(0, 4), [pesos(100), 0, 0, null]);
  const never = withDefaults(2026, { monthlyWithholdingMinor: Array(12).fill(0) });
  assert.ok(never.monthlyWithholdingMinor.every(month => month === null));
  // A 2027 simulation saved under an earlier text of the reform (0, or the
  // first debate's 72, or the plenaries' 36) gets the conciliated 40, once.
  assert.equal(withDefaults(2027, { reform: true, dependentUvt: 0 }).dependentUvt, 40);
  assert.equal(withDefaults(2027, { reform: true, dependentUvt: 72 }).dependentUvt, 40);
  assert.equal(withDefaults(2027, { reform: true, dependentUvt: 36 }).dependentUvt, 40);
  assert.equal(withDefaults(2027, { reform: true, dependentUvt: 50 }).dependentUvt, 50, 'a typed figure stays');
  assert.equal(withDefaults(2027, { reform: false, dependentUvt: 0 }).dependentUvt, 0, 'off, a 0 was typed');
  const today = { ...defaultInputs(2027, TODAY), reform: true, dependentUvt: 72 };
  assert.equal(withDefaults(2027, today).dependentUvt, 72, 'typed under today\'s text, it stays');
});

test('on a 2027 sheet only what a person types is unlocked, formulas only where they follow something', async () => {
  const { TAX_SHEET_STYLES } = await import('../../src/app/core/tax/tax-workbook.ts');
  const [inputs] = CASES['C) ordinary with cesantías and interest, reform'];
  const sheet = taxSheet({ ...inputs, severanceMinor: undefined, severanceInterestMinor: undefined,
    previousEmployment: 'ordinary' }, TODAY);
  const open = new Set([
    ...Object.values(sheet.inputCells).map(cell => cell.ref), ...sheet.monthCells, ...sheet.extraCells,
    ...sheet.salaryMonthCells, sheet.reformCell,
  ]);
  const following = new Set(sheet.followingCells);
  for (const ref of ['severanceMinor', 'severanceInterestMinor', 'labourExemptCapUvt', 'globalCapUvt', 'dependentUvt', 'healthScaled']) {
    assert.ok(following.has(sheet.inputCells[ref].ref), `${ref} follows`);
  }
  for (const cell of sheet.spec.cells) {
    const ref = `${columnName(cell.col)}${cell.row}`;
    const unlocked = TAX_SHEET_STYLES[cell.style]?.unlocked === true;
    assert.equal(unlocked, open.has(ref), `${ref} is ${unlocked ? 'unlocked' : 'locked'}`);
    if (cell.content && 'formula' in cell.content && unlocked) assert.ok(following.has(ref), `${ref} follows something`);
  }
});

// ---------------------------------------------------------------------------
// The evaluator of tax-workbook.test.mjs, for the functions the sheet uses.

function columnName(col) {
  let n = col + 1; let name = '';
  while (n > 0) { const rest = (n - 1) % 26; name = String.fromCharCode(65 + rest) + name; n = Math.floor((n - 1) / 26); }
  return name;
}

function excelRound(value, digits) {
  const factor = 10 ** digits;
  return Math.sign(value) * Math.round(Number((Math.abs(value) * factor).toPrecision(15))) / factor;
}

function evaluator(spec, overrides = new Map()) {
  const cells = new Map(spec.cells.map(cell => [`${columnName(cell.col)}${cell.row}`, cell]));
  const memo = new Map();
  const value = ref => {
    if (overrides.has(ref)) return overrides.get(ref);
    if (memo.has(ref)) return memo.get(ref);
    const content = cells.get(ref)?.content;
    let result = 0;
    if (content && 'number' in content) result = content.number;
    else if (content && 'text' in content) result = content.text;
    else if (content && 'formula' in content) result = evaluate(content.formula);
    memo.set(ref, result);
    return result;
  };
  const range = (from, to) => {
    const [, col, first] = from.match(/^([A-Z]+)(\d+)$/);
    const [, , last] = to.match(/^([A-Z]+)(\d+)$/);
    const values = [];
    for (let row = Number(first); row <= Number(last); row++) values.push(value(`${col}${row}`));
    return values;
  };
  const call = (name, args) => {
    const flat = args.flat();
    switch (name) {
      case 'IF': return args[0] ? args[1] : args[2];
      case 'MIN': return Math.min(...flat);
      case 'MAX': return Math.max(...flat);
      case 'SUM': return flat.reduce((sum, one) => sum + one, 0);
      case 'ROUND': return excelRound(args[0], args[1]);
      case 'HYPERLINK': return args[1];
      default: throw new Error(`The evaluator does not know ${name}`);
    }
  };
  function evaluate(source) {
    const pattern = /\s*(?:(\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)|"((?:[^"]|"")*)"|([A-Z]+)\(|([A-Z]+\d+)|(<=|>=|<>|[-+*/(),:<>=]))/y;
    const tokens = [];
    while (pattern.lastIndex < source.length) {
      const match = pattern.exec(source);
      if (!match) break;
      if (match[1] !== undefined) tokens.push({ kind: 'number', value: Number(match[1]) });
      else if (match[2] !== undefined) tokens.push({ kind: 'string', value: match[2] });
      else if (match[3] !== undefined) tokens.push({ kind: 'function', value: match[3] });
      else if (match[4] !== undefined) tokens.push({ kind: 'ref', value: match[4] });
      else tokens.push({ kind: 'op', value: match[5] });
    }
    let at = 0;
    const peek = () => tokens[at];
    const isOp = (...ops) => peek()?.kind === 'op' && ops.includes(peek().value);
    const take = () => tokens[at++];
    const comparison = () => {
      const left = additive();
      if (!isOp('<', '<=', '>', '>=', '=', '<>')) return left;
      const op = take().value; const right = additive();
      return { '<': left < right, '<=': left <= right, '>': left > right, '>=': left >= right, '=': left === right, '<>': left !== right }[op];
    };
    const additive = () => {
      let result = term();
      while (isOp('+', '-')) { const op = take().value; const right = term(); result = op === '+' ? result + right : result - right; }
      return result;
    };
    const term = () => {
      let result = unary();
      while (isOp('*', '/')) { const op = take().value; const right = unary(); result = op === '*' ? result * right : result / right; }
      return result;
    };
    const unary = () => (isOp('-') ? (take(), -unary()) : primary());
    const primary = () => {
      const token = take();
      if (token.kind === 'number' || token.kind === 'string') return token.value;
      if (token.kind === 'ref') return isOp(':') ? (take(), range(token.value, take().value)) : value(token.value);
      if (token.kind === 'function') {
        const args = [];
        if (!isOp(')')) { args.push(comparison()); while (isOp(',')) { take(); args.push(comparison()); } }
        take();
        return call(token.value, args);
      }
      const inner = comparison(); take(); return inner;
    };
    return comparison();
  }
  return { value };
}
