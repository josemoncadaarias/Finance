/**
 * The simulation as a spreadsheet, laid out like the one it replaced.
 *
 * Jose kept his tax estimate in `Simulador_Tributario_2026.xlsx` before this
 * app existed, and asked for a way back out to that shape: the same colours,
 * the same titles, yellow for what a person types and plain for what works
 * itself out. So this writes that sheet - built from the same form definition
 * the screen renders, so a box added to the screen is a row added here.
 *
 * Every figure the simulation works out is a real formula, carrying the value
 * the app computed alongside it. Changing a yellow box in Excel moves
 * everything that depends on it, exactly as on the screen, and the tests
 * evaluate each formula against the engine to prove they agree - for these
 * inputs and for others. The formulas are built from the engine's own
 * constants and rate table, never from a second copy of the numbers.
 *
 * The sheet is protected without a password: the calculated cells cannot be
 * typed over by accident, and anyone who really means to can unprotect it.
 *
 * Its words come from `tax-words.ts`, in the language the app is read in:
 * Spanish by default, which is exactly the sheet as it always was. Only words
 * change with the language - which rows exist, where they land and every
 * formula are the same in both, and the tests compare the two.
 */

import { formatMoney } from '../database/money';
import { cellRef, writeXlsx, type CellStyle, type SheetCell, type SheetSpec } from '../xlsx/xlsx-writer';
import {
  CONTRIBUTION_CEILING_WAGES, DEPENDENT_DEDUCTION_SHARE_SCALED, E_INVOICE_SHARE_SCALED,
  NON_SALARY_FREE_SHARE_SCALED, SEVERANCE_INTEREST_SCALED,
  EMPLOYMENT_DEFAULTS, HOUSING_INTEREST_CAP_UVT, MAX_DEPENDENTS, RATE_SCALE, SEVERANCE_EXEMPT_STEPS,
  benefitsOf, freeOfMonth, monthOfPay, monthsOfPay, payslipOf, previousEmploymentOf, previousSalaryOf, receivesSeverance, simulate, withholdingOf,
} from './cedula-general';
import {
  CAPS_CURRENT, CAPS_REFORM, HEALTH_EMPLOYEE_REFORM, HEALTH_INDEPENDENT_REFORM, RATE_BANDS_CURRENT,
  RATE_BANDS_REFORM, REFORM_FROM_YEAR, WITHHOLDING_BANDS, WITHHOLDING_BANDS_REFORM, WITHHOLDING_CAPS, capsOf, rateBandsOf,
  DEPENDENTS_INSIDE_CAP_REFORM,
  solidarityOf as solidarityStepsOf, underReform, type WageSteps,
} from './law';
import type { Language } from '../i18n/translations';
import { parametersFor, type Sourced } from './defaults';
import { healthHint, inHandHint, rowApplies, type FieldFormat, type InputKey, type ResultKey, type TaxText } from './tax-form';
import { formWithCaps, sourceIn, taxWords, withGloss } from './tax-words';
import type { TaxInputs, UvtBand } from './types';

export { XLSX_MIME } from '../xlsx/xlsx-writer';

// ---------------------------------------------------------------------------
// The look of the original sheet
// ---------------------------------------------------------------------------

const MONEY = '\\$#,##0.00;[Red]\\-\\$#,##0.00';
const PERCENT = '0.00%';

/** The palette and type of `Simulador_Tributario_2026.xlsx`, read from its styles. */
export const TAX_SHEET_STYLES: Record<string, CellStyle> = {
  title: { font: { bold: true, size: 14, color: 'FFFFFF' }, fill: '1F4E78', align: { vertical: 'center', indent: 1 } },
  subtitle: { font: { italic: true, size: 9, color: '808080' } },
  section: { font: { bold: true, size: 11, color: 'FFFFFF' }, fill: '2E75B6', align: { vertical: 'center', indent: 1 } },
  subsection: { font: { bold: true, size: 10 }, fill: 'D9E1F2' },
  label: { font: { size: 10 } },
  labelBold: { font: { bold: true, size: 10 } },
  hint: { font: { italic: true, size: 9, color: '808080' } },
  box: { font: { italic: true, size: 9, color: '808080' }, align: { horizontal: 'center' } },
  note: { font: { italic: true, size: 9, color: '595959' } },
  info: { font: { size: 9, color: '404040' } },
  link: { font: { size: 9, color: '0563C1', underline: true } },

  // What a person types: yellow, in blue, and the only cells left unlocked.
  legendTyped: { font: { size: 10, color: '0000FF' }, fill: 'FFFFCC', border: true },
  inputMoney: { font: { size: 10, color: '0000FF' }, fill: 'FFFFCC', border: true, numberFormat: MONEY, unlocked: true },
  inputPercent: { font: { size: 10, color: '0000FF' }, fill: 'FFFFCC', border: true, numberFormat: PERCENT, unlocked: true },
  inputUvt: { font: { size: 10, color: '0000FF' }, fill: 'FFFFCC', border: true, numberFormat: '#,##0', unlocked: true },
  inputCount: { font: { size: 10, color: '0000FF' }, fill: 'FFFFCC', border: true, numberFormat: '0', unlocked: true },
  // A month's salary while it is the usual one: a formula following the
  // monthly salary, yellow and open so a figure typed over it makes the
  // month different. In grey, to tell it from a month typed apart.
  inputMoneyFollows: { font: { size: 10, color: '808080' }, fill: 'FFFFCC', border: true, numberFormat: MONEY, unlocked: true },
  inputUvtFollows: { font: { size: 10, color: '808080' }, fill: 'FFFFCC', border: true, numberFormat: '#,##0', unlocked: true },
  inputPercentFollows: { font: { size: 10, color: '808080' }, fill: 'FFFFCC', border: true, numberFormat: PERCENT, unlocked: true },

  // What works itself out: plain, in black.
  legendComputed: { font: { size: 10 }, border: true },
  computedText: { font: { size: 10 }, border: true },
  computedMoney: { font: { size: 10 }, border: true, numberFormat: MONEY },
  computedPercent: { font: { size: 10 }, border: true, numberFormat: PERCENT },
  computedUvt: { font: { size: 10 }, border: true, numberFormat: '#,##0.00' },

  // A total: green, and bold.
  totalMoney: { font: { bold: true, size: 11 }, fill: 'C6E0B4', border: true, numberFormat: MONEY },
  totalPercent: { font: { bold: true, size: 11 }, fill: 'C6E0B4', border: true, numberFormat: PERCENT },
  totalUvt: { font: { bold: true, size: 11 }, fill: 'C6E0B4', border: true, numberFormat: '#,##0.00' },

  bandRate: { font: { size: 10 }, numberFormat: PERCENT },
};

const LABEL = 0;
const VALUE = 1;
const BOX = 2;
const HINT = 4;
/** Beside each month: its health, pension, solidarity and their sum. */
const HEALTH_COL = 5;
const PENSION_COL = 6;
const SOLIDARITY_COL = 7;
const CONTRIB_COL = 8;
/** Beside each month's withholding: the pay's 25% exempt, the prima, its base, the cesantías. */
const EXEMPT_COL = 9;
const PRIMA_COL = 10;
const PRIMA_BASE_COL = 11;
const SEVERANCE_COL = 12;

// ---------------------------------------------------------------------------
// Figures as the sheet holds them
// ---------------------------------------------------------------------------

/** Pesos rather than cents, fractions rather than scaled rates. */
export function sheetValue(value: number, format: FieldFormat): number {
  if (format === 'money') return value / 100;
  if (format === 'percent') return value / RATE_SCALE;
  return value;
}

