/**
 * The income-tax simulation: cédula general, Formulario 210.
 *
 * A faithful port of the spreadsheet Jose has been using, line for line, so
 * that every figure it produces can be checked against the one he already
 * trusts. The tests do exactly that: they feed it his own numbers and compare
 * against the values Excel had computed and stored in the file.
 *
 * Three things the spreadsheet could not express, and this does:
 *
 * **What kind of work the income is.** The sheet fixes the contribution base
 * at 70% of the monthly salary and calls that "the general rule for salaried
 * workers". It is not: 70% is the rule for a *salario integral* (Ley 344 de
 * 1996 art. 18). An ordinary salary contributes on the whole of what is
 * constitutive of salary, and someone working by contract contributes on 40%
 * of what they bill — at the full rates, since nobody is paying the other
 * half for them.
 *
 * **The floor and the ceiling on that base.** A contribution base is never
 * below one minimum wage nor above twenty-five, and the solidarity-fund rate
 * rises in steps past sixteen. Both need the minimum wage of the year, which
 * the sheet never asked for.
 *
 * **Which cédula a yield belongs to.** Interest and financial yields are
 * rentas de capital (Casilla 43), not ganancias ocasionales — a ganancia
 * ocasional is a different kind of event entirely: selling an asset held for
 * two years or more, a prize, an inheritance (E.T. arts. 299 and following).
 *
 * Nothing here is confirmed with an accountant. Every rate and cap is an
 * input with a stated default, so a figure that turns out to be wrong is one
 * edit away and never buried in the code.
 */

import {
  RATE_BANDS_CURRENT, SOLIDARITY_CURRENT, WITHHOLDING_BANDS, WITHHOLDING_CAPS, dependentsInsideCap,
  healthStepsOf, rateBandsOf, solidarityOf, stepRate, withholdingBandsOf, type WageSteps,
} from './law';
import type { EmploymentKind, TaxInputs, TaxResult, UvtBand } from './types';

/** Rates and caps are scaled integers: 0.04 is 40_000. Money stays in cents. */
export const RATE_SCALE = 1_000_000;

/** `amount × rate`, rounded to the nearest cent. Never a float in, never out. */
export function applyRate(amountMinor: number, rateScaled: number): number {
  return Math.round((amountMinor * rateScaled) / RATE_SCALE);
}

/**
 * The progressive table of art. 241 E.T., in UVT, as the law stands today.
 * A year under the 2027 reform reads `rateBandsOf` instead (`law.ts`).
 *
 * `plus` is the tax already accumulated by the bands below this one, which the
 * article states rather than leaving to be re-derived — and stating it is what
 * makes each band checkable against the law on its own.
 */
export const RATE_BANDS: readonly UvtBand[] = RATE_BANDS_CURRENT;

/**
 * What each kind of work contributes on, and at what rates.
 *
 * The percentages are the employee's own share for the two salaried kinds:
 * an employer pays 8.5% of health and 12% of pension alongside them, and
 * neither of those is the worker's money or the worker's deduction. Someone
 * working by contract pays the whole of both, which is why the figures look
 * so different for the same income.
 */
export const EMPLOYMENT_DEFAULTS: Record<EmploymentKind, {
  baseShareScaled: number;
  healthScaled: number;
  pensionScaled: number;
}> = {
  // The whole of what is constitutive of salary. Ley 100 de 1993 art. 204.
  ordinary: { baseShareScaled: 1_000_000, healthScaled: 40_000, pensionScaled: 40_000 },
  // 70% of the integral salary. Ley 344 de 1996 art. 18.
  integral: { baseShareScaled: 700_000, healthScaled: 40_000, pensionScaled: 40_000 },
  // 40% of what is billed, at the full rates. Ley 1955 de 2019 art. 244.
  independent: { baseShareScaled: 400_000, healthScaled: 125_000, pensionScaled: 160_000 },
};

/**
 * The solidarity-fund rate, which rises in steps with the base.
 *
 * Ley 797 de 2003 art. 8, amending Ley 100 art. 27: nothing below four minimum
 * wages, 1% from four to sixteen, and then a tenth of a point per wage up to
 * 2%. Returns a scaled rate, so 1% is 10_000.
 *
 * With no minimum wage on record the steps cannot be worked out at all, and
 * the honest answer is the rate the user typed rather than a guess: that is
 * what `typedScaled` is for.
 */
export function solidarityRateScaled(
  monthlyBaseMinor: number,
  minimumWageMinor: number,
  typedScaled: number,
  table: WageSteps = SOLIDARITY_CURRENT,
): number {
  if (minimumWageMinor <= 0) return typedScaled;
  return stepRate(monthlyBaseMinor / minimumWageMinor, table);
}

/**
 * The monthly contribution base.
 *
 * A share of the income, then held between one minimum wage and twenty-five.
 * Both bounds are skipped when no minimum wage is on record, because a bound
 * invented from nothing is worse than no bound: it would quietly change the
 * figure the user is checking against their payslip.
 */
export function contributionBase(
  monthlyIncomeMinor: number,
  shareScaled: number,
  minimumWageMinor: number,
  /** Added after the share and before the floor and ceiling: the non-salary excess. */
  addedMinor = 0,
): number {
  // No income, no contributions. The floor is for a salary below the minimum,
  // not for the absence of one - applied to zero it charged health and pension
  // on money never earned and pushed the renta líquida below zero.
  if (monthlyIncomeMinor + addedMinor <= 0) return 0;
  const share = applyRate(monthlyIncomeMinor, shareScaled) + addedMinor;
  if (minimumWageMinor <= 0) return share;
  return Math.min(Math.max(share, minimumWageMinor), minimumWageMinor * CONTRIBUTION_CEILING_WAGES);
}

/*
 * The fixed figures of the law the simulation leans on, named once.
 *
 * The exported spreadsheet writes its formulas from these same constants, so
 * the file and the screen cannot drift apart by one of them being edited and
 * the other not.
 */

/**
 * The solidarity-fund steps, Ley 797 de 2003 art. 8: below each number of
 * minimum wages, the rate that applies. At or above the last, the top rate.
 */
