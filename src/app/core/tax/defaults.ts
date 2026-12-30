/**
 * What a simulation starts with, and where every figure in it came from.
 *
 * Jose's rule for this module: never leave a figure at zero when a reasonable
 * one exists. A zero UVT makes every cap zero; a zero minimum wage switches off
 * the floor, the ceiling and the solidarity steps; a zero inflationary
 * component hides part of the yields. Each of those produces an answer that
 * looks precise and is simply wrong. A figure borrowed from last year, or
 * estimated from this year's data so far, is closer to the truth than any of
 * them - so long as the screen says which it is.
 *
 * So every parameter here comes with its standing:
 *
 * - `official` - published for this very year, with the norm that published it;
 * - `reference` - the latest year that has one, borrowed until this year's is out;
 * - `estimate` - worked out from data available today, with the data and its date.
 *
 * None of these is fetched at runtime. They are figures looked up by hand,
 * each with its source, and written here - the project rule is that exact
 * figures come from deterministic sources and never from a guess, and a figure
 * with a citation beside it is the most deterministic source there is.
 */

import type { DepositWeek, InflationMonth } from '../inflation/inflation';
import { CAPS_REFORM, REFORM_FROM_YEAR, REFORM_TEXT, capsOf, underReform, withReform } from './law';
import type { TaxInputs } from './types';

/**
 * 'pending': the year's own figure, known but not yet published as law - a
 * DIAN draft resolution, a minimum wage agreed and not yet decreed (Jose,
 * 2026-12-21: "Falta publicar", not "Estimado", which read as the app's guess).
 */
export type Standing = 'official' | 'reference' | 'estimate' | 'pending';

/** A parameter's value for a year, and how much to trust it. */
export interface Sourced {
  value: number;
  standing: Standing;
  /** The year the figure belongs to, which differs from the one asked for when borrowed. */
  fromYear: number;
  /** Where it came from, in Spanish; a norm is always named as it was published. */
  source: string;
  /** The same in English, with the norm's own name left as it is. */
  sourceEn: string;
}

/**
 * The UVT, in minor units.
 *
 * 2026: Resolución DIAN 000238 del 15 de diciembre de 2025, $52.374; 2027:
 * Resolución DIAN 000045 del 23 de diciembre de 2026, $55.673 - the same
 * figures the withholding module and the 4x1000 use (migrations 006 and 070).
 */
const UVT: Readonly<Record<number, { minor: number; source: string; sourceEn: string; draft?: boolean }>> = {
  2019: { minor: 3_427_000, source: 'UVT 2019 (Resolución DIAN de noviembre de 2018)', sourceEn: 'UVT 2019 (DIAN resolution of November 2018)' },
  2020: { minor: 3_560_700, source: 'UVT 2020 (Resolución DIAN de octubre de 2019)', sourceEn: 'UVT 2020 (DIAN resolution of October 2019)' },
  2021: { minor: 3_630_800, source: 'UVT 2021 (Resolución DIAN de diciembre de 2020)', sourceEn: 'UVT 2021 (DIAN resolution of December 2020)' },
  2022: { minor: 3_800_400, source: 'UVT 2022 (Resolución DIAN de noviembre de 2021)', sourceEn: 'UVT 2022 (DIAN resolution of November 2021)' },
  2023: { minor: 4_241_200, source: 'UVT 2023 (Resolución DIAN 001264 de 2022)', sourceEn: 'UVT 2023 (Resolución DIAN 001264 de 2022)' },
  2024: { minor: 4_706_500, source: 'UVT 2024 (Resolución DIAN 000187 de 2023)', sourceEn: 'UVT 2024 (Resolución DIAN 000187 de 2023)' },
  2025: { minor: 4_979_900, source: 'UVT 2025 (Resolución DIAN 000193 de 2024)', sourceEn: 'UVT 2025 (Resolución DIAN 000193 de 2024)' },
  2026: { minor: 5_237_400, source: 'Resolución DIAN 000238 de 2025', sourceEn: 'Resolución DIAN 000238 de 2025' },
  // Resolución DIAN 000045 del 23 de diciembre de 2026 (Diario Oficial
  // 53.733, 24 December 2026): the same figure as the draft of 25 November.
  2027: {
    minor: 5_567_300,
    source: 'Resolución DIAN 000045 de 2026',
    sourceEn: 'Resolución DIAN 000045 de 2026',
  },
};