/** An input as the simulation uses it: an override, or what the kind of work implies. */
export function effectiveInput(inputs: TaxInputs, key: InputKey): number {
  const stored = (inputs as unknown as Record<string, number | undefined>)[key];
  if (stored !== undefined) return stored;
  // The prima, the cesantías and their interest as the app works them out
  // while nobody typed them. On the sheet they are boxes holding that figure.
  if (key === 'servicePrimaMinor') return benefitsOf(inputs).primaMinor;
  if (key === 'severanceMinor') return benefitsOf(inputs).severanceMinor;
  if (key === 'severanceInterestMinor') return benefitsOf(inputs).severanceInterestMinor;
  if (key === 'severanceAverageSalaryMinor') return benefitsOf(inputs).averageSalaryMinor;
  if (key === 'previousMonthlySalaryMinor') return previousSalaryOf(inputs);
  // Under the 2027 reform the usual health rate is the step of the usual
  // month's IBC, so the box shows that one.
  if (key === 'healthScaled') return monthOfPay(inputs, inputs.monthlySalaryMinor).healthRateScaled;
  if (key === 'baseShareScaled' || key === 'pensionScaled') {
    return EMPLOYMENT_DEFAULTS[inputs.employment][key];
  }
  return 0;
}

// ---------------------------------------------------------------------------
// The formulas
// ---------------------------------------------------------------------------

type Ref<K> = (key: K) => string;
interface Ranges {
  months: string;
  extra: string;
  /** The 2027 reform's switch (1 or 0), on a sheet of a year that has it. */
  reform: string | null;
  /** Each month's salary, January first, and the IBC worked out beside it. */
  pay: string[];
  ibc: string[];
  health: string[];
  pension: string[];
  solidarity: string[];
}

/** `ROUND(x, 2)`: the engine rounds every rate applied to the nearest cent. */
const cents = (expression: string) => `ROUND(${expression},2)`;
const rate = (scaled: number) => String(scaled / RATE_SCALE);

/** A progressive table in UVT, as nested IFs over the engine's own bands. */
function bandsFormula(uvt: string, bands: readonly UvtBand[]): string {
  let formula = '0';
  for (const band of bands) {
    formula = `IF(${uvt}>${band.fromUvt},(${uvt}-${band.fromUvt})*${rate(band.rateScaled)}+${band.plusUvt},${formula})`;
  }
  return formula;
}

/**
 * `on` under the 2027 reform and `off` without it: by the sheet's own switch
 * on a year that has one, so changing it in Excel changes everything that
 * depends on it; fixed otherwise.
 */
const byReform = (ranges: Ranges, inputs: TaxInputs, on: string, off: string) =>
  ranges.reform ? `IF(${ranges.reform}=1,${on},${off})` : (underReform(inputs) ? on : off);

/**
 * Where the UVT per dependent go: inside the cap under the reform (while
 * `DEPENDENTS_INSIDE_CAP_REFORM` says so), outside it otherwise.
 */
const byDependentsInside = (ranges: Ranges, inputs: TaxInputs, inside: string, outside: string) =>
  DEPENDENTS_INSIDE_CAP_REFORM ? byReform(ranges, inputs, inside, outside) : outside;

/** The table of art. 241, the reform's or today's. */
function taxInUvtFormula(uvt: string, inputs: TaxInputs, ranges: Ranges): string {
  return byReform(ranges, inputs, bandsFormula(uvt, RATE_BANDS_REFORM), bandsFormula(uvt, RATE_BANDS_CURRENT));
}

/** Steps by minimum wages (solidarity, health under the reform), as nested IFs over the engine's own table. */
function stepsFormula(ratio: string, table: WageSteps): string {
  let formula = rate(table.topScaled);
  for (const step of [...table.steps].reverse()) {
    formula = `IF(${ratio}${step.inclusive ? '<=' : '<'}${step.limit},${rate(step.rateScaled)},${formula})`;
  }
  return formula;
}

/** The reform's health steps for this kind of work, by an IBC: as the engine's `usualHealthRate`. */
function healthStepsFormula(i: Ref<InputKey>, base: string, inputs: TaxInputs): string {
  const steps = inputs.employment === 'independent' ? HEALTH_INDEPENDENT_REFORM : HEALTH_EMPLOYEE_REFORM;
  const wage = i('minimumWageMinor');
  return `IF(${wage}<=0,${rate(steps.steps[0]?.rateScaled ?? steps.topScaled)},`
    + `${stepsFormula(`${base}/${wage}`, steps)})`;
}

/**
 * A month's usual health rate: the rate box, or under the 2027 reform - while
 * no rate was typed in the app - the step of that month's IBC, by the
 * sheet's switch.
 */
function healthOf(i: Ref<InputKey>, base: string, inputs: TaxInputs, ranges: Ranges): string {
  if (inputs.healthScaled !== undefined || inputs.year < REFORM_FROM_YEAR) return i('healthScaled');
  return byReform(ranges, inputs, healthStepsFormula(i, base, inputs), i('healthScaled'));
}

/** The non-salary payments as the engine clamps them: never below 0 nor above the pay. */
const nonSalaryOf = (i: Ref<InputKey>) =>
  `MIN(MAX(${i('nonSalaryMonthlyMinor')},0),MAX(${i('monthlySalaryMinor')},0))`;
/**
 * The IBC of a month paid what `pay` holds, as `contributionBase` works it out:
 * an employee's non-salary payments out, what of them passes 40% back in,
 * then the floor and the ceiling.
 */
function baseFormula(i: Ref<InputKey>, pay: string, inputs: TaxInputs): string {
  const independent = inputs.employment === 'independent';
  // Someone independent has no non-salary row on the sheet, so it is never asked for.
  const nonSalary = independent ? '' : `MIN(MAX(${i('nonSalaryMonthlyMinor')},0),MAX(${pay},0))`;
  const part = independent ? pay : `(${pay}-${nonSalary})`;
  const added = independent ? ''
    : `+MAX(${nonSalary}-${cents(`${pay}*${rate(NON_SALARY_FREE_SHARE_SCALED)}`)},0)`;
  const share = `${cents(`${part}*${i('baseShareScaled')}`)}${added}`;
  const wage = i('minimumWageMinor');
  return `IF(${part}${added}<=0,0,IF(${wage}<=0,${share},`
    + `MIN(MAX(${share},${wage}),${wage}*${CONTRIBUTION_CEILING_WAGES})))`;
}

/** A month's solidarity rate, from its own IBC (month null: the usual month). */
const solidarityOf = (i: Ref<InputKey>, base: string, inputs: TaxInputs, month: number | null) =>
  `IF(${i('minimumWageMinor')}<=0,${i('solidarityScaled')},`
  + `${stepsFormula(`${base}/${i('minimumWageMinor')}`, solidarityStepsOf(inputs, month))})`;

/** Months past twelve, if anyone types more, count at the usual month. */
const pastTwelve = (i: Ref<InputKey>) => `MAX(${i('monthsWorked')}-12,0)`;

/** A contribution of the year: the twelve months beside the salaries, and months past twelve at the usual one. */
const byMonth = (cells: string[], usual: string, i: Ref<InputKey>) =>
  `SUM(${cells[0]}:${cells[cells.length - 1]})+${pastTwelve(i)}*${cents(usual)}`;

/** Whether the sheet carries the prima: an ordinary salary this year. */
const ordinary = (inputs: TaxInputs) => inputs.employment === 'ordinary';
/** Whether it carries the cesantías: an ordinary salary LAST year (art. 27 E.T.). */
const severance = (inputs: TaxInputs) => receivesSeverance(inputs);
/** The cesantías exempt, or nothing where the sheet has no such row. */
const severanceExempt = (o: Ref<ResultKey>, inputs: TaxInputs) =>
  severance(inputs) ? o('severanceExemptMinor') : '0';

/** The 10% of art. 387, only with at least one dependent. */
const tenAvailable = (i: Ref<InputKey>, o: Ref<ResultKey>) =>
  `IF(${i('dependents')}>0,MIN(${cents(`${o('grossLabourMinor')}*${rate(DEPENDENT_DEDUCTION_SHARE_SCALED)}`)},`
  + `${i('dependentMonthlyCapUvt')}*${i('uvtMinor')}*12),0)`;