export const SOLIDARITY_STEPS: readonly { belowWages: number; rateScaled: number }[] =
  SOLIDARITY_CURRENT.steps.map(step => ({ belowWages: step.limit, rateScaled: step.rateScaled }));
export const SOLIDARITY_TOP_RATE_SCALED = SOLIDARITY_CURRENT.topScaled;

/** A contribution base never goes above twenty-five minimum wages. */
export const CONTRIBUTION_CEILING_WAGES = 25;

/**
 * Non-salary payments are free of contributions only up to 40% of the whole
 * pay; what passes it counts for the base. Ley 1393 de 2010 art. 30.
 */
export const NON_SALARY_FREE_SHARE_SCALED = 400_000;

/** The deduction for a dependent: 10% of gross labour income, art. 387 E.T. */
export const DEPENDENT_DEDUCTION_SHARE_SCALED = 100_000;

/** Housing interest deducted at most 1,200 UVT a year, art. 119 E.T. */
export const HOUSING_INTEREST_CAP_UVT = 1200;

/** 1% of purchases backed by an electronic invoice, art. 336 num. 5 E.T. */
export const E_INVOICE_SHARE_SCALED = 10_000;

/** Dependents counted for the 72 UVT deduction, art. 336 E.T. */
export const MAX_DEPENDENTS = 4;

/** Intereses sobre cesantías: 12% a year of the cesantías (Ley 52 de 1975). */
export const SEVERANCE_INTEREST_SCALED = 120_000;

/**
 * Art. 206 num. 4 E.T.: the share of the cesantías and their interest that is
 * exempt, by the average monthly salary of the last six months in UVT. Each
 * limit is the top of its step ("no exceda"); above the last, nothing is
 * exempt. The share applies to the whole amount, not by layers.
 */
export const SEVERANCE_EXEMPT_STEPS: readonly { upToUvt: number; shareScaled: number }[] = [
  { upToUvt: 350, shareScaled: 1_000_000 },
  { upToUvt: 410, shareScaled: 900_000 },
  { upToUvt: 470, shareScaled: 800_000 },
  { upToUvt: 530, shareScaled: 600_000 },
  { upToUvt: 590, shareScaled: 400_000 },
  { upToUvt: 650, shareScaled: 200_000 },
];

/** The exempt share of art. 206 num. 4 for an average monthly salary. */
export function severanceExemptShare(averageSalaryMinor: number, uvtMinor: number): number {
  if (uvtMinor <= 0) return RATE_SCALE;
  const inUvt = averageSalaryMinor / uvtMinor;
  return SEVERANCE_EXEMPT_STEPS.find(step => inUvt <= step.upToUvt)?.shareScaled ?? 0;
}

/** What an ordinary salary carries beside its monthly pay, typed or worked out. */
export interface Benefits {
  primaMinor: number;
  severanceMinor: number;
  severanceInterestMinor: number;
  averageSalaryMinor: number;
  exemptShareScaled: number;
  exemptMinor: number;
}

/** The inputs this file works out by itself while nobody has typed them. */
export const BENEFIT_KEYS = [
  'servicePrimaMinor', 'severanceMinor', 'severanceInterestMinor', 'severanceAverageSalaryMinor',
  'previousMonthlySalaryMinor',
] as const;

/** Last year's monthly salary as the app takes it: typed, else this year's salary part. */
export function previousSalaryOf(input: TaxInputs): number {
  return Math.max(input.previousMonthlySalaryMinor ?? salaryPartOf(input, input.monthlySalaryMinor), 0);
}

/** Last year's kind of work: as typed, else this year's. */
export function previousEmploymentOf(input: TaxInputs): EmploymentKind | 'none' {
  return input.previousEmployment ?? input.employment;
}

/**
 * Whether cesantías and their interest arrive this year: only after a year
 * with an ordinary salary. They are consigned in February and paid in
 * January for the year before (art. 27 E.T.).
 */
export function receivesSeverance(input: TaxInputs): boolean {
  return previousEmploymentOf(input) === 'ordinary';
}

/** Of a month's pay, the salary: without the agreed non-salary payments. */
function salaryPartOf(input: TaxInputs, payMinor: number): number {
  return payMinor - Math.min(Math.max(input.nonSalaryMonthlyMinor ?? 0, 0), Math.max(payMinor, 0));
}

/**
 * The prima of this year, and the cesantías and their interest received this
 * year, which are LAST year's (art. 27 E.T.).
 *
 * Worked out when not typed, from the salary on the form (never the
 * non-salary payments, which are no base for them, CST art. 128):
 * - the prima, only with an ordinary salary this year: each semester's
 *   salary over 12 - what CST art. 306's salary x days / 360 comes to - so
 *   the twelve months' salary over 12;
 * - the cesantías, only after an ordinary salary last year: a month of last
 *   year's salary (or this year's, while last year's is not typed). After an
 *   integral salary, independent work or no work, nothing - typed or not;
 * - their interest is 12% of them;
 * - the average of the last six months is the usual monthly salary.
 */
export function benefitsOf(input: TaxInputs, months: readonly MonthOfPay[] = monthsOfPay(input)): Benefits {
  const usualSalaryMinor = Math.max(salaryPartOf(input, input.monthlySalaryMinor), 0);
  const primaMinor = input.employment !== 'ordinary' ? 0 : input.servicePrimaMinor ?? Math.round(
    months.reduce((total, month) => total + Math.max(salaryPartOf(input, month.payMinor), 0), 0) / 12);
  if (!receivesSeverance(input)) {
    return {
      primaMinor, severanceMinor: 0, severanceInterestMinor: 0,
      averageSalaryMinor: 0, exemptShareScaled: 0, exemptMinor: 0,
    };
  }
  const severanceMinor = input.severanceMinor ?? previousSalaryOf(input);
  const severanceInterestMinor = input.severanceInterestMinor
    ?? applyRate(severanceMinor, SEVERANCE_INTEREST_SCALED);
  const averageSalaryMinor = input.severanceAverageSalaryMinor ?? usualSalaryMinor;
  const exemptShareScaled = severanceExemptShare(averageSalaryMinor, input.uvtMinor);
  return {
    primaMinor, severanceMinor, severanceInterestMinor, averageSalaryMinor, exemptShareScaled,
    exemptMinor: applyRate(severanceMinor + severanceInterestMinor, exemptShareScaled),
  };
}