/**
 * The monthly minimum wage, in minor units, WITHOUT the transport allowance.
 *
 * The allowance is not salary - it compensates the commute - so it is not part
 * of any contribution base, and the floor and ceiling on a base are measured in
 * minimum wages without it. For 2026 the wage is $1.750.905 and the allowance
 * $249.095 on top, $2.000.000 together; only the first belongs here.
 *
 * 2026: Decreto 1469 del 29 de diciembre de 2025 (allowance: Decreto 1470).
 * 2027: Decreto 1985 del 23 de diciembre de 2026 (allowance: Decreto 1986).
 * 2025: $1.423.500, the figure the 2026 increase of 23% is measured from. Its
 * own decree number is not written here because it was not checked, and a
 * citation nobody verified is worse than none.
 */
/** The 2027 minimum wage the app shipped with before the agreement, Jose's scenario. */
export const MINIMUM_WAGE_2027_SCENARIO_MINOR = 186_944_100;

const MINIMUM_WAGE: Readonly<Record<number, { minor: number; source: string; sourceEn: string; draft?: boolean }>> = {
  2019: { minor: 82_811_600, source: 'Salario mínimo 2019', sourceEn: 'Minimum wage 2019' },
  2020: { minor: 87_780_300, source: 'Salario mínimo 2020', sourceEn: 'Minimum wage 2020' },
  2021: { minor: 90_852_600, source: 'Salario mínimo 2021', sourceEn: 'Minimum wage 2021' },
  2022: { minor: 100_000_000, source: 'Salario mínimo 2022', sourceEn: 'Minimum wage 2022' },
  2023: { minor: 116_000_000, source: 'Salario mínimo 2023', sourceEn: 'Minimum wage 2023' },
  2024: { minor: 130_000_000, source: 'Salario mínimo 2024', sourceEn: 'Minimum wage 2024' },
  2025: { minor: 142_350_000, source: 'Salario mínimo 2025 (base del aumento de 2026)', sourceEn: 'Minimum wage 2025 (base of the 2026 increase)' },
  2026: { minor: 175_090_500, source: 'Decreto 1469 de 2025', sourceEn: 'Decreto 1469 de 2025' },
  // Decreto 1985 del 23 de diciembre de 2026 (10.1%; the transport allowance,
  // $294.254, is Decreto 1986 of the same day): the figure agreed by the
  // Comisión de Concertación on 15 December. Until 2026-12-19 this held
  // Jose's scenario, $1.869.441.
  2027: {
    minor: 192_774_600,
    source: 'Decreto 1985 de 2026',
    sourceEn: 'Decreto 1985 de 2026',
  },
};

/**
 * The inflationary component of financial yields, as published.
 *
 * E.T. art. 40-1: the year's inflation certified by the DANE divided by the
 * most representative deposit rate certified by the Superintendencia
 * Financiera. 2025: 5,10% / 9,20% = 55,43%, Decreto 898 del 29 de julio de
 * 2026. It is published the year AFTER the tax year it applies to.
 */
const INFLATIONARY_OFFICIAL: Readonly<Record<number, { scaled: number; source: string; sourceEn: string }>> = {
  2025: { scaled: 554_300, source: 'Decreto 898 de 2026 (5,10% ÷ 9,20%)', sourceEn: 'Decreto 898 de 2026 (5,10% ÷ 9,20%)' },
};

