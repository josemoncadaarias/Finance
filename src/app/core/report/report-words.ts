/**
 * The report's words, resolved once and handed to the analyses.
 *
 * The analyses are pure functions, so they cannot reach for a service; and
 * they must not carry Spanish in their source, because the app is
 * multilingual and no user-facing string belongs in code. So the words are
 * looked up once, here, and travel inside `ReportData`.
 *
 * A test hands over `PLACEHOLDER_WORDS` and checks the figures, which is what
 * it is actually testing.
 */

import { SPANISH, type TranslationKey } from '../i18n/translations';

/** Every word the report says. Adding an analysis adds its labels here. */
export const REPORT_KEYS = [
  'report.title',
  'report.file',
  'report.sheet.summary',
  'report.sheet.movements',
  'report.period',
  'report.account',
  'report.allAccounts',
  'report.madeOn',
  'report.partial',

  'report.headline',
  'report.headline.income',
  'report.headline.expenses',
  'report.headline.balance',
  'report.headline.saved',
  'report.headline.savedNote',
  'report.headline.movements',
  // The two the summary screen shows beside income and spending, in its own
  // words: the report must not name the same thing differently.
  'summary.moved',
  'summary.received',
  'report.headline.perDay',
  'report.headline.perDayNote',
  'report.headline.biggest',
  'report.headline.topCategory',
  'report.headline.overspent',
  'report.headline.inPerDay',

  'report.versus',
  'report.versus.sameDays',
  'report.versus.categories',

  'report.byMonth',
  'report.byMonth.average',
  'report.byMonth.above',
  'report.byMonth.spending',
  'report.byMonth.income',
  'report.byMonth.both',
  'report.byMonth.left',

  'report.ahead',
  'report.ahead.today',
  'report.ahead.projected',
  'report.ahead.perMonth',

  'report.recurring',
  'report.recurring.months',
  'report.recurring.each',
  'report.recurring.total',
  'report.recurring.what',

  'report.repeated',
  'report.repeated.row',
  'report.repeated.each',
  'report.repeated.total',

  'report.jump',
  'report.jump.grew',
  'report.jump.noNote',
  'report.jump.gone',

  'report.categories',
  'report.categories.row',
  'report.categories.total',
  'report.categories.moved',
  'report.categories.refunded',
  'report.categories.spent',
  'report.categories.refundedNote',
  'report.categories.and',

  'report.income',
  'report.income.total',
  'report.about.income',

  'report.savings',
  'report.savings.row',
  'report.savings.total',
  'report.savings.received',
  'report.about.savings',

  'report.biggest',
  'report.biggest.row',

  'report.accounts',
  'report.accounts.row',
  'report.accounts.own',

  'report.caps',
  'report.caps.row',
  'report.caps.of',
  'report.caps.over',

  'report.column.share',
  'report.column.amount',
  'report.column.count',
  'report.movement.date',
  'report.movement.account',
  'report.movement.category',
  'report.movement.note',
  'report.movement.amount',
  'report.movement.currency',
  'report.movement.inPesos',
  'report.movement.kind',
  'report.flow.in',
  'report.flow.out',
  'report.flow.moved',
  'report.flow.received',
  'report.flow.refund',

  // The year's summary (sections-year.ts).
  'report.year',
  'report.about.year',
  'report.year.dearest',
  'report.year.cheapest',
  'report.year.bestLeft',
  'report.year.redMonths',
  'report.year.redMonths.of',
  'report.year.debtPaid',
  'report.year.debtPaid.note',
  'report.year.yields',
  'report.year.yields.note',
  'report.year.invested',
  'report.year.invested.note',
  'report.year.cashback',
  'report.year.withTyped',
  'report.year.gmf',
  'report.year.caps',
  'report.about.year-caps',
  'report.year.caps.kept',

  // The yields summary (sections-yields.ts).
  'report.yields.title',
  'report.yields.file',
  'report.yields.sheet.days',
  'report.yields.days.base',
  'report.yields.days.rate',
  'report.yields.days.gross',
  'report.yields.nothing',
  'report.yields.allAccounts',
  'report.yields.headline',
  'report.yields.net',
  'report.yields.perDay',
  'report.yields.perDayNote',
  'report.yields.effective',
  'report.yields.effectiveNote',
  'report.yields.versusBefore.base',
  'report.yields.versusBefore.estimated',
  'report.yields.note.coverage',
  'report.yields.note.coverage.one',
  'report.yields.note.stale',
  'report.yields.note.estimated.on',
  'report.yields.note.estimated.between',
  'report.yields.net.withEstimate',
  'report.yields.estimated',
  'report.yields.estimatedNote',
  'report.yields.effectiveNote.withEstimate',
  'report.yields.estimatedRow',
  'report.yields.bankRow',
  'report.yields.note.bank',
  'report.yields.note.bank.one',
  'report.yields.note.estimated',
  'report.yields.inflation.one',
  'report.yields.inflation.borrowed',
  'report.yields.inflation.keptNote.withEstimate',
  'report.about.headline',
  'report.about.caps',
  'report.about.versus',
  'report.about.jumps',
  'report.about.categories',
  'report.about.categories-versus',
  'report.about.recurring',
  'report.about.repeated',
  'report.about.by-month',
  'report.about.ahead',
  'report.about.accounts',
  'report.about.biggest',
  'report.yields.about.headline',
  'report.yields.about.inflation',
  'report.yields.about.growth',
  'report.yields.about.soFar',
  'report.yields.about.byAccount',
  'report.yields.about.byProduct',
  'report.yields.about.byMonth',
  'report.yields.about.versusBefore',
  'report.yields.interest',
  'report.yields.interestNote',
  'report.yields.invested',
  'report.yields.investedNote',
  'report.yields.investedRateNote',
  'report.yields.growth',
  'report.yields.growth.base',
  'report.yields.growth.more',
  'report.yields.growth.less',
  'report.yields.growth.onlyEarned',
  'report.yields.growth.putIn',
  'report.yields.growth.tookOut',
  'report.yields.soFar',
  'report.yields.investedSoFar',
  'report.yields.about.investedSoFar',
  'report.yields.investedSoFar.up',
  'report.yields.investedSoFar.down',
  'report.yields.note.growth',
  'report.yields.note.notMine',
  'report.yields.note.notMine.many',
  'report.yields.inflation',
  'report.yields.inflation.real',
  'report.yields.inflation.ahead',
  'report.yields.inflation.behind',
  'report.yields.inflation.rate',
  'report.yields.inflation.published',
  'report.yields.inflation.took',
  'report.yields.inflation.tookNote',
  'report.yields.inflation.kept',
  'report.yields.inflation.keptNote',
  'report.yields.withheld',
  'report.yields.withheldNote',
  'report.yields.byAccount',
  'report.yields.byProduct',
  'report.yields.rows.accounts',
  'report.yields.rows.products',
  'report.yields.rateNote',
  'report.yields.byMonth',
  'report.yields.byMonth.average',
  'report.yields.versusBefore',
  'report.yields.sameDays',
  'report.yields.bank.computed',
  'report.yields.bank.paid',
  'report.yields.notes',
  'report.yields.note.projection',
  'report.yields.note.pending',
  'report.yields.note.withheldDays',
  'report.yields.note.bestRate',
  'report.yields.note.noRate',
  'report.yields.open',
] as const satisfies readonly TranslationKey[];