/**
 * One month of payroll withholding, procedimiento 1 (art. 385 E.T., art.
 * 1.2.4.1.3 DUR 1625 de 2016), as the app works it out.
 */
export interface MonthWithholding {
  /** The month's pay: the salary of that month, the only figure the month's table is applied to. */
  incomeMinor: number;
  /** Half the legal prima, in June and December: withheld apart from the pay. */
  primaMinor: number;
  /** The cesantías' interest, paid in January: no withholding (art. 1.2.4.1.11 DUR). */
  interestMinor: number;
  /** The cesantías consigned to the fund in February: no withholding either. */
  severanceMinor: number;
  contributionsMinor: number;
  /** Pay less the contributions (ingresos no constitutivos de renta). */
  netMinor: number;
  dependentMinor: number;
  healthPolicyMinor: number;
  housingMinor: number;
  voluntaryMinor: number;
  labourExemptMinor: number;
  /** Deductions and exempt income of the pay, after the 40% and 1,340/12 UVT cap. */
  cappedMinor: number;
  baseMinor: number;
  baseUvt: number;
  /** The pay's withholding, by the table of art. 383. */
  salaryWorkedMinor: number;
  /** The prima's 25% exempt, within what the pay left of the month's 790/12 UVT. */
  primaExemptMinor: number;
  primaBaseMinor: number;
  primaBaseUvt: number;
  /** The prima's own withholding, by the same table applied to the prima alone. */
  primaWorkedMinor: number;
  /** What the app works out for the month (pay and prima), to the peso. */
  workedMinor: number;
  /** What counts: the figure typed for the month, else the app's. */
  withheldMinor: number;
  typed: boolean;
}

/** The half of the prima paid in June (5) and December (11): June's rounded, December the rest. */
export function primaOfMonth(primaMinor: number, month: number): number {
  const june = Math.round(primaMinor / 2);
  return month === 5 ? june : month === 11 ? primaMinor - june : 0;
}

/**
 * What the table of art. 383 withholds on a base in pesos, to the peso: the
 * reform's table (from 65 UVT) or today's.
 */
function tableOf(baseMinor: number, uvt: number, bands: readonly UvtBand[] = WITHHOLDING_BANDS): number {
  if (baseMinor <= 0 || uvt === 0) return 0;
  return Math.round(taxInUvt(baseMinor / uvt, bands) * uvt / 100) * 100;
}

/**
 * The payroll withholding of each month, by procedimiento 1 (arts. 383,
 * 385, 387 and 388 E.T.; arts. 1.2.4.1.3, 1.2.4.1.6 and 1.2.4.1.11 DUR 1625
 * de 2016), read from the decree on 2026-12-16:
 * - the month's table is applied to the month's PAY alone. The legal prima,
 *   the cesantías and their interest are left out of it (art. 385);
 * - the pay less that month's own contributions (health by the scenario, the
 *   solidarity fund by the month's law);
 * - deductions of the month: 10% of the pay for a dependent to 32 UVT,
 *   prepaid health to 16 UVT, housing interest to 100 UVT, a twelfth of each
 *   year's figure; voluntary contributions through payroll, to 30% of the
 *   month's pay and 3,800/12 UVT;
 * - the 25% on what is left, to 790/12 UVT; all of it to 40% of the month's
 *   net and 1,340/12 UVT; the base through the table, to the peso;
 * - the prima, in June and in December, is withheld APART: "el valor a
 *   retener es el que figure frente al intervalo al cual corresponda la
 *   respectiva prima" (art. 385, last paragraph), its 25% exempt (DIAN Oficio
 *   68294 de 2013) within what the pay left of the month's 790/12 UVT and
 *   1,340/12 UVT (the limits are one per month, shared);
 * - the cesantías and their interest carry no withholding at all ("en ningún
 *   caso ... estarán sujetos a retención en la fuente", art. 1.2.4.1.11 DUR):
 *   they are shown in their month only as money received.
 * The same caps with or without the reform (`WITHHOLDING_CAPS`); the table is
 * the reform's under it (`withholdingBandsOf`, from 65 UVT).
 */
export function withholdingOf(
  input: TaxInputs,
  months: readonly MonthOfPay[] = monthsOfPay(input),
  benefits: Benefits = benefitsOf(input, months),
): MonthWithholding[] {
  const uvt = input.uvtMinor;
  const bands = withholdingBandsOf(input);
  const monthlyCap = (uvts: number) => Math.round((uvts * uvt) / 12);
  return months.map((month, at) => {
    const primaMinor = primaOfMonth(benefits.primaMinor, at);
    const interestMinor = at === 0 ? benefits.severanceInterestMinor : 0;
    const severanceMinor = at === 1 ? benefits.severanceMinor : 0;
    const incomeMinor = month.payMinor;
    const contributionsMinor = month.contributionsMinor;
    const netMinor = incomeMinor - contributionsMinor;
    const dependentMinor = input.dependents > 0
      ? Math.min(applyRate(Math.max(incomeMinor, 0), DEPENDENT_DEDUCTION_SHARE_SCALED), input.dependentMonthlyCapUvt * uvt)
      : 0;
    const healthPolicyMinor = Math.min(Math.round(input.healthPolicyMinor / 12), input.healthPolicyCapUvt * uvt);
    const housingMinor = Math.min(Math.round(input.housingInterestMinor / 12), WITHHOLDING_CAPS.housingMonthlyUvt * uvt);
    const voluntaryMinor = Math.min(
      Math.round(input.voluntaryPayrollMinor / 12),
      applyRate(Math.max(incomeMinor, 0), input.voluntaryIncomeShareScaled),
      monthlyCap(input.voluntaryCapUvt),
    );
    const deductionsMinor = dependentMinor + healthPolicyMinor + housingMinor;
    const labourExemptMinor = Math.min(
      applyRate(Math.max(netMinor - deductionsMinor - voluntaryMinor, 0), input.labourExemptScaled),
      monthlyCap(WITHHOLDING_CAPS.labourExemptCapUvt),
    );
    const cappedMinor = Math.min(
      deductionsMinor + voluntaryMinor + labourExemptMinor,
      applyRate(Math.max(netMinor, 0), input.globalCapScaled),
      monthlyCap(WITHHOLDING_CAPS.globalCapUvt),
    );
    const baseMinor = Math.max(netMinor - cappedMinor, 0);
    const baseUvt = uvt === 0 ? 0 : baseMinor / uvt;
    const salaryWorkedMinor = incomeMinor <= 0 ? 0 : tableOf(baseMinor, uvt, bands);

    const primaExemptMinor = primaMinor <= 0 ? 0 : Math.max(Math.min(
      applyRate(primaMinor, input.labourExemptScaled),
      applyRate(primaMinor, input.globalCapScaled),
      monthlyCap(WITHHOLDING_CAPS.labourExemptCapUvt) - labourExemptMinor,
      monthlyCap(WITHHOLDING_CAPS.globalCapUvt) - cappedMinor,
    ), 0);
    const primaBaseMinor = Math.max(primaMinor - primaExemptMinor, 0);
    const primaBaseUvt = uvt === 0 ? 0 : primaBaseMinor / uvt;
    const primaWorkedMinor = tableOf(primaBaseMinor, uvt, bands);

    const workedMinor = salaryWorkedMinor + primaWorkedMinor;
    const typedMinor = input.monthlyWithholdingMinor[at];
    const typed = typedMinor !== null && typedMinor !== undefined;
    return {
      incomeMinor, primaMinor, interestMinor, severanceMinor, contributionsMinor, netMinor, dependentMinor,
      healthPolicyMinor, housingMinor, voluntaryMinor, labourExemptMinor, cappedMinor, baseMinor,
      baseUvt, salaryWorkedMinor, primaExemptMinor, primaBaseMinor, primaBaseUvt, primaWorkedMinor,
      workedMinor, withheldMinor: typed ? typedMinor : workedMinor, typed,
    };
  });
}