/**
 * The same division, done with what has been published so far this year.
 *
 * The top of the division is the inflation of the last twelve months at the
 * newest month of the year the app holds (`inflation_months`, the DANE's
 * index): it moves by itself every time a month comes in, so the simulator
 * never stays on an old month (Jose, 2026-12-09: it still said August in
 * December). The bottom is the DTF of the week in force, fetched from the
 * Banco de la Republica with the IPC (`market.dtf` in settings); the week
 * written here is only what the app shipped with, for a phone that has not
 * fetched one yet. The certified figures come
 * after the year closes, so this is a projection of where they will land, not
 * a reading of them.
 *
 * The DTF is replaced by the IBR in January 2027 (Ley 2294 de 2023, art.
 * 314), so the estimate for 2027 will need a different rate on the bottom of
 * the division.
 */
const DEPOSIT_RATE: Readonly<Record<number, { ratePct: number; source: string; sourceEn: string }>> = {
  2026: {
    ratePct: 10.70,
    source: 'DTF 10,70% (BanRep, 30 nov al 6 dic 2026)',
    sourceEn: 'DTF 10.70% (BanRep, 30 Nov to 6 Dec 2026)',
  },
};

/**
 * The DTF of the week in force on `today`, or the last of `year` once the
 * year is over. The Banco de la Republica dates a week by its Friday, and the
 * week runs from the Monday before it to the Sunday after (checked: the point
 * of 4 December 2026, 10,70%, is the week of 30 November to 6 December).
 * Falls back on what the app shipped with.
 */
export function depositRateFor(
  year: number, today: Date, weeks: readonly DepositWeek[] = [],
): { ratePct: number; source: string; sourceEn: string } | null {
  const todayIsoDay = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const shift = (date: string, days: number) =>
    new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
  const started = weeks
    .filter(w => w.date.startsWith(`${year}-`) && shift(w.date, -4) <= todayIsoDay)
    .sort((a, b) => a.date.localeCompare(b.date));
  const week = started.at(-1);
  if (!week) return DEPOSIT_RATE[year] ?? null;

  const monday = shift(week.date, -4);
  const sunday = shift(week.date, 2);
  const day = (date: string, names: readonly string[]) =>
    `${Number(date.slice(8, 10))} ${names[Number(date.slice(5, 7)) - 1]}`;
  const es = MONTHS_ES.map(m => m.slice(0, 3));
  const en = MONTHS_EN.map(m => m.slice(0, 3));
  return {
    ratePct: week.ratePct,
    source: `DTF ${percentEs(week.ratePct)}% (BanRep, ${day(monday, es)} al ${day(sunday, es)} ${sunday.slice(0, 4)})`,
    sourceEn: `DTF ${week.ratePct.toFixed(2)}% (BanRep, ${day(monday, en)} to ${day(sunday, en)} ${sunday.slice(0, 4)})`,
  };
}

/** What the estimate fell back on before the app read its own months: August 2026. */
const INFLATION_AS_SHIPPED: Readonly<Record<number, { inflationPct: number; month: string }>> = {
  2026: { inflationPct: 6.24, month: '2026-08' },
};

/**
 * Figures the app itself once put in the inflationary box, by year: the
 * estimate of 11 September 2026 (6,24% ÷ 10,05%) and the official figure of
 * the year before, borrowed. A saved simulation holding one of them was
 * filled by the app, not typed, and takes today's figure.
 */
const INFLATIONARY_GIVEN_BEFORE: Readonly<Record<number, readonly number[]>> = {
  2026: [620_896, 554_300],
};

const MONTHS_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
  'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December'];

/**
 * The inflation of the last twelve months at the newest month of `year` the
 * app holds, as the DANE rounds it (two decimals of a percent). Null when no
 * month of that year has its month of the year before on record.
 */
export function yearInflationSoFar(
  months: readonly InflationMonth[], year: number,
): { inflationPct: number; month: string } | null {
  const byMonth = new Map(months.map(one => [one.month, one.index_scaled]));
  const ofYear = months.map(one => one.month).filter(month => month.startsWith(`${year}-`)).sort().reverse();
  for (const month of ofYear) {
    const before = `${year - 1}-${month.slice(5)}`;
    const now = byMonth.get(month);
    const then = byMonth.get(before);
    if (now && then) return { inflationPct: Math.round((now / then - 1) * 10_000) / 100, month };
  }
  return null;
}