export type ReportWordKey = (typeof REPORT_KEYS)[number];
export type ReportWords = Record<ReportWordKey, string>;

/** Builds them from whatever the app uses to translate. */
export function reportWords(translate: (key: ReportWordKey) => string): ReportWords {
  const words = {} as ReportWords;
  for (const key of REPORT_KEYS) words[key] = translate(key);
  return words;
}

/**
 * The words a test runs with: the real Spanish ones.
 *
 * Not the keys themselves, which was the first idea. A phrase carries
 * `{placeholders}` that the analyses fill in, and keys have none - so a test
 * could not tell a figure that was substituted from one that was silently
 * dropped. Running on the real phrases also means a placeholder renamed in
 * the dictionary and not in the code fails here, which is exactly where it
 * should fail.
 *
 * The tests still never assert the wording, only what was put into it, so
 * improving a phrase breaks nothing.
 */
export const TEST_WORDS: ReportWords = reportWords(key => SPANISH[key]);

/**
 * `{placeholders}` in a phrase that already came out of the dictionary.
 *
 * Here rather than beside the analyses: they are split across two files now,
 * and having one import it from the other made a cycle - the list of analyses
 * ran before the file holding half of them had finished loading.
 */
export function fill(phrase: string, values: Record<string, string | number>): string {
  return phrase.replace(/\{(\w+)\}/g, (whole, name: string) =>
    (name in values ? String(values[name]) : whole));
}
