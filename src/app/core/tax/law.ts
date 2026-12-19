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
 *   Approved in first debate by the joint economic committees on 3-4 Dec
 *   2026, then by the Senate plenary (early 18 Dec, 56-24) and the Cámara
 *   plenary (18 Dec, 102-40). The two texts differ in about 30 articles, so a
 *   conciliation committee meets on 20 Dec and both plenaries vote its text
 *   on 21 Dec; then it needs the President's sanction. NOT law on 2026-12-19.
 *   What this file follows, as of 2026-12-19 (Senate and Cámara agree on all
 *   of it, per the press; the plenaries' own text was not reachable):
 *   - art. 241: a new band of 9% from 720 to 1,090 UVT; above it the bands of
 *     today (the Senate kept 35% and 37%, and 39% only above 31,000 UVT;
 *     the first-debate text had 39% from 8,670). Worked as Jose set it out
 *     on 2026-12-14: today's table plus 33.3 UVT;
 *   - the 25% exempt labour income cap from 790 to 630 UVT; the overall cap
 *     of art. 336 from 1,340 to 1,180 UVT;
 *   - 36 UVT per dependent, at most four, replacing the 72 (both plenaries;
 *     the first-debate text kept 72), OUTSIDE the 1,180 UVT, as today's 72
 *     are: the Senate took the additional deduction of art. 336 num. 3 out
 *     of the repeals and cut it to 36 UVT, "adicional al límite general de
 *     deducciones" (El Espectador, 17-18 Dec); the Cámara, "un beneficio
 *     adicional al límite general" (Infobae, 19 Dec); Goyen Legal's summary
 *     of the Senate's definitive text, art. 151, "fuera del tope (art. 336
 *     ET)". The official text itself was not readable from here (scanned or
 *     unreachable PDFs): to check against the conciliated text voted on
 *     21 Dec 2026. Chosen by Jose on 2026-12-19 (`DEPENDENTS_INSIDE_CAP_REFORM`);
 *   - health contributions by steps of the IBC in minimum wages from
 *     1 January 2027, on the whole IBC: employee 4% to 3, 4.5% to 4, 5.5% to
 *     10, 6% to 20, 6.5% above (to the 25 minimum wages of the ceiling);
 *     independent 12.5% to 3, 13% to 4, 13.5% to 10, 14% above. The
 *     first-debate text went to 9% and 15.5%;
 *   - the monthly withholding of art. 383 starts at 65 UVT, with 9% to 95
 *     UVT (El Tiempo on the Senate's text). The bands above are an
 *     assumption: today's with 2.7 UVT more in each fixed sum, the same
 *     reading as the annual table's 33.3 (the bill as filed printed 3, 13,
 *     72 and 164, and 39% from 640 UVT, which the Senate dropped from the
 *     annual table).
 *   Sources (read 2026-12-19): senado.gov.co (18 Dec), El Tiempo (18 Dec: the
 *   Senate's text, its figures, and the Cámara's vote), Infobae (19 Dec: the
 *   Cámara's text), La República (19 Dec: top bands, 36 UVT, health to
 *   6.5%), Valora Analitik (18 Dec: independents), Vanguardia (19 Dec:
 *   conciliation dates, health agreed by both).
 *   Not modelled, the simulator having no box for them: the filing threshold
 *   (1,040 UVT), dividends (10% past 300 UVT), the wealth tax, and the 4x1000
 *   between one person's accounts in different banks.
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
export const REFORM_TEXT = 'plenaries-2026-12-18';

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

/** What the reform's band of 9% between 720 and 1,090 UVT adds below 1,090: 370 × 9%. */
export const REFORM_NEW_BAND_UVT = 33.3;

/**
 * The table of art. 241 under the Ley de Rescate Económico, as Jose set it
 * out (2026-12-14): 0% to 720 UVT, 9% from 720 to 1,090, and from 1,090 UVT
 * the table of today with 33.3 UVT more in every band's `plus` (so 28% from
 * 1,700 adds 149.3, the law's 116 plus 33.3 - not the 149.2 that 33.3 + 610 ×
 * 19% would give, since today's 116 is itself the law's rounding of 115.9).
 */
export const RATE_BANDS_REFORM: readonly UvtBand[] = [
  { fromUvt: 0, rateScaled: 0, plusUvt: 0 },
  { fromUvt: 720, rateScaled: 90_000, plusUvt: 0 },
  ...RATE_BANDS_CURRENT.filter(band => band.fromUvt >= 1090).map(band => ({
    ...band, plusUvt: Math.round((band.plusUvt + REFORM_NEW_BAND_UVT) * 10) / 10,
  })),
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
 * the plenaries' text the deduction per dependent is 36 UVT (at most four),
 * replacing the 72.
 */
export const CAPS_CURRENT = { labourExemptCapUvt: 790, globalCapUvt: 1340, dependentUvt: 72 } as const;
export const CAPS_REFORM = { labourExemptCapUvt: 630, globalCapUvt: 1180, dependentUvt: 36 } as const;

/**
 * Whether, under the reform, the UVT per dependent count inside the overall
 * cap. Jose read the first-debate text that way (2026-12-14): it repealed the
 * additional deduction. Both plenaries kept it at 36 UVT, additional to the
 * cap (sources above), so Jose chose outside on 2026-12-19. One place to flip
 * if the conciliated text (21 Dec 2026) says otherwise.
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

/** What the reform's band of 9% between 65 and 95 UVT adds below 95: 30 × 9%. */
export const REFORM_WITHHOLDING_NEW_BAND_UVT = 2.7;

/**
 * The monthly withholding under the Ley de Rescate Económico: 0 to 65 UVT,
 * 9% from 65 to 95 (reported of the Senate's text), and from 95 UVT today's
 * table with 2.7 UVT more in every fixed sum - an assumption, read the way
 * Jose read the annual table; see the head of this file.
 */
export const WITHHOLDING_BANDS_REFORM: readonly UvtBand[] = [
  { fromUvt: 0, rateScaled: 0, plusUvt: 0 },
  { fromUvt: 65, rateScaled: 90_000, plusUvt: 0 },
  ...WITHHOLDING_BANDS.filter(band => band.fromUvt >= 95).map(band => ({
    ...band, plusUvt: Math.round((band.plusUvt + REFORM_WITHHOLDING_NEW_BAND_UVT) * 10) / 10,
  })),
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
