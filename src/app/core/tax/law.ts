/**
 * Which law a simulation is worked out under.
 *
 * Until 2026 there is one: the Estatuto Tributario as Ley 2277 de 2022 left
 * it, Ley 100's health rates and Ley 797's solidarity steps. For 2027 Jose
 * asked (2026-12-14) to work the year out under what is coming, knowing it is
 * not all approved yet, and to take out later whatever does not pass. So 2027
 * carries `reform`, a switch on the form that starts ON and can be turned off
 * to compare against the law as it stands.
 *
 * What the reform holds (each to check against the final text, and to remove
 * here if it falls):
 *
 * - **Ley de Rescate Económico** (PL 477/2026 Cámara, 328/2026 Senado).
 *   Approved by both plenaries on 18 Dec 2026 and conciliated: informe de
 *   conciliación of 20 Dec 2026, Gaceta del Congreso 2042 (texto conciliado
 *   at its end), voted by both plenaries on 20-21 Dec, sanctioned by the
 *   President on 24 Dec 2026 as **Ley 2646 de 2026** (Diario Oficial 53.733).
 *   Checked 2026-12-29 in a copy of the sanctioned law: art. 25 (health)
 *   reads as below; the rest could not be read from here, and no report of
 *   the sanction mentions a change to the conciliated text. The articles on personal income
 *   tax, read word for word in the texto conciliado:
 *   - art. 48 (art. 241 E.T.): 0% to 720 UVT, 9% to 1,090, 19% (+33) to
 *     1,700, 28% (+149) to 4,100, 33% (+821) to 8,670, 35% (+2,329) to
 *     18,970, 37% (+5,934) to 31,000, 39% (+10,385) above;
 *   - art. 47 (art. 206 num. 10): the 25% exempt, capped at 630 UVT a year;
 *   - art. 51 (art. 336 num. 3, inc. 1): 40%, and at most 1,180 UVT a year;
 *   - art. 52 (art. 336 num. 3, inc. 2): "el trabajador podrá deducir, en
 *     adición al límite establecido en el inciso anterior, cuarenta (40) UVT
 *     por dependiente hasta un máximo de cuatro (4) dependientes" - OUTSIDE
 *     the cap (the Cámara's 40 UVT was kept over the Senate's 36);
 *   - art. 53 (art. 383): monthly withholding 0% to 65 UVT, 9% to 95, 19%
 *     (+3) to 150, 28% (+13) to 360, 33% (+72) to 640, 35% (+164) to 945,
 *     37% (+271) to 2,300, 39% (+772) above;
 *   - art. 25 (art. 204 Ley 100): health from 1 January 2027, employee 4% to
 *     3 minimum wages, 4.5% to 4, 5.5% to 10, 6% to 20, 6.5% to 25 (the
 *     employer 8.5%); independent 12.5% to 3, 13% to 4, 13.5% to 10, 14% to
 *     25. Each rate on the whole IBC.
 *   Art. 241 and art. 383 apply to tax year 2027: an annual tax is changed
 *   from the period after the law (art. 338 of the Constitution); the law
 *   rules from its promulgation (art. 166).
 *   Not modelled, the simulator having no box for them: the filing threshold
 *   (art. 54: 1,040 UVT), dividends (art. 49: 10% past 300 UVT), the wealth
 *   tax (repealed from 1 January 2027, art. 166 num. 11), pensions joining
 *   the general schedule (art. 50, art. 331 E.T.) and the 50% of the 4x1000
 *   as a discount for a business (art. 69). The 4x1000 between one person's
 *   own accounts at different entities (art. 137, art. 879 num. 14) lives in
 *   `core/gmf`.
 * - **Ley 2381 de 2024** (the pension reform): already law, so NOT part of
 *   the switch: in force from 1 April 2027 per Sentencia C-264 de 2026; the
 *   Court refused to put it off (Auto 1532 de 2026, 15 Dec 2026), with a
 *   fiscal-impact incident still open. Its solidarity-fund steps replace Ley
 *   797's from that month, with or without the bill.
 *
 * Only the words-free figures live here; the engine and the spreadsheet both
 * read them, so the file and the screen cannot drift apart.
 */