function percentEs(pct: number): string {
  return pct.toFixed(2).replace('.', ',');
}

/** The latest year at or before `year` that has an entry, if any. */
function latestAtOrBefore<T>(table: Readonly<Record<number, T>>, year: number): [number, T] | null {
  const years = Object.keys(table).map(Number).filter(known => known <= year).sort((a, b) => b - a);
  const found = years[0];
  return found === undefined ? null : [found, table[found]];
}

/** The earliest year that has an entry, for a year before any of them. */
function earliest<T>(table: Readonly<Record<number, T>>): [number, T] {
  const found = Object.keys(table).map(Number).sort((a, b) => a - b)[0];
  return [found, table[found]];
}

export function uvtFor(year: number): Sourced {
  const [fromYear, entry] = latestAtOrBefore(UVT, year) ?? earliest(UVT);
  return {
    value: entry.minor,
    standing: fromYear !== year ? 'reference' : entry.draft ? 'pending' : 'official',
    fromYear,
    source: entry.source,
    sourceEn: entry.sourceEn,
  };
}

/**
 * Whether a figure is standing in for a year it cannot describe.
 *
 * Borrowing last year's while this year's is still unpublished is reasonable.
 * Borrowing a LATER year's - which is what a 2023 return did while only 2026
 * was on record - is not: the figure is known, it is simply not here, and a
 * return filed on it would be wrong rather than approximate.
 */
export function borrowedFromLater(parameter: Sourced, year: number): boolean {
  return parameter.standing !== 'official' && parameter.fromYear > year;
}

export function minimumWageFor(year: number): Sourced {
  const [fromYear, entry] = latestAtOrBefore(MINIMUM_WAGE, year) ?? earliest(MINIMUM_WAGE);
  return {
    value: entry.minor,
    standing: fromYear !== year ? 'reference' : entry.draft ? 'pending' : 'official',
    fromYear,
    source: entry.source,
    sourceEn: entry.sourceEn,
  };
}

/**
 * The inflationary component to start a year's simulation with.
 *
 * In order of preference:
 *
 * 1. The official figure for that year, once it is published.
 * 2. Past the first half of the year - Jose's line, six months - an estimate
 *    from this year's own data, because by then the year has said enough about
 *    itself to beat last year's figure.
 * 3. Otherwise last year's official figure, as a reference.
 *
 * `today` is a parameter so the rule can be tested at any point in a year.
 */
export function inflationaryFor(
  year: number, today: Date = new Date(), months: readonly InflationMonth[] = [],
  weeks: readonly DepositWeek[] = [],
): Sourced {
  const official = INFLATIONARY_OFFICIAL[year];
  if (official) {
    return {
      value: official.scaled, standing: 'official', fromYear: year,
      source: official.source, sourceEn: official.sourceEn,
    };
  }

  const pastHalf = today.getFullYear() > year
    || (today.getFullYear() === year && today.getMonth() >= 6);
  const rate = depositRateFor(year, today, weeks);
  const inflation = yearInflationSoFar(months, year) ?? INFLATION_AS_SHIPPED[year] ?? null;
  if (pastHalf && rate && inflation) {
    const at = Number(inflation.month.slice(5)) - 1;
    const pct = percentEs(inflation.inflationPct);
    return {
      value: Math.round((inflation.inflationPct / rate.ratePct) * 1_000_000),
      standing: 'estimate',
      fromYear: year,
      source: `IPC 12 meses ${pct}% (DANE, ${MONTHS_ES[at]} ${year}) ÷ ${rate.source}`,
      sourceEn: `12-month CPI (IPC) ${inflation.inflationPct.toFixed(2)}% (DANE, ${MONTHS_EN[at]} ${year}) ÷ ${rate.sourceEn}`,
    };
  }

  const borrowed = latestAtOrBefore(INFLATIONARY_OFFICIAL, year - 1) ?? earliest(INFLATIONARY_OFFICIAL);
  return {
    value: borrowed[1].scaled,
    standing: 'reference',
    fromYear: borrowed[0],
    source: borrowed[1].source,
    sourceEn: borrowed[1].sourceEn,
  };
}