/** Dependents counted for the 72 UVT, from `less` of them taken off first. */
const counted = (i: Ref<InputKey>, less: string) =>
  `MIN(MAX(${i('dependents')}-${less},0),${MAX_DEPENDENTS})`;

/**
 * What the 25% base loses besides the 10% for a dependent: the cesantías
 * whole, the exempt part of their interest, the voluntary contributions
 * within their limit and the labour column's deductions.
 */
const takenBeforeTen = (i: Ref<InputKey>, o: Ref<ResultKey>, inputs: TaxInputs) =>
  `(${severance(inputs) ? `${i('severanceMinor')}+(${o('severanceExemptMinor')}-${cents(`${i('severanceMinor')}*${o('severanceExemptScaled')}`)})+` : ''}`
  + `${o('voluntaryExemptMinor')}+${o('housingDeductionMinor')}+${o('healthPolicyMinor')}+${i('otherDeductionsMinor')}+${o('gmfDeductionMinor')})`;
/** Fees with no costs claimed join the 25%'s base. */
const feeTakesExempt = (i: Ref<InputKey>, o: Ref<ResultKey>) =>
  `IF(${i('feeCostsMinor')}>0,0,${o('feeNetMinor')})`;

/** The UVT per dependent (72, or 36 under the reform), for `count` of them. */
const perDependent = (i: Ref<InputKey>, count: string) => `${count}*${i('dependentUvt')}*${i('uvtMinor')}`;

/**
 * The engine's `withTen`: one way of taking the dependents, worked out whole.
 * Under the reform the UVT per dependent go inside the cap and nothing outside it.
 */
function withTen(
  i: Ref<InputKey>, o: Ref<ResultKey>, inputs: TaxInputs, ranges: Ranges, ten: string, count: string,
) {
  const base = `(${o('labourNetMinor')}+${feeTakesExempt(i, o)}-${takenBeforeTen(i, o, inputs)}-${ten})`;
  const exempt = `MIN(${cents(`MAX(${base},0)*${i('labourExemptScaled')}`)},${i('labourExemptCapUvt')}*${i('uvtMinor')})`;
  const inCap = byDependentsInside(ranges, inputs, perDependent(i, count), '0');
  const before = `(${o('voluntaryExemptMinor')}+${o('housingDeductionMinor')}+${severanceExempt(o, inputs)}`
    + `+${exempt}+${o('healthPolicyMinor')}+${i('otherDeductionsMinor')}+${o('gmfDeductionMinor')}+${ten}+${inCap})`;
  const capped = `MIN(${before},${o('capMinor')})`;
  const dependents = byDependentsInside(ranges, inputs, '0',
    `MIN(${perDependent(i, count)},MAX(${o('labourNetMinor')}+${o('feeNetMinor')}-${capped},0))`);
  return { base, capped, dependents };
}

/** How many dependents the 72 UVT are counted for, once the 10% was decided. */
const dependentCount = (i: Ref<InputKey>, o: Ref<ResultKey>, inputs: TaxInputs) =>
  inputs.employment !== 'independent' ? counted(i, '0')
    : `IF(${o('dependentDeductionMinor')}>0,${counted(i, '1')},${counted(i, '0')})`;

/**
 * One formula per figure the engine works out, mirroring `simulate` line for
 * line. Typed as a record over every result key, so a figure added to the
 * engine without a formula here does not compile.
 */