import type { EmploymentKind, TaxInputs, UvtBand } from './types';

/**
 * A rate by steps of the IBC measured in minimum wages: the first step whose
 * limit the ratio does not pass. `inclusive` says whether the limit itself
 * still belongs to the step ("hasta 2 SMMLV") or not ("menos de 4").
 */
export interface WageStep {
  limit: number;
  inclusive: boolean;
  rateScaled: number;
}

export interface WageSteps {
  steps: readonly WageStep[];
  /** Past every step. */
  topScaled: number;
}

export function stepRate(ratio: number, table: WageSteps): number {
  for (const step of table.steps) {
    if (step.inclusive ? ratio <= step.limit : ratio < step.limit) return step.rateScaled;
  }
  return table.topScaled;
}

/** The first year the reform can apply to. */
export const REFORM_FROM_YEAR = 2027;

/**
 * The text of the reform this file follows. A simulation saved under an
 * earlier one has its suggested figures moved on once (`withDefaults`).
 */
export const REFORM_TEXT = 'conciliated-2026-12-20';

/** The table of art. 241 E.T. as Ley 2277 de 2022 left it. */
export const RATE_BANDS_CURRENT: readonly UvtBand[] = [
  { fromUvt: 0, rateScaled: 0, plusUvt: 0 },
  { fromUvt: 1090, rateScaled: 190_000, plusUvt: 0 },
  { fromUvt: 1700, rateScaled: 280_000, plusUvt: 116 },
  { fromUvt: 4100, rateScaled: 330_000, plusUvt: 788 },
  { fromUvt: 8670, rateScaled: 350_000, plusUvt: 2296 },
  { fromUvt: 18970, rateScaled: 370_000, plusUvt: 5901 },
  { fromUvt: 31000, rateScaled: 390_000, plusUvt: 10352 },
];

/**
 * The table of art. 241 under the Ley de Rescate Económico (texto conciliado,
 * art. 48): 0% to 720 UVT, 9% from 720 to 1,090, and from 1,090 UVT today's
 * rates with the law's own fixed sums, rounded to the UVT (33, 149, 821,
 * 2,329, 5,934, 10,385).
 */
export const RATE_BANDS_REFORM: readonly UvtBand[] = [
  { fromUvt: 0, rateScaled: 0, plusUvt: 0 },
  { fromUvt: 720, rateScaled: 90_000, plusUvt: 0 },
  { fromUvt: 1090, rateScaled: 190_000, plusUvt: 33 },
  { fromUvt: 1700, rateScaled: 280_000, plusUvt: 149 },
  { fromUvt: 4100, rateScaled: 330_000, plusUvt: 821 },
  { fromUvt: 8670, rateScaled: 350_000, plusUvt: 2329 },
  { fromUvt: 18970, rateScaled: 370_000, plusUvt: 5934 },
  { fromUvt: 31000, rateScaled: 390_000, plusUvt: 10385 },
];

/**
 * The solidarity fund, Ley 797 de 2003 art. 8: nothing below four minimum
 * wages, 1% to sixteen, then a tenth of a point per wage to 2%.
 */
export const SOLIDARITY_CURRENT: WageSteps = {
  steps: [
    { limit: 4, inclusive: false, rateScaled: 0 },
    { limit: 16, inclusive: false, rateScaled: 10_000 },
    { limit: 17, inclusive: false, rateScaled: 12_000 },
    { limit: 18, inclusive: false, rateScaled: 14_000 },
    { limit: 19, inclusive: false, rateScaled: 16_000 },
    { limit: 20, inclusive: false, rateScaled: 18_000 },
  ],
  topScaled: 20_000,
};

/**
 * The solidarity fund, Ley 2381 de 2024: 1.5% from 4 to under 7 minimum
 * wages, 1.8% to under 11, 2.5% to under 19, 2.8% from 19 to 20, 3% above 20.
 */
