/**
 * What the income-tax simulation takes in and gives back.
 *
 * Every rate, cap and threshold is an input rather than a constant. The law
 * changes every year and some of these figures are published months after the
 * year they apply to, so a number written into the code is a number that goes
 * quietly wrong — and being visibly out of date is correct where being
 * confidently wrong about a tax figure is not.
 *
 * Money is in minor units, as everywhere else. Rates are scaled integers: 0.04
 * is 40_000, and 12.5% is 125_000.
 */

/**
 * What kind of work the income comes from.
 *
 * It decides what is contributed on and at what rate, and those differ enough
 * that the same gross income produces a very different answer:
 *
 * - `ordinary` — an ordinary salary. Contributions on the whole of what is
 *   constitutive of salary, at the employee's own 4% and 4%.
 * - `integral` — a salario integral (at least 13 minimum wages, CST art. 132).
 *   Contributions on 70% of it, Ley 344 de 1996 art. 18.
 * - `independent` — working by contract. Contributions on 40% of what is
 *   billed, Ley 1955 de 2019 art. 244, and at the full 12.5% and 16%, since
 *   there is no employer paying the other share.
 */
export type EmploymentKind = 'ordinary' | 'integral' | 'independent';

/** One step of the progressive table of art. 241 E.T. */
export interface UvtBand {
  fromUvt: number;
  rateScaled: number;
  /** Tax accumulated by the bands below, as the article states it. */
  plusUvt: number;
}

export interface TaxInputs {
  year: number;
  /**
   * Whether the year is worked out under the reform coming in 2027 (the Ley
   * de Rescate Económico, still a bill, and Ley 2381's solidarity steps).
   * Absent means yes from 2027 on; earlier years ignore it. See `law.ts`.
   */
  reform?: boolean;
  /**
   * Which text of the reform the simulation's figures were last brought up
   * to (`REFORM_TEXT` in `law.ts`). Absent on a 2027 simulation saved before
   * the plenaries' text (2026-12-18) - see `withDefaults`.
   */
  reformText?: string;
  /**
   * Which layout of the form this simulation was saved under. Absent on
   * anything saved before revision 2, which placed the expected yields in
   * rentas no laborales - see `withDefaults`.
   */
  formRevision?: number;
  /** The UVT of the tax year, in minor units. A DIAN resolution each December. */
  uvtMinor: number;
  /**
   * The monthly minimum wage of the year, in minor units.
   *
   * Used for the floor and ceiling on the contribution base and for the steps
   * of the solidarity fund. Zero means "not on record", and then none of those
   * is applied — a bound invented from nothing would quietly change a figure
   * the user is checking against a payslip.
   */
  minimumWageMinor: number;

  employment: EmploymentKind;
  dependents: number;

  monthlySalaryMinor: number;
  monthsWorked: number;
  /**
   * The salary of a month that was not the usual one, by month (January
   * first). Null, or absent, is "the usual": `monthlySalaryMinor` while the
   * month is within `monthsWorked`, counted from January, else nothing.
   *
   * A month's pay can differ - office equipment handed over in the person's
   * name and taxed as pay, a raise, a month not worked - and the contributions
   * of that month follow it, since the IBC is a monthly figure. Jose,
   * 2026-12-08.
   */
  monthlySalaryOverridesMinor?: readonly (number | null)[];
  /**
   * The health, pension and solidarity-fund rates of a month typed apart
   * from what the law and the kind of work give, by month (January first).
   * Null, or absent, is the usual rate: `healthScaled` / `pensionScaled` or
   * the kind of work's, and the solidarity step of that month's IBC. Jose,
   * 2026-12-09.
   */
  monthlyHealthOverridesScaled?: readonly (number | null)[];
  monthlyPensionOverridesScaled?: readonly (number | null)[];
  monthlySolidarityOverridesScaled?: readonly (number | null)[];
  otherLabourIncomeMinor: number;
  /**
   * Of the monthly salary, what is paid but agreed as NOT salary - bonuses,
   * allowances (CST art. 128). Only for the two salaried kinds; absent means
   * none, which is almost everyone. It stays taxable income; what changes is
   * the contribution base (Ley 1393 de 2010 art. 30). Jose, 2026-09-25.
   */
  nonSalaryMonthlyMinor?: number;