const FORMULAS: Record<ResultKey, (i: Ref<InputKey>, o: Ref<ResultKey>, ranges: Ranges, inputs: TaxInputs) => string> = {
  grossLabourMinor: (i, _o, ranges, inputs) =>
    `SUM(${ranges.pay[0]}:${ranges.pay[ranges.pay.length - 1]})`
    + `+${pastTwelve(i)}*${i('monthlySalaryMinor')}+${i('otherLabourIncomeMinor')}`
    + (ordinary(inputs) ? `+${i('servicePrimaMinor')}` : '')
    + (severance(inputs) ? `+${i('severanceMinor')}+${i('severanceInterestMinor')}` : ''),
  // An employee's non-salary payments leave the salary part, and what of them
  // passes 40% of the pay comes back on top; someone independent has neither.
  // These three describe the usual month; the year adds each month's own.
  nonSalaryExcessMinor: (i, _o, _ranges, inputs) => inputs.employment === 'independent' ? '0'
    : `MAX(${nonSalaryOf(i)}-${cents(`${i('monthlySalaryMinor')}*${rate(NON_SALARY_FREE_SHARE_SCALED)}`)},0)`,
  monthlyBaseMinor: (i, _o, _ranges, inputs) => baseFormula(i, i('monthlySalaryMinor'), inputs),
  solidarityRateScaled: (i, o, _ranges, inputs) => solidarityOf(i, o('monthlyBaseMinor'), inputs, null),
  healthMinor: (i, o, ranges, inputs) =>
    byMonth(ranges.health, `${o('monthlyBaseMinor')}*${healthOf(i, o('monthlyBaseMinor'), inputs, ranges)}`, i),
  pensionMinor: (i, o, ranges) => byMonth(ranges.pension, `${o('monthlyBaseMinor')}*${i('pensionScaled')}`, i),
  solidarityMinor: (i, o, ranges) =>
    byMonth(ranges.solidarity, `${o('monthlyBaseMinor')}*${o('solidarityRateScaled')}`, i),
  contributionsMinor: (_, o) => `${o('healthMinor')}+${o('pensionMinor')}+${o('solidarityMinor')}`,
  labourNetMinor: (_, o) => `${o('grossLabourMinor')}-${o('contributionsMinor')}`,

  // Either way of answering casilla 59 is a different formula over different
  // cells, and only the cells of the way chosen are on the sheet.
  capitalTotalMinor: i => `${i('capitalIncomeMinor')}+MAX(${i('typedYieldMinor')},0)+MAX(${i('typedCashbackMinor')},0)`,
  capitalNonTaxableMinor: (i, o, _ranges, inputs) =>
    inputs.capitalNonTaxableTyped
      ? `MIN(${i('capitalNonTaxableTypedMinor')},${o('capitalTotalMinor')})`
      : `MIN(${cents(`(${i('financialYieldMinor')}+MAX(${i('typedYieldMinor')},0))*${i('inflationaryScaled')}`)},${o('capitalTotalMinor')})`,
  capitalNetMinor: (i, o) =>
    `MAX(${o('capitalTotalMinor')}-${o('capitalNonTaxableMinor')}-${i('capitalCostsMinor')},0)`,
  feeNetMinor: i =>
    `MAX(${i('feeIncomeMinor')}-${i('feeNonTaxableMinor')}-${i('feeCostsMinor')},0)`,
  otherNetMinor: i => `${i('otherIncomeMinor')}-${i('otherCostsMinor')}`,
  generalNetMinor: (i, o) =>
    `${o('labourNetMinor')}+${o('feeNetMinor')}+${o('capitalNetMinor')}`
    + `+${i('passiveCapitalMinor')}+${o('otherNetMinor')}`,

  // Art. 206 num. 4: the share exempt by the average salary in UVT, as nested
  // IFs over the engine's own steps; with no UVT, all of it.
  severanceExemptScaled: (i, _o, _ranges, inputs) => {
    if (!severance(inputs)) return '0';
    const inUvt = `${i('severanceAverageSalaryMinor')}/${i('uvtMinor')}`;
    let formula = '0';
    for (const step of [...SEVERANCE_EXEMPT_STEPS].reverse()) {
      formula = `IF(${inUvt}<=${step.upToUvt},${rate(step.shareScaled)},${formula})`;
    }
    return `IF(${i('uvtMinor')}<=0,1,${formula})`;
  },
  severanceExemptMinor: (i, o, _ranges, inputs) => !severance(inputs) ? '0'
    : cents(`(${i('severanceMinor')}+${i('severanceInterestMinor')})*${o('severanceExemptScaled')}`),
  voluntaryMinor: i => `${i('voluntaryPayrollMinor')}+${i('voluntaryOwnMinor')}`,
  voluntaryExemptMinor: (_, o) => `MIN(${o('voluntaryMinor')},${o('voluntaryCeilingMinor')})`,
  housingDeductionMinor: i => `MIN(${i('housingInterestMinor')},${HOUSING_INTEREST_CAP_UVT}*${i('uvtMinor')})`,
  labourExemptBaseMinor: (i, o, ranges, inputs) =>
    withTen(i, o, inputs, ranges, o('dependentDeductionMinor'), dependentCount(i, o, inputs)).base,
  labourExemptMinor: (i, o) =>
    `MIN(${cents(`MAX(${o('labourExemptBaseMinor')},0)*${i('labourExemptScaled')}`)},`
    + `${i('labourExemptCapUvt')}*${i('uvtMinor')})`,
  // The 10% needs a dependent. Independent: the 10% only where it lowers the
  // base at least as much as the UVT per dependent would (the engine's rule).
  // Without an employment relationship a dependent gives the 10% or the
  // 72 UVT, never both: the 10% for one and 72 UVT for the others, or 72 UVT
  // for all, whichever takes more off (the engine's rule).
  dependentDeductionMinor: (i, o, ranges, inputs) => {
    const ten = tenAvailable(i, o);
    if (inputs.employment !== 'independent') return ten;
    const aCount = `IF(${ten}>0,${counted(i, '1')},${counted(i, '0')})`;
    const a = withTen(i, o, inputs, ranges, ten, aCount);
    const b = withTen(i, o, inputs, ranges, '0', counted(i, '0'));
    return `IF(${a.capped}+${a.dependents}>=${b.capped}+${b.dependents},${ten},0)`;
  },
  healthPolicyMinor: i => `MIN(${i('healthPolicyMinor')},${i('healthPolicyCapUvt')}*${i('uvtMinor')}*12)`,
  gmfTotalMinor: i => `MAX(${i('gmfPaidMinor')},0)+MAX(${i('gmfTypedMinor')},0)`,
  gmfDeductionMinor: (_, o) => cents(`${o('gmfTotalMinor')}/2`),
  beforeCapMinor: (i, o, _ranges, inputs) =>
    `${o('voluntaryExemptMinor')}+${o('housingDeductionMinor')}+${severanceExempt(o, inputs)}+${o('labourExemptMinor')}`
    + `+${o('dependentDeductionMinor')}+${o('healthPolicyMinor')}+${i('otherDeductionsMinor')}+${o('gmfDeductionMinor')}`
    + (inputs.year >= REFORM_FROM_YEAR && DEPENDENTS_INSIDE_CAP_REFORM ? `+${o('dependentsInCapMinor')}` : ''),
  capMinor: (i, o) =>
    `MIN(${cents(`${o('generalNetMinor')}*${i('globalCapScaled')}`)},${i('globalCapUvt')}*${i('uvtMinor')})`,
  cappedMinor: (_, o) => `MIN(${o('beforeCapMinor')},${o('capMinor')})`,

  // 72 UVT each (36 under the reform), outside the cap, never above
  // casillas 42 + 57; inside it only while `DEPENDENTS_INSIDE_CAP_REFORM`.
  dependentsMinor: (i, o, ranges, inputs) => byDependentsInside(ranges, inputs, '0',
    `MIN(${perDependent(i, dependentCount(i, o, inputs))},`
    + `MAX(${o('labourNetMinor')}+${o('feeNetMinor')}-${o('cappedMinor')},0))`),
  dependentsInCapMinor: (i, o, ranges, inputs) =>
    byDependentsInside(ranges, inputs, perDependent(i, dependentCount(i, o, inputs)), '0'),
  eInvoiceMinor: i =>
    `MIN(${cents(`${i('eInvoicePurchasesMinor')}*${rate(E_INVOICE_SHARE_SCALED)}`)},${i('eInvoiceCapUvt')}*${i('uvtMinor')})`,
  deductionsMinor: (_, o) => `${o('cappedMinor')}+${o('dependentsMinor')}+${o('eInvoiceMinor')}`,

  taxableMinor: (_, o) => `${o('generalNetMinor')}-${o('deductionsMinor')}`,
  taxableUvt: (i, o) => `IF(${i('uvtMinor')}=0,0,${o('taxableMinor')}/${i('uvtMinor')})`,
  taxMinor: (i, o, _ranges, inputs) =>
    `${cents(`(${taxInUvtFormula(o('taxableUvt'), inputs, _ranges)})*${i('uvtMinor')}`)}+${i('occasionalTaxMinor')}`,

  monthlyWithheldMinor: (_, __, ranges) => `SUM(${ranges.months})`,
  extraWithheldMinor: (i, __, ranges) => `SUM(${ranges.extra})+MAX(${i('typedYieldWithheldMinor')},0)`,
  withheldMinor: (_, o) => `${o('monthlyWithheldMinor')}+${o('extraWithheldMinor')}`,
  creditedMinor: (i, o) => `${o('withheldMinor')}+${i('creditFromLastYearMinor')}+${i('advancePaidMinor')}`,
  toPayMinor: (_, o) => `MAX(${o('taxMinor')}-${o('creditedMinor')},0)`,
  inFavourMinor: (_, o) => `MAX(${o('creditedMinor')}-${o('taxMinor')},0)`,

  savePerMonthMinor: (_, o) => cents(`${o('toPayMinor')}/12`),
  contributionsPerMonthMinor: (_, o) => cents(`${o('contributionsMinor')}/12`),
  voluntaryMissingPerMonthMinor: (_, o) => cents(`MAX(${o('voluntaryOptimalMinor')}-${o('voluntaryMinor')},0)/12`),
  payrollInPerMonthMinor: (i, o, _ranges, inputs) =>
    cents(`(${o('grossLabourMinor')}${severance(inputs) ? `-${i('severanceMinor')}` : ''})/12`),
  payrollWithheldPerMonthMinor: (_, o) => cents(`${o('monthlyWithheldMinor')}/12`),
  voluntaryPayrollPerMonthMinor: i => cents(`${i('voluntaryPayrollMinor')}/12`),
  healthPaidPerMonthMinor: i => cents(`${i('healthPolicyMinor')}/12`),
  payrollLeftPerMonthMinor: (_, o) =>
    `${o('payrollInPerMonthMinor')}-${o('contributionsPerMonthMinor')}-${o('payrollWithheldPerMonthMinor')}`
    + `-${o('voluntaryPayrollPerMonthMinor')}-${o('healthPaidPerMonthMinor')}`,
  otherInPerMonthMinor: (i, o) =>
    cents(`(${i('feeIncomeMinor')}+${o('capitalTotalMinor')}+${i('otherIncomeMinor')})/12`),
  otherWithheldPerMonthMinor: (_, o) => cents(`${o('extraWithheldMinor')}/12`),
  otherLeftPerMonthMinor: (_, o) => `${o('otherInPerMonthMinor')}-${o('otherWithheldPerMonthMinor')}`,
  voluntaryOwnPerMonthMinor: i => cents(`${i('voluntaryOwnMinor')}/12`),
  housingPaidPerMonthMinor: i => cents(`${i('housingInterestMinor')}/12`),
  leftPerMonthMinor: (_, o) =>
    `${o('payrollLeftPerMonthMinor')}+${o('otherLeftPerMonthMinor')}-${o('voluntaryOwnPerMonthMinor')}`
    + `-${o('housingPaidPerMonthMinor')}-${o('savePerMonthMinor')}`,

  // The engine's closed form: max(t1, min(t2, t3)), never below zero.
  roomMinor: (i, o) => {
    const others = `(${o('beforeCapMinor')}-${o('voluntaryExemptMinor')}-${o('labourExemptMinor')})`;
    const base = `(${o('labourExemptBaseMinor')}+${o('voluntaryExemptMinor')})`;
    const r = i('labourExemptScaled');
    const t1 = `${o('capMinor')}-${others}-${i('labourExemptCapUvt')}*${i('uvtMinor')}`;
    const t3 = `${o('capMinor')}-${others}`;
    const t2 = `IF(${r}<1,(${o('capMinor')}-${others}-${r}*${base})/(1-${r}),${t3})`;
    return `MAX(${cents(`MAX(${t1},MIN(${t2},${t3}))`)},0)`;
  },
  voluntaryCeilingMinor: (i, o) =>
    `MIN(${i('voluntaryCapUvt')}*${i('uvtMinor')},`
    + `${cents(`(${o('grossLabourMinor')}+${i('feeIncomeMinor')}+${o('capitalTotalMinor')}+${i('otherIncomeMinor')})*${i('voluntaryIncomeShareScaled')}`)})`,
  voluntaryOptimalMinor: (_, o) => `MIN(${o('roomMinor')},${o('voluntaryCeilingMinor')})`,
  voluntaryMissingMinor: (_, o) => `MAX(${o('voluntaryOptimalMinor')}-${o('voluntaryMinor')},0)`,
};