/**
 * One month's payslip (colilla): what the employer pays that month and what
 * it takes off, as the app works it out (Jose, 2026-12-24: "mostrar primero
 * lo que llegara tal cual en la colilla ... las primas solo llegan en junio y
 * diciembre"). The yearly figures of "Lo que te queda cada mes" are these
 * twelve months averaged; this is the month as it reaches the account.
 */
export interface PayslipMonth {
  /** The month's salary (`MonthOfPay.payMinor`). */
  payMinor: number;
  /** Half the legal prima, in June and December only. */
  primaMinor: number;
  /** The cesantías' interest, in January only. The cesantías go to the fund and are never here. */
  interestMinor: number;
  /** "Otros ingresos laborales" spread evenly over the months worked. */
  otherMinor: number;
  /** pay + prima + interest + other. */
  grossMinor: number;
  contributionsMinor: number;
  /** The month's withholding: the payslip's figure if typed, else the app's (pay and prima). */
  withheldMinor: number;
  /** Payroll voluntary contributions, as typed, spread over the months worked. */
  voluntaryMinor: number;
  /** Prepaid health and health policies, as typed, spread over the months worked. */
  healthPolicyMinor: number;
  /** What reaches the account: gross less everything taken off. */
  netMinor: number;
}

/** The usual payslip of the year: the figure most months share, and how many share it. */
export interface UsualPayslip {
  netMinor: number;
  /** The first month (0 = January) that pays it. */
  month: number;
  /** How many months of the year pay exactly this. */
  count: number;
}

/**
 * A yearly figure spread evenly over the months worked, each its share to the
 * cent (the spreadsheet does the same with ROUND, so the two agree).
 */
function spreadOver(totalMinor: number, worked: readonly boolean[]): number[] {
  const count = worked.filter(Boolean).length;
  if (count === 0 || totalMinor === 0) return worked.map(() => 0);
  const share = Math.round(totalMinor / count);
  return worked.map(on => (on ? share : 0));
}

/**
 * The twelve payslips of the year, January first, from the same months the
 * rest of the simulator works with (`monthsOfPay`, `benefitsOf`,
 * `withholdingOf`), so the twelve add up to the year: their average is
 * "Te queda de tu salario" (`payrollLeftPerMonthMinor`) to the rounding.
 * Only employees have a payslip; an independent gets an empty list.
 */
export function payslipOf(input: TaxInputs): PayslipMonth[] {
  if (input.employment === 'independent') return [];
  const months = monthsOfPay(input);
  const benefits = benefitsOf(input, months);
  const withholding = withholdingOf(input, months, benefits);
  const worked = months.map(month => month.payMinor > 0);
  const other = spreadOver(input.otherLabourIncomeMinor, worked);
  const voluntary = spreadOver(input.voluntaryPayrollMinor, worked);
  const health = spreadOver(input.healthPolicyMinor, worked);
  return months.map((month, at) => {
    const primaMinor = withholding[at].primaMinor;
    const interestMinor = withholding[at].interestMinor;
    const grossMinor = month.payMinor + primaMinor + interestMinor + other[at];
    const contributionsMinor = month.contributionsMinor;
    const withheldMinor = withholding[at].withheldMinor;
    return {
      payMinor: month.payMinor, primaMinor, interestMinor, otherMinor: other[at], grossMinor,
      contributionsMinor, withheldMinor, voluntaryMinor: voluntary[at], healthPolicyMinor: health[at],
      netMinor: grossMinor - contributionsMinor - withheldMinor - voluntary[at] - health[at],
    };
  });
}

/** What is left free in a month once the person's own payments are taken off its payslip. */
export interface MonthFree {
  /** What the other income adds a month, less what was withheld from it (the year's average). */
  otherMinor: number;
  /** Voluntary contributions paid outside the payroll, a month. */
  voluntaryOwnMinor: number;
  /** Housing or ICETEX interest paid, a month. */
  housingMinor: number;
  /** What is set aside each month for the income tax. */
  saveMinor: number;
  /** The payslip's net plus the other income, less the three above. */
  freeMinor: number;
}

/**
 * A month's payslip turned into what is left free that month (Jose,
 * 2026-12-24: "cuanto me va quedar neto neto de acuerdo a ese mes y quitando
 * lo que ahorro para impuesto de renta, lo que paso a pensión voluntaria").
 * The payslip is that month's own; the rest are the same monthly figures
 * "Te queda para gastar cada mes" takes off, so the twelve months average to
 * `leftPerMonthMinor` to the rounding.
 */