export const SOLIDARITY_PENSION_REFORM: WageSteps = {
  steps: [
    { limit: 4, inclusive: false, rateScaled: 0 },
    { limit: 7, inclusive: false, rateScaled: 15_000 },
    { limit: 11, inclusive: false, rateScaled: 18_000 },
    { limit: 19, inclusive: false, rateScaled: 25_000 },
    { limit: 20, inclusive: true, rateScaled: 28_000 },
  ],
  topScaled: 30_000,
};

/** The month (January = 0) Ley 2381's steps start: 1 April 2027. */
export const PENSION_REFORM_FROM_MONTH = 3;

/**
 * An employee's own health share under the Ley de Rescate Económico, as both
 * plenaries left it (2026-12-18): 4% to 3 minimum wages, 4.5% to 4, 5.5% to
 * 10, 6% to 20, 6.5% above. Each rate is on the whole IBC, not on the part
 * past the step.
 */
export const HEALTH_EMPLOYEE_REFORM: WageSteps = {
  steps: [
    { limit: 3, inclusive: true, rateScaled: 40_000 },
    { limit: 4, inclusive: true, rateScaled: 45_000 },
    { limit: 10, inclusive: true, rateScaled: 55_000 },
    { limit: 20, inclusive: true, rateScaled: 60_000 },
  ],
  topScaled: 65_000,
};

/**
 * The whole health contribution of someone independent under the same text:
 * 12.5% to 3 minimum wages, 13% to 4, 13.5% to 10, 14% above.
 */
export const HEALTH_INDEPENDENT_REFORM: WageSteps = {
  steps: [
    { limit: 3, inclusive: true, rateScaled: 125_000 },
    { limit: 4, inclusive: true, rateScaled: 130_000 },
    { limit: 10, inclusive: true, rateScaled: 135_000 },
  ],
  topScaled: 140_000,
};

/**
 * The caps of the form that change with the reform, and what each was. Under
 * the texto conciliado (art. 52) the deduction per dependent is 40 UVT (at
 * most four), replacing the 72.
 */
export const CAPS_CURRENT = { labourExemptCapUvt: 790, globalCapUvt: 1340, dependentUvt: 72 } as const;
export const CAPS_REFORM = { labourExemptCapUvt: 630, globalCapUvt: 1180, dependentUvt: 40 } as const;

/**
 * Whether, under the reform, the UVT per dependent count inside the overall
 * cap. The first-debate text repealed the additional deduction, which left
 * them inside; the texto conciliado (art. 52) keeps it "en adición al límite
 * establecido en el inciso anterior": outside, as Jose chose on 2026-12-19.
 */
export const DEPENDENTS_INSIDE_CAP_REFORM = false;

/** Whether the UVT per dependent count inside the overall cap. */
export function dependentsInsideCap(input: Pick<TaxInputs, 'year' | 'reform'>): boolean {
  return underReform(input) && DEPENDENTS_INSIDE_CAP_REFORM;
}

/**
 * The monthly withholding of art. 383 E.T. (procedimiento 1), in UVT of the
 * month's base: 0 to 95, 19% to 150, 28% (+10) to 360, 33% (+69) to 640,
 * 35% (+162) to 945, 37% (+268) to 2,300 and 39% (+770) above.
 */
export const WITHHOLDING_BANDS: readonly UvtBand[] = [
  { fromUvt: 0, rateScaled: 0, plusUvt: 0 },
  { fromUvt: 95, rateScaled: 190_000, plusUvt: 0 },
  { fromUvt: 150, rateScaled: 280_000, plusUvt: 10 },
  { fromUvt: 360, rateScaled: 330_000, plusUvt: 69 },
  { fromUvt: 640, rateScaled: 350_000, plusUvt: 162 },
  { fromUvt: 945, rateScaled: 370_000, plusUvt: 268 },
  { fromUvt: 2300, rateScaled: 390_000, plusUvt: 770 },
];

/**
 * The monthly withholding under the Ley de Rescate Económico (texto
 * conciliado, art. 53, art. 383 E.T.): 0 to 65 UVT, 9% to 95, 19% (+3) to
 * 150, 28% (+13) to 360, 33% (+72) to 640, 35% (+164) to 945, 37% (+271) to
 * 2,300 and 39% (+772) above.
 */