// ---------------------------------------------------------------------------
// The sheet
// ---------------------------------------------------------------------------

export interface TaxSheet {
  spec: SheetSpec;
  /** Where each input landed, and how it is written there. */
  inputCells: Partial<Record<InputKey, { ref: string; format: FieldFormat }>>;
  /** Where each calculated figure landed - its first appearance. */
  resultCells: Partial<Record<ResultKey, { ref: string; format: FieldFormat }>>;
  monthCells: string[];
  extraCells: string[];
  /** Each month's payslip net, January first; empty for an independent. */
  payslipMonthCells: string[];
  /** What is left free each month, January first; empty for an independent. */
  payslipFreeCells: string[];
  /**
   * Each month's salary, January first. Yellow and unlocked: while the month
   * is the usual one it holds a formula following the monthly salary, and
   * typing a figure over it is what makes that month different.
   */
  salaryMonthCells: string[];
  /** Each month's health, pension and solidarity, January first. */
  contributionMonthCells: { health: string[]; pension: string[]; solidarity: string[] };
  /** The 2027 reform's switch, on a sheet of 2027 or later. */
  reformCell: string | null;
  /**
   * Boxes open to typing that hold a formula while nobody typed them: a
   * month's salary, a month's withholding, the cesantías, a cap that follows
   * the reform's switch. Typing over one is how it becomes a figure of its own.
   */
  followingCells: string[];
}

export function taxWorkbook(
  inputs: TaxInputs, today: Date = new Date(), language: Language = 'es',
): Uint8Array<ArrayBuffer> {
  return writeXlsx(taxSheet(inputs, today, language).spec, TAX_SHEET_STYLES);
}