export function freeOfMonth(
  slip: Pick<PayslipMonth, 'netMinor'>,
  result: Pick<TaxResult, 'otherLeftPerMonthMinor' | 'voluntaryOwnPerMonthMinor' | 'housingPaidPerMonthMinor' | 'savePerMonthMinor'>,
): MonthFree {
  const otherMinor = result.otherLeftPerMonthMinor;
  const voluntaryOwnMinor = result.voluntaryOwnPerMonthMinor;
  const housingMinor = result.housingPaidPerMonthMinor;
  const saveMinor = result.savePerMonthMinor;
  return {
    otherMinor, voluntaryOwnMinor, housingMinor, saveMinor,
    freeMinor: slip.netMinor + otherMinor - voluntaryOwnMinor - housingMinor - saveMinor,
  };
}

/**
 * The payslip of a usual month: among the months worked with no prima and no
 * cesantías' interest, the net most of them share (the earliest on a tie).
 * Null when no such month exists.
 */
export function usualPayslipOf(months: readonly PayslipMonth[]): UsualPayslip | null {
  const counts = new Map<number, UsualPayslip>();
  months.forEach((month, at) => {
    if (month.payMinor <= 0 || month.primaMinor > 0 || month.interestMinor > 0) return;
    const seen = counts.get(month.netMinor);
    if (seen) seen.count++;
    else counts.set(month.netMinor, { netMinor: month.netMinor, month: at, count: 1 });
  });
  let best: UsualPayslip | null = null;
  for (const one of counts.values()) {
    if (!best || one.count > best.count || (one.count === best.count && one.month < best.month)) best = one;
  }
  return best;
}

/** The tax owed on a base expressed in UVT, by the table of art. 241. */
export function taxInUvt(baseUvt: number, bands: readonly UvtBand[] = RATE_BANDS): number {
  let owed = 0;
  for (const band of bands) {
    if (baseUvt <= band.fromUvt) break;
    owed = ((baseUvt - band.fromUvt) * band.rateScaled) / RATE_SCALE + band.plusUvt;
  }
  return owed;
}

/** One month of pay and what it contributes. */
export interface MonthOfPay {
  payMinor: number;
  /** True when this month's pay was typed apart from the usual salary. */
  overridden: boolean;
  /** Of the non-salary payments, the part over 40% of this month's pay. */
  nonSalaryExcessMinor: number;
  baseMinor: number;
  healthRateScaled: number;
  pensionRateScaled: number;
  solidarityRateScaled: number;
  /** True when that month's rate was typed apart from the usual one. */
  healthTyped: boolean;
  pensionTyped: boolean;
  solidarityTyped: boolean;
  healthMinor: number;
  pensionMinor: number;
  solidarityMinor: number;
  contributionsMinor: number;
}

/**
 * The health rate a month's IBC carries when nothing was typed: the kind of
 * work's flat rate, or, under the 2027 reform, its step of the IBC in minimum
 * wages (with no minimum wage on record, the first step).
 */
export function usualHealthRate(input: TaxInputs, baseMinor: number): number {
  const steps = healthStepsOf(input, input.employment);
  if (!steps) return EMPLOYMENT_DEFAULTS[input.employment].healthScaled;
  if (input.minimumWageMinor <= 0) return steps.steps[0]?.rateScaled ?? steps.topScaled;
  return stepRate(baseMinor / input.minimumWageMinor, steps);
}

/** What a month paid `payMinor` contributes, by the rules of the kind of work. */
export function monthOfPay(
  input: TaxInputs, payMinor: number, overridden = false, month: number | null = null,
): MonthOfPay {
  const rules = EMPLOYMENT_DEFAULTS[input.employment];

  // An employee may be paid part of the salary as agreed non-salary payments.
  // They are income all the same (casilla 32 counts the whole pay), but only
  // what passes 40% of the pay is contributed on. Someone working by contract
  // has no such split: the 40% of what they bill is their base already.
  const employee = input.employment !== 'independent';
  const nonSalaryMinor = employee
    ? Math.min(Math.max(input.nonSalaryMonthlyMinor ?? 0, 0), Math.max(payMinor, 0))
    : 0;
  const nonSalaryExcessMinor = Math.max(
    nonSalaryMinor - applyRate(payMinor, NON_SALARY_FREE_SHARE_SCALED), 0);

  const baseMinor = contributionBase(
    payMinor - nonSalaryMinor,
    input.baseShareScaled ?? rules.baseShareScaled,
    input.minimumWageMinor,
    nonSalaryExcessMinor,
  );
  const typed = (list?: readonly (number | null)[]) => {
    const value = month === null ? null : list?.[month];
    return value === null || value === undefined ? null : value;
  };
  const healthTyped = typed(input.monthlyHealthOverridesScaled);
  const pensionTyped = typed(input.monthlyPensionOverridesScaled);
  const solidarityTyped = typed(input.monthlySolidarityOverridesScaled);
  const solidarityScaled = solidarityTyped
    ?? solidarityRateScaled(baseMinor, input.minimumWageMinor, input.solidarityScaled,
      solidarityOf(input, month));
  const healthRateScaled = healthTyped ?? input.healthScaled ?? usualHealthRate(input, baseMinor);
  const pensionRateScaled = pensionTyped ?? input.pensionScaled ?? rules.pensionScaled;
  const healthMinor = applyRate(baseMinor, healthRateScaled);
  const pensionMinor = applyRate(baseMinor, pensionRateScaled);
  const solidarityMinor = applyRate(baseMinor, solidarityScaled);

  return {
    payMinor, overridden, nonSalaryExcessMinor, baseMinor, healthRateScaled, pensionRateScaled,
    healthTyped: healthTyped !== null, pensionTyped: pensionTyped !== null,
    solidarityTyped: solidarityTyped !== null,
    solidarityRateScaled: solidarityScaled, healthMinor, pensionMinor, solidarityMinor,
    contributionsMinor: healthMinor + pensionMinor + solidarityMinor,
  };
}

/**
 * The pay of a month as the form reads it: the one typed for that month,
 * else the usual salary while the month is within the months worked (counted
 * from January), else nothing.
 */