  /**
   * What an ordinary salary carries beside the monthly pay, and an integral
   * salary does not (its 30% factor prestacional already holds them, CST art.
   * 132). Each one absent is worked out by the app (`benefitsOf`); a figure
   * typed is used as it is. Only for `ordinary`. Jose, 2026-12-14.
   *
   * - The prima de servicios of the year: half a month's salary in June and
   *   in December (CST art. 306). Taxable pay, not part of the IBC.
   * - The cesantías the employer consigned to the fund (or paid) this year,
   *   which are the previous year's: they are income when consigned or paid
   *   (art. 27 num. 3 E.T.), and exempt by art. 206 num. 4 depending on the
   *   average monthly salary of the last six months.
   * - The intereses sobre cesantías paid this year (12% a year, by 31
   *   January, Ley 52 de 1975): income, with the same exemption.
   */
  servicePrimaMinor?: number;
  severanceMinor?: number;
  severanceInterestMinor?: number;
  /** The average monthly salary of the last six months, which sets the share of art. 206 num. 4. */
  severanceAverageSalaryMinor?: number;
  /**
   * The kind of work of the year BEFORE, which decides whether cesantías and
   * their interest arrive this year: they are consigned in February and paid
   * in January for the year before (art. 27 E.T.), so only an ordinary salary
   * last year brings them; an integral one, independent work or no work
   * ('none') brings nothing. Absent means the same kind as this year.
   * Jose, 2026-12-14.
   */
  previousEmployment?: EmploymentKind | 'none';
  /** Last year's monthly salary, which the cesantías received this year are. Absent: this year's. */
  previousMonthlySalaryMinor?: number;

  /** Overrides for what this kind of work contributes on, and at what rates. */
  baseShareScaled?: number;
  healthScaled?: number;
  pensionScaled?: number;
  /** Used only when there is no minimum wage to work the steps out from. */
  solidarityScaled: number;

  /**
   * Casilla 43: work that is not an employment - fees, commissions, services.
   *
   * Articulo 103 E.T. calls all of it renta de trabajo, employed or not, and
   * the form gives the part that is not an employment a column of its own so
   * that its costs can be subtracted: an employee has none, someone billing
   * for their work does.
   */
  feeIncomeMinor: number;
  /** Casilla 44: the part of casilla 43 that is not taxable income. */
  feeNonTaxableMinor: number;
  /** Casilla 45: the costs and deductions of earning casilla 43. */
  feeCostsMinor: number;

  /** Casilla 58: interest and financial yields of every account, cashback, rents, royalties. */
  capitalIncomeMinor: number;
  /** Casilla 60. */
  capitalCostsMinor: number;
  /**
   * Casilla 62: rentas liquidas pasivas - ECE.
   *
   * Income of a controlled foreign entity that the resident owning it declares
   * as their own, in the year it is earned rather than the year it is
   * distributed (articulos 882 to 893 E.T.). It sits in this column because
   * the passive income articulo 884 lists is interest, dividends, royalties
   * and rents - rentas de capital by nature.
   */
  passiveCapitalMinor: number;
  /** Casilla 74: sales, crypto-assets, fixed assets held under two years... never yields. */
  otherIncomeMinor: number;
  /** Casilla 77. */
  otherCostsMinor: number;

  /**
   * The part of casilla 58 that is financial yields, which is all the
   * componente inflacionario applies to (E.T. arts. 38-41). Cashback and rents
   * carry none.
   */
  financialYieldMinor: number;
  /**
   * The inflationary component the app itself last put in the box. While the
   * box still holds it, the box follows the app's figure as new months of
   * inflation come in; a figure typed by the person differs and stays.
   * Absent on simulations saved before 2026-12-09.
   */
  inflationaryGiven?: number;
  inflationaryScaled: number;

  /**
   * True when casilla 59 is typed in rather than worked out.
   *
   * The componente inflacionario is a figure a bank certificate often states
   * outright, and the percentage it is worked out from is published months
   * after the year ends. Someone holding the real figure should be able to
   * write it down instead of reaching it through a percentage - Jose, 2026-09-15.
   */
  capitalNonTaxableTyped?: boolean;
  /** Casilla 59 as typed, used only when the box above is ticked. */
  capitalNonTaxableTypedMinor: number;

  voluntaryPayrollMinor: number;
  voluntaryOwnMinor: number;
  housingInterestMinor: number;
  healthPolicyMinor: number;
  otherDeductionsMinor: number;
  /**
   * The 4x1000 (GMF) paid in the year, as the banks certify it: half of it is
   * a deduction inside the 40% cap (art. 115 E.T.; Jose, 2026-12-30). Absent
   * in a simulation saved before it existed, which reads as nothing paid.
   */
  gmfPaidMinor: number;
  /**
   * What the app has no record of, typed by the person and added on its own
   * (Jose, 2026-12-30), so the buttons that bring figures in from the app
   * never write over it: yields such as what an investment fund certifies as
   * realized on a withdrawal, the withholding on them, cashback, and 4x1000.
   * Absent in a simulation saved before they existed, which reads as nothing.
   */
  typedYieldMinor: number;
  typedYieldWithheldMinor: number;
  typedCashbackMinor: number;
  gmfTypedMinor: number;