/** The three parameters that change by year, with their standing, for the screen to explain. */
export function parametersFor(
  year: number, today: Date = new Date(), months: readonly InflationMonth[] = [],
  weeks: readonly DepositWeek[] = [],
): {
  uvt: Sourced; minimumWage: Sourced; inflationary: Sourced;
} {
  return {
    uvt: uvtFor(year),
    minimumWage: minimumWageFor(year),
    inflationary: inflationaryFor(year, today, months, weeks),
  };
}

/**
 * Puts a year's own UVT and minimum wage back, when what is stored is another
 * year's.
 *
 * These two are not figures anybody types: they are looked up, and the form
 * fills them in. Before the module knew one year from another it filled every
 * year with the current one's, so simulations saved then carry them - Jose
 * opened tax year 2024, saw "Oficial: UVT $47.065" stated above the box and
 * $52.374 inside it.
 *
 * Only a figure that is exactly some OTHER year's table entry is replaced.
 * That is the signature of a fill, and it is the one thing that cannot be a
 * decision: nobody types 52.374 into a 2024 return by hand. Anything else -
 * a figure off the tables, a correction against a resolution this app has not
 * been taught - is left exactly as it is, because it can only have been
 * chosen.
 */
export function useThisYearsParameters(
  inputs: TaxInputs, today: Date = new Date(), months: readonly InflationMonth[] = [],
  weeks: readonly DepositWeek[] = [],
): TaxInputs {
  const year = inputs.year;
  const mine = parametersFor(year, today, months, weeks);

  const anotherYears = (table: Readonly<Record<number, number>>, value: number): boolean =>
    Object.entries(table).some(([from, known]) => Number(from) !== year && known === value);

  const uvts = Object.fromEntries(Object.entries(UVT).map(([at, one]) => [at, one.minor]));
  const wages = Object.fromEntries(Object.entries(MINIMUM_WAGE).map(([at, one]) => [at, one.minor]));

  const next = { ...inputs };
  if (next.uvtMinor !== mine.uvt.value && anotherYears(uvts, next.uvtMinor)) {
    next.uvtMinor = mine.uvt.value;
  }
  if (next.minimumWageMinor !== mine.minimumWage.value && anotherYears(wages, next.minimumWageMinor)) {
    next.minimumWageMinor = mine.minimumWage.value;
  }
  // The inflationary component follows the app's figure while the box holds
  // what the app last put there: the same figure it remembers giving
  // (`inflationaryGiven`), or one it gave before it remembered. A figure
  // typed by the person differs from both and stays.
  // A figure the app gave before it remembered is the app's even when a
  // `inflationaryGiven` is stored beside it: until 2026-12-30 `withDefaults`
  // laid the defaults' own figure into simulations saved without one, and a
  // save afterwards kept it, so the box stayed on 11 September's 62,0896 %
  // (Jose, 2026-12-30: "¿Por qué veo dos componentes inflacionario?").
  const given = next.inflationaryGiven ?? null;
  const fromApp = (given !== null && next.inflationaryScaled === given)
    || (INFLATIONARY_GIVEN_BEFORE[year] ?? []).includes(next.inflationaryScaled);
  if (fromApp) {
    next.inflationaryScaled = mine.inflationary.value;
    next.inflationaryGiven = mine.inflationary.value;
  }
  return next;
}

/** The layout of the form. 2: yields in rentas de capital, casillas 58 to 61. */
export const FORM_REVISION = 2;