export function payOfMonth(input: TaxInputs, month: number): { payMinor: number; overridden: boolean } {
  const typed = input.monthlySalaryOverridesMinor?.[month];
  if (typed !== null && typed !== undefined) return { payMinor: typed, overridden: true };
  return { payMinor: month < input.monthsWorked ? input.monthlySalaryMinor : 0, overridden: false };
}

/** The twelve months of the year, January first. */
export function monthsOfPay(input: TaxInputs): MonthOfPay[] {
  return Array.from({ length: 12 }, (_, month) => {
    const { payMinor, overridden } = payOfMonth(input, month);
    return monthOfPay(input, payMinor, overridden, month);
  });
}

/**
 * The whole simulation, in the order the form asks for it.
 *
 * Every line of the result is named for what it is rather than for the cell it
 * came from, and carries the box of Formulario 210 it maps to, so the screen
 * can say where each figure ends up without knowing any of this.
 */
export function simulate(input: TaxInputs): TaxResult {
  const uvt = input.uvtMinor;

  // ---- 1. Rentas de trabajo ------------------------------------------------

  // Month by month: the IBC is a monthly figure, so a month paid differently
  // contributes differently (Jose, 2026-12-08). The usual month is what the
  // single figures on the form describe; months past twelve - if anyone
  // types more - count at the usual pay, as they always did.
  const usual = monthOfPay(input, input.monthlySalaryMinor);
  const months = monthsOfPay(input);
  const extraMonths = Math.max(input.monthsWorked - 12, 0);
  const sum = (pick: (month: MonthOfPay) => number) =>
    months.reduce((total, month) => total + pick(month), 0) + pick(usual) * extraMonths;

  // An ordinary salary also pays the prima, and after an ordinary year the
  // cesantías and their interest arrive (last year's): all of it casilla 32,
  // none of it contributed on (none is part of the IBC).
  const benefits = benefitsOf(input, months);
  const grossLabourMinor = sum(month => month.payMinor) + input.otherLabourIncomeMinor
    + benefits.primaMinor + benefits.severanceMinor + benefits.severanceInterestMinor;
  const employee = input.employment !== 'independent';
  const monthlyBaseMinor = usual.baseMinor;
  const nonSalaryExcessMinor = usual.nonSalaryExcessMinor;
  const fspScaled = usual.solidarityRateScaled;

  const healthMinor = sum(month => month.healthMinor);
  const pensionMinor = sum(month => month.pensionMinor);
  const solidarityMinor = sum(month => month.solidarityMinor);

  const contributionsMinor = healthMinor + pensionMinor + solidarityMinor;
  const labourNetMinor = grossLabourMinor - contributionsMinor;

  // ---- 2. Rentas de capital (casillas 58 to 61) ----------------------------

  // Casilla 58 is what was typed or brought in from the app, plus the yields
  // and the cashback the app has no record of, typed apart so bringing the
  // app's figures in again never writes over them (Jose, 2026-12-30). Typed
  // yields are financial yields, so they carry the inflationary component.
  const typedYieldMinor = Math.max(input.typedYieldMinor ?? 0, 0);
  const capitalTotalMinor = input.capitalIncomeMinor + typedYieldMinor + Math.max(input.typedCashbackMinor ?? 0, 0);
  const financialYieldAllMinor = input.financialYieldMinor + typedYieldMinor;

  // Casilla 59: the componente inflacionario of the financial yields is not
  // income (E.T. arts. 38-41). The spreadsheet left it as a note to subtract by
  // hand and carried a guess of it as costs of rentas no laborales; on the real
  // return it is its own box, and Jose's 2025 return has it there. Only the
  // financial yields carry it - cashback and rents do not - and it can never
  // exceed the gross income it is part of.
  // Either worked out from the yields and the year's percentage, or written
  // down as the certificate states it. Either way it can never exceed the
  // gross income it is part of.
  const capitalNonTaxableMinor = Math.min(
    input.capitalNonTaxableTyped
      ? input.capitalNonTaxableTypedMinor
      : applyRate(financialYieldAllMinor, input.inflationaryScaled),
    capitalTotalMinor,
  );

  // Casilla 61 is "the positive result" of 58 - 59 - 60, per the DIAN's
  // instructions for the form.
  const capitalNetMinor = Math.max(
    capitalTotalMinor - capitalNonTaxableMinor - input.capitalCostsMinor, 0);

  // ---- 2b. Rentas de trabajo sin relacion laboral (casillas 43 to 46) ------
  //
  // Casilla 46 is "the positive result" of 43 - 44 - 45, the same shape the
  // DIAN's instructions give every other column of the cedula.
  const feeNetMinor = Math.max(
    input.feeIncomeMinor - input.feeNonTaxableMinor - input.feeCostsMinor, 0);

  // ---- 3. Rentas no laborales (casillas 74 to 78) --------------------------

  const otherNetMinor = input.otherIncomeMinor - input.otherCostsMinor;

  // The cedula general is the four columns added up: casilla 91 is 42 + 57 +
  // 73 + 90. The ECE income of casilla 62 joins the capital column, which is
  // where the form adds it.
  const generalNetMinor = labourNetMinor + feeNetMinor
    + capitalNetMinor + input.passiveCapitalMinor + otherNetMinor;

  // ---- 4. Exempt income and deductions, against the 40% / 1,340 UVT cap ----
  //
  // Read against the DIAN's own instructions for form 210 (AG 2025) and
  // Decreto 2231 de 2023 (2026-12-14). Each item is first held to its own
  // limit, then all of them together to the 40% / 1,340 UVT cap.

  const grossAllMinor = grossLabourMinor + input.feeIncomeMinor + capitalTotalMinor + input.otherIncomeMinor;

  // AFC, FVP and AVC are exempt only up to 30% of the year's income and
  // 3,800 UVT (arts. 126-1 and 126-4 E.T.): what passes it is not exempt.
  const voluntaryMinor = input.voluntaryPayrollMinor + input.voluntaryOwnMinor;
  const voluntaryCeilingMinor = Math.min(
    input.voluntaryCapUvt * uvt,
    applyRate(grossAllMinor, input.voluntaryIncomeShareScaled),
  );
  const voluntaryExemptMinor = Math.min(voluntaryMinor, voluntaryCeilingMinor);

  // Housing interest: at most 1,200 UVT a year (art. 119 E.T.).
  const housingDeductionMinor = Math.min(input.housingInterestMinor, HOUSING_INTEREST_CAP_UVT * uvt);

  const healthPolicyMinor = Math.min(
    input.healthPolicyMinor, input.healthPolicyCapUvt * uvt * 12);

  // Half of the 4x1000 paid in the year, certified by the banks, whether or
  // not it bears on the work (art. 115 E.T.). A deduction of the cédula
  // general, so inside the 40% / 1,340 UVT cap, taken here in the labour
  // column (Jose, 2026-12-30).
  const gmfTotalMinor = Math.max(input.gmfPaidMinor ?? 0, 0) + Math.max(input.gmfTypedMinor ?? 0, 0);
  const gmfDeductionMinor = Math.round(gmfTotalMinor / 2);

  // Cesantías and their interest exempt by art. 206 num. 4. Inside the 40%
  // cap (DIAN, Concepto 17371 de 2025).
  const severanceExemptMinor = benefits.exemptMinor;

  const capMinor = Math.min(
    applyRate(generalNetMinor, input.globalCapScaled),
    input.globalCapUvt * uvt,
  );

  // The 25% of art. 206 num. 10 is worked out "una vez se detraiga del valor
  // total de los pagos laborales ... los ingresos no constitutivos de renta,
  // las deducciones y las demas rentas exentas", and never on the cesantias
  // (DIAN's instructions for casilla 36). So its base is the labour net (the
  // contributions are the ingresos no constitutivos) less the cesantías whole,
  // less the exempt part of their interest, the voluntary contributions, the
  // labour column's deductions and the 10% for a dependent. The 72 UVT per
  // dependent and the 1% of electronic invoices are not taken off: the form
  // adds them at the cedula's level (casillas 139 and 28), after the column.
  // Fees with no costs claimed may take it too (art. 206 par. 5; Decreto
  // 2231 de 2023): one 790 UVT limit for both.
  const interestExemptMinor = severanceExemptMinor - applyRate(benefits.severanceMinor, benefits.exemptShareScaled);
  const feeTakesExemptMinor = input.feeCostsMinor > 0 ? 0 : feeNetMinor;
  const workNetMinor = labourNetMinor + feeNetMinor;
  const exemptCapMinor = input.labourExemptCapUvt * uvt;
  // Everything the 25% base loses but the 10% for a dependent.
  const takenBeforeTenMinor = benefits.severanceMinor + interestExemptMinor + voluntaryExemptMinor
    + housingDeductionMinor + healthPolicyMinor + input.otherDeductionsMinor + gmfDeductionMinor;

  // Dependents (art. 387 and art. 336 num. 3 E.T.; Decreto 2231 de 2023): the
  // 10% needs at least one dependent; the 72 UVT go outside the cap, up to
  // four dependents and never above the labour columns' renta liquida
  // ordinaria (casillas 42 + 57). An employee takes both for the same
  // dependent. Someone without an employment relationship takes only one of
  // the two per dependent: the 10% for one and 72 UVT for each of the others,
  // or 72 UVT for all - the app takes whichever lowers the tax more.
  const tenAvailableMinor = input.dependents > 0
    ? Math.min(
        applyRate(grossLabourMinor, DEPENDENT_DEDUCTION_SHARE_SCALED),
        input.dependentMonthlyCapUvt * uvt * 12)
    : 0;
  const counted = Math.min(Math.max(input.dependents, 0), MAX_DEPENDENTS);
  // Under the 2027 reform they are 36 UVT, outside the cap unless
  // `DEPENDENTS_INSIDE_CAP_REFORM` says otherwise.
  const inside = dependentsInsideCap(input);
  const withTen = (tenMinor: number, count: number) => {
    const exemptBaseMinor = labourNetMinor + feeTakesExemptMinor - takenBeforeTenMinor - tenMinor;
    const labourExempt = Math.min(applyRate(Math.max(exemptBaseMinor, 0), input.labourExemptScaled), exemptCapMinor);
    const inCap = inside ? count * input.dependentUvt * uvt : 0;
    const beforeCap = voluntaryExemptMinor + housingDeductionMinor + severanceExemptMinor
      + labourExempt + healthPolicyMinor + input.otherDeductionsMinor + gmfDeductionMinor + tenMinor + inCap;
    const capped = Math.min(beforeCap, capMinor);
    const dependents = inside ? 0
      : Math.min(count * input.dependentUvt * uvt, Math.max(workNetMinor - capped, 0));
    return { tenMinor, exemptBaseMinor, labourExempt, inCap, beforeCap, capped, dependents };
  };
  let chosen = withTen(tenAvailableMinor, counted);
  if (!employee) {
    const ten = withTen(tenAvailableMinor, tenAvailableMinor > 0 ? Math.min(Math.max(input.dependents - 1, 0), MAX_DEPENDENTS) : counted);
    const uvtOnly = withTen(0, counted);
    chosen = ten.capped + ten.dependents >= uvtOnly.capped + uvtOnly.dependents ? ten : uvtOnly;
  }
  const dependentDeductionMinor = chosen.tenMinor;
  const labourExemptBaseMinor = chosen.exemptBaseMinor;
  const labourExemptMinor = chosen.labourExempt;
  const beforeCapMinor = chosen.beforeCap;
  const cappedMinor = chosen.capped;

  // ---- 5. Deductions that do not compete for that cap ----------------------

  const dependentsMinor = chosen.dependents;
  const dependentsInCapMinor = chosen.inCap;
  const eInvoiceMinor = Math.min(
    applyRate(input.eInvoicePurchasesMinor, E_INVOICE_SHARE_SCALED),
    input.eInvoiceCapUvt * uvt,
  );

  const deductionsMinor = cappedMinor + dependentsMinor + eInvoiceMinor;

  // ---- The tax itself ------------------------------------------------------

  const taxableMinor = generalNetMinor - deductionsMinor;
  const taxableUvt = uvt === 0 ? 0 : taxableMinor / uvt;
  const taxMinor = Math.round(taxInUvt(taxableUvt, rateBandsOf(input)) * uvt) + input.occasionalTaxMinor;

  // ---- Withholding and what is left to pay --------------------------------

  // Each month as typed, or as procedimiento 1 works it out (`withholdingOf`).
  const monthlyWithheldMinor = withholdingOf(input, months, benefits)
    .reduce((total, month) => total + month.withheldMinor, 0);
  const extraWithheldMinor = input.extraWithholdingMinor.reduce((sum, one) => sum + one, 0)
    + Math.max(input.typedYieldWithheldMinor ?? 0, 0);
  const withheldMinor = monthlyWithheldMinor + extraWithheldMinor;

  const creditedMinor = withheldMinor + input.creditFromLastYearMinor + input.advancePaidMinor;
  const toPayMinor = Math.max(taxMinor - creditedMinor, 0);
  const inFavourMinor = Math.max(creditedMinor - taxMinor, 0);

  // ---- What it means for the year ahead ------------------------------------

  // What is left to spend, in two parts: the salary (what a payslip shows:
  // pay less contributions, payroll withholding, payroll voluntary
  // contributions and prepaid health) and the other income (less what was
  // withheld from it outside the payroll); then the payments made apart
  // and the saving for the balance to pay. The cesantías go to the fund, so
  // they are out. Each step is rounded a month as the screen shows it, so
  // the steps add up.
  const payrollInPerMonthMinor = Math.round((grossLabourMinor - benefits.severanceMinor) / 12);
  const contributionsPerMonthMinor = Math.round(contributionsMinor / 12);
  const payrollWithheldPerMonthMinor = Math.round(monthlyWithheldMinor / 12);
  const voluntaryPayrollPerMonthMinor = Math.round(input.voluntaryPayrollMinor / 12);
  const healthPaidPerMonthMinor = Math.round(input.healthPolicyMinor / 12);
  const payrollLeftPerMonthMinor = payrollInPerMonthMinor - contributionsPerMonthMinor
    - payrollWithheldPerMonthMinor - voluntaryPayrollPerMonthMinor - healthPaidPerMonthMinor;
  const otherInPerMonthMinor = Math.round(
    (input.feeIncomeMinor + capitalTotalMinor + input.otherIncomeMinor) / 12);
  const otherWithheldPerMonthMinor = Math.round(extraWithheldMinor / 12);
  const otherLeftPerMonthMinor = otherInPerMonthMinor - otherWithheldPerMonthMinor;
  const voluntaryOwnPerMonthMinor = Math.round(input.voluntaryOwnMinor / 12);
  const housingPaidPerMonthMinor = Math.round(input.housingInterestMinor / 12);
  const savePerMonthMinor = Math.round(toPayMinor / 12);
  const leftPerMonthMinor = payrollLeftPerMonthMinor + otherLeftPerMonthMinor
    - voluntaryOwnPerMonthMinor - housingPaidPerMonthMinor - savePerMonthMinor;

  // ---- Room left for a voluntary pension contribution ----------------------
  //
  // How much voluntary contribution the cap still takes. Each peso put in
  // also lowers the base of the 25%, so the 25% gives back a quarter of it
  // while it is under its 790 UVT: with o what the cap holds besides the
  // voluntary and the 25%, B the 25%'s base without the voluntary, r the 25%
  // and C its limit, the cap holds v + min(max(r(B - v), 0), C) + o, which
  // equals the cap at max(t1, min(t2, t3)): t1 = cap - o - C,
  // t2 = (cap - o - rB) / (1 - r), t3 = cap - o.
  const roomOthersMinor = beforeCapMinor - voluntaryExemptMinor - labourExemptMinor;
  const roomBaseMinor = labourExemptBaseMinor + voluntaryExemptMinor;
  const share = input.labourExemptScaled / RATE_SCALE;
  const t1 = capMinor - roomOthersMinor - exemptCapMinor;
  const t3 = capMinor - roomOthersMinor;
  const t2 = share < 1 ? (capMinor - roomOthersMinor - share * roomBaseMinor) / (1 - share) : t3;
  const roomMinor = Math.max(Math.round(Math.max(t1, Math.min(t2, t3))), 0);
  const voluntaryOptimalMinor = Math.min(roomMinor, voluntaryCeilingMinor);

  return {
    grossLabourMinor,
    monthlyBaseMinor,
    nonSalaryExcessMinor,
    solidarityRateScaled: fspScaled,
    healthMinor,
    pensionMinor,
    solidarityMinor,
    contributionsMinor,
    labourNetMinor,
    severanceExemptScaled: benefits.exemptShareScaled,
    severanceExemptMinor,
    feeNetMinor,
    capitalNetMinor,
    otherNetMinor,
    capitalNonTaxableMinor,
    generalNetMinor,
    voluntaryMinor,
    voluntaryExemptMinor,
    housingDeductionMinor,
    labourExemptBaseMinor,
    labourExemptMinor,
    dependentDeductionMinor,
    healthPolicyMinor,
    gmfDeductionMinor,
    gmfTotalMinor,
    capitalTotalMinor,
    beforeCapMinor,
    capMinor,
    cappedMinor,
    dependentsMinor,
    dependentsInCapMinor,
    eInvoiceMinor,
    deductionsMinor,
    taxableMinor,
    taxableUvt,
    taxMinor,
    monthlyWithheldMinor,
    extraWithheldMinor,
    withheldMinor,
    creditedMinor,
    toPayMinor,
    inFavourMinor,
    savePerMonthMinor,
    contributionsPerMonthMinor,
    voluntaryMissingPerMonthMinor: Math.round(Math.max(voluntaryOptimalMinor - voluntaryMinor, 0) / 12),
    payrollInPerMonthMinor,
    payrollWithheldPerMonthMinor,
    voluntaryPayrollPerMonthMinor,
    healthPaidPerMonthMinor,
    payrollLeftPerMonthMinor,
    otherInPerMonthMinor,
    otherWithheldPerMonthMinor,
    otherLeftPerMonthMinor,
    voluntaryOwnPerMonthMinor,
    housingPaidPerMonthMinor,
    leftPerMonthMinor,
    roomMinor,
    voluntaryCeilingMinor,
    voluntaryOptimalMinor,
    voluntaryMissingMinor: Math.max(voluntaryOptimalMinor - voluntaryMinor, 0),
  };
}