export const WITHHOLDING_BANDS_REFORM: readonly UvtBand[] = [
  { fromUvt: 0, rateScaled: 0, plusUvt: 0 },
  { fromUvt: 65, rateScaled: 90_000, plusUvt: 0 },
  { fromUvt: 95, rateScaled: 190_000, plusUvt: 3 },
  { fromUvt: 150, rateScaled: 280_000, plusUvt: 13 },
  { fromUvt: 360, rateScaled: 330_000, plusUvt: 72 },
  { fromUvt: 640, rateScaled: 350_000, plusUvt: 164 },
  { fromUvt: 945, rateScaled: 370_000, plusUvt: 271 },
  { fromUvt: 2300, rateScaled: 390_000, plusUvt: 772 },
];

/**
 * The caps the monthly withholding is worked out with: the 25% exempt to
 * 790/12 UVT a month, and everything together to 40% and 1,340/12 UVT (art.
 * 388 E.T.), with or without the reform - Jose's rule (2026-12-14), which his
 * own payroll figures follow.
 */
export const WITHHOLDING_CAPS = { labourExemptCapUvt: 790, globalCapUvt: 1340, housingMonthlyUvt: 100 } as const;
export type CapKey = keyof typeof CAPS_CURRENT;

/** Whether a simulation is worked out under the reform. */
export function underReform(input: Pick<TaxInputs, 'year' | 'reform'>): boolean {
  return input.year >= REFORM_FROM_YEAR && input.reform !== false;
}

export function rateBandsOf(input: Pick<TaxInputs, 'year' | 'reform'>): readonly UvtBand[] {
  return underReform(input) ? RATE_BANDS_REFORM : RATE_BANDS_CURRENT;
}

/** The table of art. 383 a month is withheld by: the reform's or today's. */
export function withholdingBandsOf(input: Pick<TaxInputs, 'year' | 'reform'>): readonly UvtBand[] {
  return underReform(input) ? WITHHOLDING_BANDS_REFORM : WITHHOLDING_BANDS;
}

/**
 * The solidarity steps of a month (January = 0); null is a month not known.
 * Ley 2381 is law, so it does not follow the bill's switch: from April 2027
 * either way.
 */
export function solidarityOf(input: Pick<TaxInputs, 'year' | 'reform'>, month: number | null): WageSteps {
  if (input.year < REFORM_FROM_YEAR) return SOLIDARITY_CURRENT;
  // A year after 2027 is wholly under Ley 2381; 2027 from April. The usual
  // month (no month) is read as the year's last, the one the rest follows.
  if (input.year > REFORM_FROM_YEAR) return SOLIDARITY_PENSION_REFORM;
  const at = month ?? 11;
  return at >= PENSION_REFORM_FROM_MONTH ? SOLIDARITY_PENSION_REFORM : SOLIDARITY_CURRENT;
}

/** The health steps of a kind of work under the reform, or null for a flat rate. */
export function healthStepsOf(
  input: Pick<TaxInputs, 'year' | 'reform'>, employment: EmploymentKind,
): WageSteps | null {
  if (!underReform(input)) return null;
  return employment === 'independent' ? HEALTH_INDEPENDENT_REFORM : HEALTH_EMPLOYEE_REFORM;
}

/** The caps a law starts the form with. */
export function capsOf(input: Pick<TaxInputs, 'year' | 'reform'>): Record<CapKey, number> {
  return underReform(input) ? { ...CAPS_REFORM } : { ...CAPS_CURRENT };
}

/**
 * Turns the reform on or off, carrying the caps across: a cap still holding
 * the other law's own figure moves to this law's; one the person typed stays.
 */
export function withReform(inputs: TaxInputs, on: boolean): TaxInputs {
  const before = capsOf(inputs);
  const next: TaxInputs = { ...inputs, reform: on };
  const after = capsOf(next);
  for (const key of Object.keys(before) as CapKey[]) {
    if (next[key] === before[key]) next[key] = after[key];
  }
  return next;
}