  labourExemptScaled: number;
  labourExemptCapUvt: number;
  dependentMonthlyCapUvt: number;
  healthPolicyCapUvt: number;
  globalCapScaled: number;
  globalCapUvt: number;
  dependentUvt: number;
  eInvoicePurchasesMinor: number;
  eInvoiceCapUvt: number;

  occasionalTaxMinor: number;

  /**
   * The payroll withholding of each month, January first. Null is "worked
   * out by the app" (procedimiento 1, art. 383 E.T., `withholdingOf`); a
   * figure is what the payslip said. Jose, 2026-12-14.
   */
  monthlyWithholdingMinor: readonly (number | null)[];
  extraWithholdingMinor: readonly number[];
  /** What each extra withholding was for. Words for the person; ignored by the arithmetic. */
  extraWithholdingLabels?: readonly string[];
  creditFromLastYearMinor: number;
  advancePaidMinor: number;

  voluntaryCapUvt: number;
  voluntaryIncomeShareScaled: number;
}

export interface TaxResult {
  grossLabourMinor: number;
  monthlyBaseMinor: number;
  /** Of the non-salary payments, the part over 40% of the pay: it counts for the base. */
  nonSalaryExcessMinor: number;
  solidarityRateScaled: number;
  healthMinor: number;
  pensionMinor: number;
  solidarityMinor: number;
  contributionsMinor: number;
  labourNetMinor: number;
  /** Of the cesantías and their interest, the share art. 206 num. 4 leaves exempt. */
  severanceExemptScaled: number;
  /** Cesantías and interest exempt: a renta exenta inside the 40% / UVT cap. */
  severanceExemptMinor: number;
  /** Casilla 46. */
  feeNetMinor: number;
  capitalNetMinor: number;
  otherNetMinor: number;
  capitalNonTaxableMinor: number;
  generalNetMinor: number;
  voluntaryMinor: number;
  /** Casilla 35: the voluntary contributions within 30% of income and 3,800 UVT. */
  voluntaryExemptMinor: number;
  /** Housing interest within 1,200 UVT a year. */
  housingDeductionMinor: number;
  /** What the 25% of art. 206 num. 10 is worked out on. */
  labourExemptBaseMinor: number;
  labourExemptMinor: number;
  dependentDeductionMinor: number;
  healthPolicyMinor: number;
  /** Half of the 4x1000 paid (art. 115 E.T.), inside the cap. */
  gmfDeductionMinor: number;
  /** The 4x1000 the app brought or the person typed, plus what the app has no record of. */
  gmfTotalMinor: number;
  /** Casilla 58: the capital income typed or brought, plus the yields and cashback the app has no record of. */
  capitalTotalMinor: number;
  beforeCapMinor: number;
  capMinor: number;
  cappedMinor: number;
  /** Casilla 139 outside the cap; nothing under the reform, which counts them inside it. */
  dependentsMinor: number;
  /** Under the 2027 reform: the 72 UVT per dependent, counted inside the cap. */
  dependentsInCapMinor: number;
  eInvoiceMinor: number;
  deductionsMinor: number;
  taxableMinor: number;
  taxableUvt: number;
  taxMinor: number;
  monthlyWithheldMinor: number;
  extraWithheldMinor: number;
  withheldMinor: number;
  creditedMinor: number;
  toPayMinor: number;
  inFavourMinor: number;
  savePerMonthMinor: number;
  contributionsPerMonthMinor: number;
  voluntaryMissingPerMonthMinor: number;
  /** The salary's part of a month, as a payslip shows it: every labour
   *  income but the cesantías, which go to the fund. */
  payrollInPerMonthMinor: number;
  /** The payroll withholding, a month (procedimiento 1, or as typed). */
  payrollWithheldPerMonthMinor: number;
  /** Voluntary contributions made through the payroll, a month. */
  voluntaryPayrollPerMonthMinor: number;
  /** Prepaid health and health policies as paid, a month (not the capped deduction). */
  healthPaidPerMonthMinor: number;
  /** What is left of the salary a month: what a payslip pays. */
  payrollLeftPerMonthMinor: number;
  /** Fees, yields and other income, a month. */
  otherInPerMonthMinor: number;
  /** What was withheld from them outside the payroll, a month. */
  otherWithheldPerMonthMinor: number;
  /** What the other income adds a month, once its withholding is out. */
  otherLeftPerMonthMinor: number;
  /** Voluntary contributions made outside the payroll, a month. */
  voluntaryOwnPerMonthMinor: number;
  /** Housing or ICETEX interest as paid, a month. */
  housingPaidPerMonthMinor: number;
  /** What is left to spend in an average month: both parts, less the
   *  payments made apart and the saving for the balance to pay. */
  leftPerMonthMinor: number;
  roomMinor: number;
  voluntaryCeilingMinor: number;
  voluntaryOptimalMinor: number;
  voluntaryMissingMinor: number;
}