export function defaultInputs(year: number, today: Date = new Date()): TaxInputs {
  const parameters = parametersFor(year, today);

  return {
    year,
    formRevision: FORM_REVISION,
    ...(year >= REFORM_FROM_YEAR ? { reformText: REFORM_TEXT } : {}),
    uvtMinor: parameters.uvt.value,
    minimumWageMinor: parameters.minimumWage.value,

    employment: 'ordinary',
    dependents: 0,

    monthlySalaryMinor: 0,
    monthsWorked: 12,
    otherLabourIncomeMinor: 0,

    // Only used while there is no minimum wage to work the steps out from,
    // which with the table above is never. Kept at the spreadsheet's 1%.
    solidarityScaled: 10_000,

    feeIncomeMinor: 0,
    feeNonTaxableMinor: 0,
    feeCostsMinor: 0,

    capitalIncomeMinor: 0,
    passiveCapitalMinor: 0,
    capitalCostsMinor: 0,
    otherIncomeMinor: 0,
    otherCostsMinor: 0,

    financialYieldMinor: 0,
    capitalNonTaxableTypedMinor: 0,
    inflationaryScaled: parameters.inflationary.value,
    inflationaryGiven: parameters.inflationary.value,

    voluntaryPayrollMinor: 0,
    voluntaryOwnMinor: 0,
    housingInterestMinor: 0,
    healthPolicyMinor: 0,
    otherDeductionsMinor: 0,
    gmfPaidMinor: 0,
    typedYieldMinor: 0,
    typedYieldWithheldMinor: 0,
    typedCashbackMinor: 0,
    gmfTypedMinor: 0,

    labourExemptScaled: 250_000,   // 25%, E.T. art. 206 num. 10
    dependentMonthlyCapUvt: 32,    // 10% con tope de 32 UVT al mes, art. 387
    healthPolicyCapUvt: 16,        // 16 UVT al mes, art. 387
    globalCapScaled: 400_000,      // 40%, art. 336 num. 3
    // The renta exenta cap (790 UVT, Ley 2277 de 2022), the overall cap of
    // art. 336 num. 3 (1,340 UVT) and the 72 UVT per dependent - or, from
    // 2027 under the reform, 630, 1,180 and none (`law.ts`).
    ...capsOf({ year }),
    eInvoicePurchasesMinor: 0,
    eInvoiceCapUvt: 240,           // 1% con tope de 240 UVT, art. 336 num. 5

    occasionalTaxMinor: 0,

    // Worked out month by month by the app until a payslip's figure is typed.
    monthlyWithholdingMinor: Array.from({ length: 12 }, () => null),
    extraWithholdingMinor: [0, 0, 0, 0],
    extraWithholdingLabels: ['', '', '', ''],
    creditFromLastYearMinor: 0,
    advancePaidMinor: 0,

    voluntaryCapUvt: 3800,              // art. 126-1
    voluntaryIncomeShareScaled: 300_000, // 30% de los ingresos, art. 126-1
  };
}


/**
 * Lays references into every box still at zero, and nothing else.
 *
 * "Still at zero" is the whole of the care here. A figure the person typed is
 * theirs and is never replaced; a zero that was never touched is a gap. The
 * caller makes this a one-time act per year, so a zero typed on purpose after
 * it ran is left alone too.
 */
export function fillGaps(inputs: TaxInputs, references: Partial<TaxInputs>): TaxInputs {
  const next: Record<string, unknown> = { ...inputs };

  for (const [key, value] of Object.entries(references)) {
    const current = (inputs as unknown as Record<string, unknown>)[key];

    if (Array.isArray(value) && Array.isArray(current)) {
      // A month's withholding left to the app (null) is a gap too.
      next[key] = current.map((one, at) => (one === 0 || one === null ? (value[at] ?? one) : one));
    } else if (typeof value === 'number' && current === 0) {
      next[key] = value;
    } else if (typeof value === 'string' && key === 'employment' && current === 'ordinary') {
      // The default kind is a gap too: nobody chose "ordinary", it was simply
      // what the form started on.
      next[key] = value;
    }
  }

  return next as unknown as TaxInputs;
}

/**
 * Moves what revision 1 of the form put in the wrong boxes.
 *
 * Revision 1 laid the spreadsheet's 10.000.000 and 5.000.000 into rentas no
 * laborales. Only a 2026 simulation still holding exactly those two figures,
 * with nothing in rentas de capital, is touched: that is the fill and nothing
 * anyone typed. A simulation saved under revision 2 or later is never touched.
 */
