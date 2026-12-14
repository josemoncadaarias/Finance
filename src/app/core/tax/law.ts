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
 * What the reform holds, as published on 2026-12-14 (each to check against
 * the final text, and to remove here if it falls):
 *
 * - **Ley de Rescate Económico** (PL 477/2026 Cámara, 328/2026 Senado),
 *   approved in first debate by the joint economic committees on 3-4 Dec
 *   2026, plenaries pending. Its art. 48 replaces the table of art. 241 E.T.
 *   (0 to 720 UVT, 9% to 1,090, then 19%, 28%, 33%, and 39% from 8,670); its
 *   art. 47 lowers the 25% exempt labour income cap from 790 to 630 UVT; the
 *   overall cap of art. 336 goes from 1,340 to 1,180 UVT; the 72 UVT per
 *   dependent of art. 336 is removed; health contributions rise by steps of
 *   the IBC in minimum wages from 1 January 2027 (Ley 100 art. 204; the
 *   employer keeps 8.5%). Sources: actualicese.com, El Tiempo, El Heraldo,
 *   La República, INCP - the bill's own text could not be read.
 * - **Ley 2381 de 2024** (the pension reform): already law, in force from 1
 *   April 2027 per Sentencia C-264 de 2026, though the Government asked the
 *   Court to put it off a year (Auto 1352 de 2026). Its solidarity-fund steps
 *   replace Ley 797's from that month.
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
 * The table the Ley de Rescate Económico puts in art. 241 (its art. 48). Each
 * band's `plus` is what the bands below add up to: 370 × 9% = 33.3; + 610 ×
 * 19% = 149.2; + 2,400 × 28% = 821.2; + 4,570 × 33% = 2,329.3. The bill's own
 * rounding of these figures was not seen.
 */
export const RATE_BANDS_REFORM: readonly UvtBand[] = [
  { fromUvt: 0, rateScaled: 0, plusUvt: 0 },
  { fromUvt: 720, rateScaled: 90_000, plusUvt: 0 },
  { fromUvt: 1090, rateScaled: 190_000, plusUvt: 33.3 },
  { fromUvt: 1700, rateScaled: 280_000, plusUvt: 149.2 },
  { fromUvt: 4100, rateScaled: 330_000, plusUvt: 821.2 },
  { fromUvt: 8670, rateScaled: 390_000, plusUvt: 2329.3 },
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

/** An employee's own health share under the Ley de Rescate Económico. */
export const HEALTH_EMPLOYEE_REFORM: WageSteps = {
  steps: [
    { limit: 2, inclusive: true, rateScaled: 40_000 },
    { limit: 3, inclusive: true, rateScaled: 45_000 },
    { limit: 4, inclusive: true, rateScaled: 50_000 },
    { limit: 5, inclusive: true, rateScaled: 60_000 },
    { limit: 10, inclusive: true, rateScaled: 70_000 },
    { limit: 15, inclusive: true, rateScaled: 80_000 },
    { limit: 20, inclusive: true, rateScaled: 85_000 },
  ],
  topScaled: 90_000,
};

/** The whole health contribution of someone independent under the same bill. */
export const HEALTH_INDEPENDENT_REFORM: WageSteps = {
  steps: [
    { limit: 2, inclusive: true, rateScaled: 125_000 },
    { limit: 4, inclusive: true, rateScaled: 130_000 },
    { limit: 5, inclusive: true, rateScaled: 135_000 },
    { limit: 10, inclusive: true, rateScaled: 140_000 },
    { limit: 15, inclusive: true, rateScaled: 145_000 },
    { limit: 20, inclusive: true, rateScaled: 150_000 },
  ],
  topScaled: 155_000,
};

/** The caps of the form that change with the reform, and what each was. */
export const CAPS_CURRENT = { labourExemptCapUvt: 790, globalCapUvt: 1340, dependentUvt: 72 } as const;
export const CAPS_REFORM = { labourExemptCapUvt: 630, globalCapUvt: 1180, dependentUvt: 0 } as const;
export type CapKey = keyof typeof CAPS_CURRENT;

/** Whether a simulation is worked out under the reform. */
export function underReform(input: Pick<TaxInputs, 'year' | 'reform'>): boolean {
  return input.year >= REFORM_FROM_YEAR && input.reform !== false;
}

export function rateBandsOf(input: Pick<TaxInputs, 'year' | 'reform'>): readonly UvtBand[] {
  return underReform(input) ? RATE_BANDS_REFORM : RATE_BANDS_CURRENT;
}

/** The solidarity steps of a month (January = 0); null is a month not known. */
export function solidarityOf(input: Pick<TaxInputs, 'year' | 'reform'>, month: number | null): WageSteps {
  if (!underReform(input)) return SOLIDARITY_CURRENT;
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