export function taxSheet(inputs: TaxInputs, today: Date = new Date(), language: Language = 'es'): TaxSheet {
  const words = taxWords(language);
  const text = words.text;
  const result = simulate(inputs);
  const parameters = parametersFor(inputs.year, today);

  const cells: SheetCell[] = [];
  const merges: string[] = [];
  const rowHeights: Record<number, number> = {};
  const inputCells: TaxSheet['inputCells'] = {};
  const resultCells: TaxSheet['resultCells'] = {};
  const monthCells: string[] = [];
  const extraCells: string[] = [];
  const salaryMonthCells: string[] = [];
  const ibcMonthCells: string[] = [];
  const healthMonthCells: string[] = [];
  const pensionMonthCells: string[] = [];
  const solidarityMonthCells: string[] = [];
  const contribMonthCells: string[] = [];
  const primaMonthCells: string[] = [];
  const payslipMonthCells: string[] = [];
  const payslipFreeCells: string[] = [];
  const followingCells: string[] = [];
  let reformCell: string | null = null;
  const formulas: { cell: SheetCell; build: () => string; cached: number | string }[] = [];

  let row = 0;
  const next = () => ++row;
  const put = (at: number, col: number, style: string, content?: SheetCell['content']): SheetCell => {
    const cell = { row: at, col, style, content };
    cells.push(cell);
    return cell;
  };

  /** A line across the whole sheet, merged, in one style. */
  const band = (style: string, text: string, height?: number): number => {
    const at = next();
    put(at, LABEL, style, { text });
    for (let col = 1; col <= HINT; col++) put(at, col, style);
    merges.push(`A${at}:E${at}`);
    if (height) rowHeights[at] = height;
    return at;
  };

  const blank = () => next();

  /**
   * A box to type into. `key` is null for an entry of a list - a month of
   * withholding - which is tracked by position and passes its own value.
   */
  const input = (
    key: InputKey | null, format: FieldFormat, label: string,
    box?: string, hint?: string, value?: number,
    /** A formula the box holds while nobody typed it, built once every cell is known. */
    follows?: () => string,
  ): string => {
    const at = next();
    put(at, LABEL, 'label', { text: label });
    const raw = value ?? (key ? effectiveInput(inputs, key) : 0);
    if (follows) {
      const cell = put(at, VALUE, `input${capitalise(format)}Follows`);
      formulas.push({ cell, build: follows, cached: sheetValue(raw, format) });
      followingCells.push(cellRef(at, VALUE));
    } else {
      put(at, VALUE, `input${capitalise(format)}`, { number: sheetValue(raw, format) });
    }
    if (box) put(at, BOX, 'box', { text: fill(text.sheetBox, { box }) });
    if (hint) put(at, HINT, 'hint', { text: hint });

    const ref = cellRef(at, VALUE);
    if (key) inputCells[key] ??= { ref, format };
    return ref;
  };

  const i: Ref<InputKey> = key => {
    const found = inputCells[key];
    if (!found) throw new Error(`The sheet has no cell for the input ${key}`);
    return found.ref;
  };
  const o: Ref<ResultKey> = key => {
    const found = resultCells[key];
    if (!found) throw new Error(`The sheet has no cell for the figure ${key}`);
    return found.ref;
  };

  const reformRef = () => reformCell ?? '0';
  const hasSwitch = inputs.year >= REFORM_FROM_YEAR;
  /**
   * The boxes that follow something while the app's own figure is in them:
   * a cap still at its law's figure follows the reform's switch; the health
   * rate, the usual month's step under it; the cesantías, last year's salary,
   * and their interest, 12% of them.
   */
  const followsOf = (key: InputKey): (() => string) | undefined => {
    if (hasSwitch && (key === 'labourExemptCapUvt' || key === 'globalCapUvt' || key === 'dependentUvt')
      && inputs[key] === capsOf(inputs)[key]) {
      return () => `IF(${reformRef()}=1,${CAPS_REFORM[key]},${CAPS_CURRENT[key]})`;
    }
    if (hasSwitch && key === 'healthScaled' && inputs.healthScaled === undefined) {
      return () => `IF(${reformRef()}=1,${healthStepsFormula(i, o('monthlyBaseMinor'), inputs)},`
        + `${rate(EMPLOYMENT_DEFAULTS[inputs.employment].healthScaled)})`;
    }
    if (key === 'severanceMinor' && inputs.severanceMinor === undefined) {
      return () => `MAX(${i('previousMonthlySalaryMinor')},0)`;
    }
    if (key === 'severanceInterestMinor' && inputs.severanceInterestMinor === undefined) {
      return () => cents(`${i('severanceMinor')}*${rate(SEVERANCE_INTEREST_SCALED)}`);
    }
    return undefined;
  };

  // ---- Title, legend, and the answer -------------------------------------

  band('title', text.sheetTitle, 26);
  band('subtitle', fill(text.sheetSubtitle, { year: inputs.year, date: isoDate(today) }));
  band('subtitle', text.sheetBoxColumn);
  const frozenRows = row;
  blank();

  const legend = (style: string, sample: string, text: string) => {
    const at = next();
    put(at, LABEL, style, { text: sample });
    put(at, VALUE, 'label', { text });
    merges.push(`B${at}:E${at}`);
  };
  legend('legendTyped', text.legendTyped, text.sheetLegendTyped);
  legend('legendComputed', text.legendComputed, text.sheetLegendComputed);
  blank();

  const summary: { label: string; key: ResultKey }[] = [
    { label: text.toPay, key: 'toPayMinor' },
    { label: text.inFavour, key: 'inFavourMinor' },
    { label: text.sheetSavePerMonth, key: 'savePerMonthMinor' },
    { label: text.sheetLeftPerMonth, key: 'leftPerMonthMinor' },
  ];
  band('section', text.sheetSummary.toUpperCase(), 20);
  for (const line of summary) {
    const at = next();
    put(at, LABEL, 'labelBold', { text: line.label });
    const cell = put(at, VALUE, 'totalMoney');
    formulas.push({ cell, build: () => o(line.key), cached: sheetValue(result[line.key], 'money') });
  }

  // ---- The form, section by section -------------------------------------

  for (const section of formWithCaps(words.form, inputs, inHandHint(inputs, text), healthHint(inputs, text, true))) {
    blank();
    band('section', withGloss(section.title, section.titleGloss).toUpperCase()
      + (section.subtitle ? `  ·  ${section.subtitle}` : ''), 20);

    for (const formRow of section.rows) {
      // The rows of the way casilla 59 was not answered are not part of this
      // person's form, so they are not part of their spreadsheet either.
      if (!rowApplies(formRow.when, inputs, true)) continue;

      switch (formRow.kind) {
        case 'input':
          input(formRow.key, formRow.format, withGloss(formRow.label, formRow.gloss), formRow.box, formRow.hint,
            undefined, followsOf(formRow.key));
          break;

        case 'computed': {
          const at = next();
          put(at, LABEL, formRow.total ? 'labelBold' : 'label', { text: withGloss(formRow.label, formRow.gloss) });
          const style = `${formRow.total ? 'total' : 'computed'}${capitalise(formRow.format)}`;
          const cell = put(at, VALUE, style);
          if (formRow.box) put(at, BOX, 'box', { text: fill(text.sheetBox, { box: formRow.box }) });
          if (formRow.hint) put(at, HINT, 'hint', { text: formRow.hint });

          const key = formRow.key;
          const cached = sheetValue((result as unknown as Record<ResultKey, number>)[key], formRow.format);
          if (resultCells[key]) {
            // The same figure shown twice points at its first cell.
            const first = resultCells[key]!.ref;
            formulas.push({ cell, build: () => first, cached });
          } else {
            resultCells[key] = { ref: cellRef(at, VALUE), format: formRow.format };
            formulas.push({ cell, build: () => FORMULAS[key](i, o, ranges, inputs), cached });
          }
          break;
        }

        case 'note':
          if (section.id === 'notes') band('note', `- ${formRow.text}`);
          else band('subsection', formRow.text);
          break;

        case 'special':
          switch (formRow.which) {
            case 'references':
              for (const [label, shown, sourced] of [
                [text.refUvt, money(parameters.uvt.value), parameters.uvt],
                [text.refMinimumWage, money(parameters.minimumWage.value), parameters.minimumWage],
                [text.refInflationary, percent(parameters.inflationary.value), parameters.inflationary],
              ] as const) {
                band('info', referenceLine(text, language, label, shown, sourced));
              }
              break;

            case 'inflationaryMode':
              band('info', `${text.sheetInflationaryMode}: ${inputs.capitalNonTaxableTyped
                ? text.inflationaryModeTyped : text.inflationaryModeWorked}`);
              break;

            case 'inflationReference':
              band('info', referenceLine(
                text, language, text.refInflationary,
                percent(parameters.inflationary.value), parameters.inflationary));
              break;

            case 'reformSwitch': {
              if (!hasSwitch) break;
              const at = next();
              put(at, LABEL, 'label', { text: text.sheetReform });
              put(at, VALUE, 'inputCount', { number: underReform(inputs) ? 1 : 0 });
              put(at, HINT, 'hint', { text: text.sheetReformHint });
              reformCell = cellRef(at, VALUE);
              break;
            }

            case 'previousEmployment': {
              const at = next();
              const kind = previousEmploymentOf(inputs);
              put(at, LABEL, 'label', { text: text.sheetPreviousEmployment });
              put(at, VALUE, 'computedText', {
                text: kind === 'none' ? text.previousNone : words.employment[kind].title,
              });
              put(at, HINT, 'hint', { text: text.previousHint });
              break;
            }

            case 'employment': {
              const at = next();
              put(at, LABEL, 'label', { text: text.sheetEmployment });
              put(at, VALUE, 'computedText', { text: words.employment[inputs.employment].title });
              put(at, HINT, 'hint', { text: words.employment[inputs.employment].detail });
              // The kind of work is words; what the arithmetic uses is the
              // share of the salary contributed on, so that is the cell.
              input('baseShareScaled', 'percent', text.sheetBaseShare, undefined, text.sheetBaseShareHint);
              break;
            }

            case 'rateTable': {
              const head = next();
              put(head, LABEL, 'labelBold', { text: text.sheetRateRange });
              put(head, VALUE, 'labelBold', { text: text.sheetRateMarginal });
              put(head, BOX, 'labelBold', { text: text.sheetRateFormula });
              merges.push(`C${head}:E${head}`);
              for (const bandRow of rateBandsOf(inputs)) {
                const at = next();
                put(at, LABEL, 'label', { text: fill(text.rateBand, { from: bandRow.fromUvt.toLocaleString('es-CO') }) });
                put(at, VALUE, 'bandRate', { number: bandRow.rateScaled / RATE_SCALE });
                put(at, BOX, 'hint', {
                  text: fill(text.sheetRateRow, {
                    from: bandRow.fromUvt, rate: bandRow.rateScaled / 10_000, plus: bandRow.plusUvt,
                  }),
                });
                merges.push(`C${at}:E${at}`);
              }
              break;
            }

            case 'monthlySalary': {
              const head = next();
              put(head, LABEL, 'labelBold', { text: text.sheetPayHead });
              put(head, VALUE, 'labelBold', { text: text.sheetPayColumn });
              put(head, BOX, 'labelBold', { text: text.sheetIbcColumn });
              put(head, HINT, 'hint', { text: text.sheetPayHint });
              put(head, HEALTH_COL, 'labelBold', { text: text.sheetHealthColumn });
              put(head, PENSION_COL, 'labelBold', { text: text.sheetPensionColumn });
              put(head, SOLIDARITY_COL, 'labelBold', { text: text.sheetSolidarityColumn });
              put(head, CONTRIB_COL, 'labelBold', { text: text.sheetContribColumn });
              monthsOfPay(inputs).forEach((month, at) => {
                const line = next();
                put(line, LABEL, 'label', { text: fill(text.sheetPayMonth, { month: words.months[at] }) });
                const pay = put(line, VALUE, month.overridden ? 'inputMoney' : 'inputMoneyFollows',
                  month.overridden ? { number: sheetValue(month.payMinor, 'money') } : undefined);
                if (!month.overridden) {
                  formulas.push({
                    cell: pay,
                    build: () => `IF(${at + 1}<=${i('monthsWorked')},${i('monthlySalaryMinor')},0)`,
                    cached: sheetValue(month.payMinor, 'money'),
                  });
                }
                const payRef = cellRef(line, VALUE);
                salaryMonthCells.push(payRef);
                const ibc = put(line, BOX, 'computedMoney');
                ibcMonthCells.push(cellRef(line, BOX));
                formulas.push({
                  cell: ibc, build: () => baseFormula(i, payRef, inputs),
                  cached: sheetValue(month.baseMinor, 'money'),
                });
                const ibcRef = cellRef(line, BOX);
                const each = (col: number, list: string[], build: () => string, value: number) => {
                  const cell = put(line, col, 'computedMoney');
                  list.push(cellRef(line, col));
                  formulas.push({ cell, build, cached: sheetValue(value, 'money') });
                };
                // A rate typed for this month alone is written as it is; the
                // usual one follows the sheet's own rate boxes.
                const rate = (typed: boolean, scaled: number, usual: () => string) =>
                  typed ? String(sheetValue(scaled, 'percent')) : usual();
                each(HEALTH_COL, healthMonthCells,
                  () => cents(`${ibcRef}*${rate(month.healthTyped, month.healthRateScaled, () => healthOf(i, ibcRef, inputs, ranges))}`),
                  month.healthMinor);
                each(PENSION_COL, pensionMonthCells,
                  () => cents(`${ibcRef}*${rate(month.pensionTyped, month.pensionRateScaled, () => i('pensionScaled'))}`),
                  month.pensionMinor);
                each(SOLIDARITY_COL, solidarityMonthCells,
                  () => cents(`${ibcRef}*${rate(month.solidarityTyped, month.solidarityRateScaled,
                    () => solidarityOf(i, ibcRef, inputs, at))}`),
                  month.solidarityMinor);
                const parts = [healthMonthCells[at], pensionMonthCells[at], solidarityMonthCells[at]];
                each(CONTRIB_COL, contribMonthCells, () => parts.join('+'), month.contributionsMinor);
              });
              break;
            }

            case 'monthlyWithholding': {
              // Procedimiento 1 month by month, as `withholdingOf`: beside
              // each month its pay, the pay less contributions, what the
              // deductions and exempt income take (capped), the base in UVT
              // and the pay's 25% exempt; then the prima, withheld apart with
              // what is left of the month's caps, and the cesantías and their
              // interest, which carry no withholding. A month typed in the
              // app is its figure; the rest hold the formula, grey, open to a
              // payslip's figure.
              const worked = withholdingOf(inputs);
              const head = next();
              put(head, LABEL, 'labelBold', { text: text.sheetWithholdingHead });
              put(head, HINT, 'hint', { text: text.sheetWithholdingHint });
              put(head, HEALTH_COL, 'labelBold', { text: text.sheetWithholdingIncome });
              put(head, PENSION_COL, 'labelBold', { text: text.sheetWithholdingNet });
              put(head, SOLIDARITY_COL, 'labelBold', { text: text.sheetWithholdingCapped });
              put(head, CONTRIB_COL, 'labelBold', { text: text.sheetWithholdingBase });
              put(head, EXEMPT_COL, 'labelBold', { text: text.sheetWithholdingExempt });
              put(head, PRIMA_COL, 'labelBold', { text: text.sheetWithholdingPrima });
              put(head, PRIMA_BASE_COL, 'labelBold', { text: text.sheetWithholdingPrimaBase });
              put(head, SEVERANCE_COL, 'labelBold', { text: text.sheetWithholdingSeverance });
              words.months.forEach((name, at) => {
                const month = worked[at];
                const line = next();
                put(line, LABEL, 'label', { text: fill(text.sheetMonth, { month: name }) });
                const ref = cellRef(line, VALUE);
                const income = cellRef(line, HEALTH_COL);
                const net = cellRef(line, PENSION_COL);
                const capped = cellRef(line, SOLIDARITY_COL);
                const base = cellRef(line, CONTRIB_COL);
                const exemptRef = cellRef(line, EXEMPT_COL);
                const primaRef = cellRef(line, PRIMA_COL);
                const primaBase = cellRef(line, PRIMA_BASE_COL);
                primaMonthCells.push(primaRef);
                const uvt = () => i('uvtMinor');
                const monthly = (uvts: number | string) => cents(`${uvts}*${uvt()}/12`);
                const helper = (col: number, style: string, build: () => string, cached: number) =>
                  formulas.push({ cell: put(line, col, style), build, cached });

                helper(HEALTH_COL, 'computedMoney', () => ranges.pay[at], sheetValue(month.incomeMinor, 'money'));
                helper(PENSION_COL, 'computedMoney', () => `${income}-${contribMonthCells[at]}`,
                  sheetValue(month.netMinor, 'money'));
                const positive = `MAX(${income},0)`;
                const dependent = `IF(${i('dependents')}>0,MIN(${cents(`${positive}*${rate(DEPENDENT_DEDUCTION_SHARE_SCALED)}`)},`
                  + `${i('dependentMonthlyCapUvt')}*${uvt()}),0)`;
                const policy = `MIN(${cents(`${i('healthPolicyMinor')}/12`)},${i('healthPolicyCapUvt')}*${uvt()})`;
                const housing = `MIN(${cents(`${i('housingInterestMinor')}/12`)},${WITHHOLDING_CAPS.housingMonthlyUvt}*${uvt()})`;
                const voluntary = `MIN(${cents(`${i('voluntaryPayrollMinor')}/12`)},`
                  + `${cents(`${positive}*${i('voluntaryIncomeShareScaled')}`)},${monthly(i('voluntaryCapUvt'))})`;
                const deductions = `(${dependent}+${policy}+${housing})`;
                helper(EXEMPT_COL, 'computedMoney', () =>
                  `MIN(${cents(`MAX(${net}-${deductions}-${voluntary},0)*${i('labourExemptScaled')}`)},`
                  + `${monthly(WITHHOLDING_CAPS.labourExemptCapUvt)})`,
                  sheetValue(month.labourExemptMinor, 'money'));
                helper(SOLIDARITY_COL, 'computedMoney', () =>
                  `MIN(${deductions}+${voluntary}+${exemptRef},${cents(`MAX(${net},0)*${i('globalCapScaled')}`)},`
                  + `${monthly(WITHHOLDING_CAPS.globalCapUvt)})`,
                  sheetValue(month.cappedMinor, 'money'));
                helper(CONTRIB_COL, 'computedUvt', () => `IF(${uvt()}=0,0,MAX(${net}-${capped},0)/${uvt()})`,
                  month.baseUvt);

                // The legal prima, half in June and half in December, withheld apart.
                const halfPrima = () => cents(`${i('servicePrimaMinor')}/2`);
                helper(PRIMA_COL, 'computedMoney', () => !ordinary(inputs) ? '0'
                  : at === 5 ? halfPrima() : at === 11 ? `${i('servicePrimaMinor')}-${halfPrima()}` : '0',
                sheetValue(month.primaMinor, 'money'));
                helper(PRIMA_BASE_COL, 'computedUvt', () => {
                  const exempt = `MAX(MIN(${cents(`${primaRef}*${i('labourExemptScaled')}`)},`
                    + `${cents(`${primaRef}*${i('globalCapScaled')}`)},`
                    + `${monthly(WITHHOLDING_CAPS.labourExemptCapUvt)}-${exemptRef},`
                    + `${monthly(WITHHOLDING_CAPS.globalCapUvt)}-${capped}),0)`;
                  return `IF(${uvt()}=0,0,IF(${primaRef}<=0,0,MAX(${primaRef}-${exempt},0)/${uvt()}))`;
                }, month.primaBaseUvt);
                helper(SEVERANCE_COL, 'computedMoney', () => !severance(inputs) ? '0'
                  : at === 0 ? i('severanceInterestMinor') : at === 1 ? i('severanceMinor') : '0',
                sheetValue(month.interestMinor + month.severanceMinor, 'money'));

                if (month.typed) {
                  put(line, VALUE, 'inputMoney', { number: sheetValue(month.withheldMinor, 'money') });
                } else {
                  const table = (uvtsRef: string) => `ROUND((${byReform(ranges, inputs,
                    bandsFormula(uvtsRef, WITHHOLDING_BANDS_REFORM), bandsFormula(uvtsRef, WITHHOLDING_BANDS))})*${uvt()},0)`;
                  formulas.push({
                    cell: put(line, VALUE, 'inputMoneyFollows'),
                    build: () => `IF(${uvt()}=0,0,IF(${income}<=0,0,${table(base)})+IF(${primaRef}<=0,0,${table(primaBase)}))`,
                    cached: sheetValue(month.workedMinor, 'money'),
                  });
                  followingCells.push(ref);
                }
                monthCells.push(ref);
              });
              break;
            }

            case 'payslipMonths': {
              // Each month's payslip as `payslipOf`: beside it what is
              // paid (salary, prima, interest, other labour income spread
              // over the months worked), the contributions, the withholding
              // and the other deductions spread the same way.
              const slips = payslipOf(inputs);
              if (slips.length === 0) break;
              const head = next();
              put(head, LABEL, 'labelBold', { text: text.sheetPayslipHead });
              put(head, HINT, 'hint', { text: text.sheetPayslipHint });
              put(head, HEALTH_COL, 'labelBold', { text: text.sheetPayslipGross });
              put(head, PENSION_COL, 'labelBold', { text: text.sheetPayslipContributions });
              put(head, SOLIDARITY_COL, 'labelBold', { text: text.sheetPayslipWithheld });
              put(head, CONTRIB_COL, 'labelBold', { text: text.sheetPayslipOthers });
              put(head, EXEMPT_COL, 'labelBold', { text: text.sheetPayslipFree });
              const worked = () => `(${ranges.pay.map(pay => `IF(${pay}>0,1,0)`).join('+')})`;
              const share = (total: string) => `IF(${worked()}=0,0,${cents(`${total}/${worked()}`)})`;
              slips.forEach((slip, at) => {
                const line = next();
                put(line, LABEL, 'label', { text: fill(text.sheetPayslipMonth, { month: words.months[at] }) });
                const net = put(line, VALUE, 'computedMoney');
                payslipMonthCells.push(cellRef(line, VALUE));
                const gross = cellRef(line, HEALTH_COL);
                const contributions = cellRef(line, PENSION_COL);
                const withheld = cellRef(line, SOLIDARITY_COL);
                const others = cellRef(line, CONTRIB_COL);
                const pay = () => ranges.pay[at];
                const interest = () => (severance(inputs) && at === 0 ? `+${i('severanceInterestMinor')}` : '');
                formulas.push({
                  cell: put(line, HEALTH_COL, 'computedMoney'),
                  build: () => `${pay()}+${primaMonthCells[at]}${interest()}`
                    + `+IF(${pay()}>0,${share(i('otherLabourIncomeMinor'))},0)`,
                  cached: sheetValue(slip.grossMinor, 'money'),
                });
                formulas.push({
                  cell: put(line, PENSION_COL, 'computedMoney'),
                  build: () => contribMonthCells[at],
                  cached: sheetValue(slip.contributionsMinor, 'money'),
                });
                formulas.push({
                  cell: put(line, SOLIDARITY_COL, 'computedMoney'),
                  build: () => monthCells[at],
                  cached: sheetValue(slip.withheldMinor, 'money'),
                });
                formulas.push({
                  cell: put(line, CONTRIB_COL, 'computedMoney'),
                  build: () => `IF(${pay()}>0,${share(i('voluntaryPayrollMinor'))}+${share(i('healthPolicyMinor'))},0)`,
                  cached: sheetValue(slip.voluntaryMinor + slip.healthPolicyMinor, 'money'),
                });
                formulas.push({
                  cell: net,
                  build: () => `${gross}-${contributions}-${withheld}-${others}`,
                  cached: sheetValue(slip.netMinor, 'money'),
                });
                // What is left free that month: the summary's own monthly
                // figures below, the same ones "Te queda para gastar" takes off.
                const netRef = cellRef(line, VALUE);
                formulas.push({
                  cell: put(line, EXEMPT_COL, 'computedMoney'),
                  build: () => `${netRef}+${o('otherLeftPerMonthMinor')}-${o('voluntaryOwnPerMonthMinor')}`
                    + `-${o('housingPaidPerMonthMinor')}-${o('savePerMonthMinor')}`,
                  cached: sheetValue(freeOfMonth(slip, result).freeMinor, 'money'),
                });
                payslipFreeCells.push(cellRef(line, EXEMPT_COL));
              });
              break;
            }

            case 'extraWithholding':
              for (let at = 0; at < 4; at++) {
                const concept = inputs.extraWithholdingLabels?.[at];
                const label = fill(text.sheetExtra, { n: at + 1 }) + (concept ? `: ${concept}` : '');
                extraCells.push(input(
                  null, 'money', label, undefined, undefined,
                  inputs.extraWithholdingMinor[at] ?? 0));
              }
              break;

            case 'sources': {
              const caption = next();
              put(caption, LABEL, 'labelBold', { text: text.sourcesTitle });
              for (const source of words.sources) {
                const at = next();
                const cell = put(at, LABEL, 'link');
                for (let col = 1; col <= HINT; col++) put(at, col, 'link');
                merges.push(`A${at}:E${at}`);
                formulas.push({
                  cell,
                  build: () => `HYPERLINK("${quote(source.url)}","${quote(source.label)}")`,
                  cached: source.label,
                });
              }
              break;
            }

            // Bringing figures in from the app has no meaning in a file.
            case 'salaryPrefill':
            case 'yieldsPrefill':
            case 'gmfPrefill':
              break;
          }
          break;
      }
    }
  }

  blank();
  band('note', text.disclaimer);

  const ranges: Ranges = {
    reform: reformCell,
    months: `${monthCells[0]}:${monthCells[monthCells.length - 1]}`,
    extra: `${extraCells[0]}:${extraCells[extraCells.length - 1]}`,
    pay: salaryMonthCells,
    ibc: ibcMonthCells,
    health: healthMonthCells,
    pension: pensionMonthCells,
    solidarity: solidarityMonthCells,
  };

  for (const pending of formulas) {
    pending.cell.content = { formula: pending.build(), cached: pending.cached };
  }

  return {
    spec: {
      name: fill(text.sheetName, { year: inputs.year }),
      // C carries the casilla, and beside each month its IBC; F to I, each
      // month's health, pension, solidarity and their sum; J to M, the
      // withholding's exempt part, the prima, its base and the cesantías.
      columnWidths: [62, 20, 18, 2, 100, 16, 16, 20, 22, 18, 16, 18, 22],
      cells,
      merges,
      rowHeights,
      frozenRows,
      protect: true,
    },
    inputCells,
    resultCells,
    monthCells,
    extraCells,
    payslipMonthCells,
    payslipFreeCells,
    salaryMonthCells,
    contributionMonthCells: {
      health: healthMonthCells, pension: pensionMonthCells, solidarity: solidarityMonthCells,
    },
    reformCell,
    followingCells: [...followingCells, ...salaryMonthCells.filter((_, at) => !monthsOfPay(inputs)[at].overridden)],
  };
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function referenceLine(
  text: TaxText, language: Language, label: string, shown: string, sourced: Sourced,
): string {
  const standing = sourced.standing === 'official' ? text.standingOfficial
    : sourced.standing === 'estimate' ? text.standingEstimate
    : sourced.standing === 'pending' ? text.standingPending
    : fill(text.standingReference, { year: sourced.fromYear });
  return `${label}: ${shown} · ${standing} · ${sourceIn(sourced, language)}`;
}

function money(minor: number): string {
  return formatMoney(minor, 'COP', { shown: true, exact: true });
}

function percent(scaled: number): string {
  return `${(scaled / 10_000).toFixed(2).replace('.', ',')}%`;
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function quote(text: string): string {
  return text.replace(/"/g, '""');
}

function isoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in values ? String(values[name]) : whole);
}