function upgrade(year: number, stored: Partial<TaxInputs>): Partial<TaxInputs> {
  if (stored.formRevision !== undefined) return stored;
  if (year !== 2026
    || stored.otherIncomeMinor !== 1_000_000_000
    || stored.otherCostsMinor !== 500_000_000
    || (stored.capitalIncomeMinor ?? 0) !== 0) return stored;

  return {
    ...stored,
    otherIncomeMinor: 0,
    otherCostsMinor: 0,
    capitalIncomeMinor: 1_000_000_000,
    financialYieldMinor: stored.financialYieldMinor || 1_000_000_000,
  };
}

/**
 * A stored simulation, with anything added to the form since it was saved.
 *
 * The form will grow - a new line, a new cap - and a simulation saved before
 * that must still open. So what is stored lays over the defaults rather than
 * replacing them, and the fixed-length lists are padded back to their length.
 */
export function withDefaults(year: number, stored: Partial<TaxInputs>): TaxInputs {
  const base = defaultInputs(year);
  let merged: TaxInputs = { ...base, ...upgrade(year, stored), year };
  // A simulation saved before the app remembered the inflationary figure it
  // gave carries none: the defaults' figure is not what it gave, so leave it
  // unknown and let `useThisYearsParameters` tell an app's figure by its value.
  if (stored.inflationaryScaled !== undefined && stored.inflationaryGiven === undefined) {
    delete (merged as { inflationaryGiven?: number }).inflationaryGiven;
  }
  // A simulation of 2027 or later saved before the reform was known carries
  // today's caps; it now starts under the reform, so those move with it.
  if (stored.reform === undefined && Object.keys(stored).length > 0) {
    merged = withReform({ ...merged, reform: false }, true);
    delete (merged as { reform?: boolean }).reform;
  }

  const pad = (list: readonly number[] | undefined, length: number) =>
    Array.from({ length }, (_, at) => list?.[at] ?? 0);
  // Payroll withholding: null is the app's figure. Twelve zeros were never
  // typed - they are what the form held before the app worked it out
  // (2026-12-14) - so they become the app's figure too; any other list keeps
  // every month as it was, a zero included.
  const months = stored.monthlyWithholdingMinor;
  const neverTyped = !months || months.every(one => one === 0 || one === null || one === undefined);
  const withholding = Array.from({ length: 12 }, (_, at) =>
    neverTyped ? null : months?.[at] ?? null);

  // Once per simulation, when it was saved under an earlier text of the
  // reform (`reformText`): the UVT per dependent went 72 -> 0 (the bill as
  // filed) -> 72 inside the cap (first debate) -> 36 (both plenaries,
  // 2026-12-18) -> 40 outside the cap (texto conciliado, 2026-12-20), so a
  // figure an earlier text suggested moves to today's; and
  // the 2027 minimum wage the app suggested before the agreement moves to the
  // agreed one. Any other figure was typed and stays; so does whatever the
  // person types afterwards, the simulation then carrying today's text.
  if (year >= REFORM_FROM_YEAR && stored.reformText !== REFORM_TEXT) {
    if (underReform(merged) && (stored.dependentUvt === 0 || stored.dependentUvt === 72 || stored.dependentUvt === 36)) {
      merged.dependentUvt = CAPS_REFORM.dependentUvt;
    }
    if (year === 2027 && stored.minimumWageMinor === MINIMUM_WAGE_2027_SCENARIO_MINOR) {
      merged.minimumWageMinor = MINIMUM_WAGE[2027].minor;
    }
    merged.reformText = REFORM_TEXT;
  }

  return {
    ...merged,
    monthlyWithholdingMinor: withholding,
    extraWithholdingMinor: pad(stored.extraWithholdingMinor, 4),
    extraWithholdingLabels: Array.from({ length: 4 }, (_, at) =>
      stored.extraWithholdingLabels?.[at] ?? ''),
  };
}
