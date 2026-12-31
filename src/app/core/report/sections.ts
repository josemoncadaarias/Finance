/**
 * The analyses themselves.
 *
 * Each one is a pure function from `ReportData` to a block, or to null when it
 * has nothing to say about this period. They know nothing about screens or
 * spreadsheets, which is what lets both read them, and nothing about the
 * database, which is what lets the test runner run them.
 *
 * They add up the period with `totalsOf` and `slicesOf` - the summary screen's
 * own functions, not copies of them. The report must never be able to disagree
 * with the screen the user just came from.
 */

import { slicesOf, totalsOf, type Movement, type Slice } from '../../features/movements/group-movements';
import {
  count, date, money, percent, text,
  type Block, type FiguresBlock, type RankedBlock, type Section, type Value,
} from './blocks';
import { daysElapsed, type ReportData } from './report-data';
import { fill } from './report-words';
import { differenceForReading, formatForReading } from '../database/money';
import {
  versusBefore, categoriesVersusBefore, recurringSpending, repeatedCharges, spendingByMonth, balanceAhead, unusualJumps,
} from './sections-over-time';
import { capsOfYear, yearAtAGlance } from './sections-year';


/** What a movement is worth here, always positive. */
function amount(movement: Movement, data: ReportData): number {
  return Math.abs(data.basis === 'own'
    ? movement.transaction.amount_minor
    : movement.transaction.amount_base_minor);
}

// ---------------------------------------------------------------------------

/**
 * The figures that answer "how did this period go" before anything is read.
 *
 * Income, spending and what is left are the three anyone looks for. The rest
 * are there because they explain those three: the average says whether the
 * total is a pace or an accident, and the biggest expense plus the biggest
 * category are, more often than not, the whole explanation.
 */
export const headlineFigures: Section<ReportData> = data => {
  if (data.movements.length === 0) return null;

  const words = data.words;
  const totals = totalsOf(data.movements, data.basis);
  // As the two above it are shown, so the three add up on screen.
  const balance = differenceForReading(totals.inMinor, totals.outMinor, data.currency);
  const { days, whole } = daysElapsed(data);

  const figures: FiguresBlock['figures'] = [
    { label: words['report.headline.income'], value: money(totals.inMinor, data.currency), tone: 'good' },
    { label: words['report.headline.expenses'], value: money(totals.outMinor, data.currency), tone: 'bad' },
    {
      label: words['report.headline.balance'],
      value: money(balance, data.currency),
      tone: balance < 0 ? 'bad' : 'good',
      note: balance < 0 ? words['report.headline.overspent'] : undefined,
    },
  ];

  /*
   * What was left of what came in.
   *
   * Only when something came in AND something was left. With no income the
   * fraction has nothing to divide by; with a negative balance it produces
   * figures like -1,565%, which is what Jose's September really works out to
   * - a month whose income landed in another account - and which reads as a
   * broken number rather than as a fact. The balance above is already red and
   * already says he spent more than he received, which is the same news said
   * in a way that can be believed.
   */
  if (totals.inMinor > 0 && balance >= 0) {
    figures.push({
      label: words['report.headline.saved'],
      value: percent(Math.round((balance / totals.inMinor) * 100)),
      tone: balance < 0 ? 'bad' : 'good',
      note: words['report.headline.savedNote'],
    });
  }

  // Money moved between the user's own accounts, and money that arrived that
  // way. The summary screen shows both beside income and spending, and the
  // report has to as well: the categories further down include what was
  // moved, so leaving it out here left a total that could not be reconciled
  // with the one above it - 16.6M of spending against 18.07M of categories,
  // with nothing on the page explaining the 1.47M between them.
  if (totals.movedMinor > 0) {
    figures.push({ label: words['summary.moved'], value: money(totals.movedMinor, data.currency) });
  }
  if (totals.receivedMinor > 0) {
    figures.push({ label: words['summary.received'], value: money(totals.receivedMinor, data.currency) });
  }

  figures.push({ label: words['report.headline.movements'], value: count(data.movements.length) });

  // The daily average, over the days that have HAPPENED. Over the whole of a
  // month that is only three weeks old it would read a third low, and low is
  // the direction that tells the user what they would like to hear.
  if (days > 0 && totals.outMinor > 0) {
    figures.push({
      label: words['report.headline.perDay'],
      value: money(Math.round(totals.outMinor / days), data.currency),
      note: whole ? undefined : fill(words['report.headline.perDayNote'], { days }),
    });
  }

  // What came in a day, beside what went out. Both or neither: one alone
  // invites the reader to compare it against a total instead of its opposite.
  if (days > 0 && totals.inMinor > 0) {
    figures.push({
      label: words['report.headline.inPerDay'],
      value: money(Math.round(totals.inMinor / days), data.currency),
      note: whole ? undefined : fill(words['report.headline.perDayNote'], { days }),
    });
  }

  const spent = data.movements.filter(movement => movement.flow === 'out');
  if (spent.length > 0) {
    const biggest = spent.reduce((worst, movement) =>
      amount(movement, data) > amount(worst, data) ? movement : worst);
    figures.push({
      label: words['report.headline.biggest'],
      value: money(amount(biggest, data), data.currency),
      note: biggest.transaction.description?.trim() || biggest.label,
    });
  }

  const top = slicesOf(data.movements, data.basis).find(slice => slice.flow === 'out');
  if (top) {
    figures.push({
      label: words['report.headline.topCategory'],
      value: text(top.label),
      note: `${top.percent}% · ${words['report.column.amount']}`,
    });
  }

  return { kind: 'figures', id: 'headline', title: words['report.headline'], about: words['report.about.headline'], figures };
};

// ---------------------------------------------------------------------------

/**
 * The period's categories, each on its own side of the money.
 *
 * `slicesOf` is the summary screen's own, so a category's figure is the same
 * figure the donut draws. What the report does differently is split them
 * (Jose, 2026-12-31, on his 2026: "En qué gastaste" listed his salary, his
 * savings and his spending in one list, and "Corrección del banco" twice with
 * two different positive figures - "no se entiende nada"):
 *
 *   - spending: what left, net of what came back in the same category;
 *   - what came in: income, by category;
 *   - what was moved to, or came from, a saving of one's own kept out of the
 *     balance (an investment, a CDT): neither spending nor income.
 *
 * Counted per side, so a category used both ways ("Depósitos" for income on a
 * debit account and for refunds on a card) says how many movements are behind
 * each of its two rows, not the sum of both.
 */
function sidesOf(data: ReportData) {
  const slices = slicesOf(data.movements, data.basis);
  const behind = new Map<string, number>();
  for (const movement of data.movements) {
    const key = `${movement.flow === 'refund' ? 'out' : movement.flow}|${movement.label}`;
    behind.set(key, (behind.get(key) ?? 0) + 1);
  }
  const row = (slice: Slice) => ({
    label: slice.label,
    behind: behind.get(`${slice.flow}|${slice.label}`),
    icon: slice.icon,
    customIconId: slice.customIconId,
  });
  return {
    spent: slices.filter(slice => slice.flow === 'out' && slice.amountMinor > 0),
    // A category whose refunds came to more than was spent in it. Not
    // negative spending, and not income either: it is already taken off the
    // spending total, which is what the list's total says.
    gaveBack: slices.filter(slice => slice.flow === 'out' && slice.amountMinor < 0),
    came: slices.filter(slice => slice.flow === 'in' && slice.amountMinor > 0),
    moved: slices.filter(slice => slice.flow === 'moved' && slice.amountMinor > 0),
    received: slices.filter(slice => slice.flow === 'received' && slice.amountMinor > 0),
    row,
  };
}

/**
 * A row's share of a total, to one decimal: across a year most categories are
 * under 1 %, and a whole-number 0 % reads as nothing. A share too small to
 * show even then is kept as it is, above zero, so the screen can say "<0,1 %"
 * rather than "0 %" beside money that was really spent.
 */
function shareOf(part: number, whole: number): number {
  if (whole <= 0 || part <= 0) return 0;
  const exact = (part / whole) * 100;
  const rounded = Math.round(exact * 10) / 10;
  return rounded > 0 ? rounded : exact;
}

/**
 * "En qué gastaste": spending only, one row per category.
 *
 * The total is the headline's own "Gastos" (`outMinor`), so the two agree by
 * construction. When a category got back more than was spent in it, that
 * difference is already off the total and not a row of its own; the line
 * under the total says how much, and where.
 */
export const categoryBreakdown: Section<ReportData> = data => {
  const sides = sidesOf(data);
  if (sides.spent.length === 0) return null;

  const words = data.words;
  const sum = sides.spent.reduce((all, slice) => all + slice.amountMinor, 0);
  const rows: RankedBlock['rows'] = sides.spent
    .sort((a, b) => b.amountMinor - a.amountMinor)
    .map(slice => ({
      ...sides.row(slice),
      value: money(slice.amountMinor, data.currency),
      share: shareOf(slice.amountMinor, sum),
      flow: 'out' as const,
    }));

  const totals = totalsOf(data.movements, data.basis);
  const back = -sides.gaveBack.reduce((all, slice) => all + slice.amountMinor, 0);
  const totalNote = back > 0
    ? fill(words['report.categories.refundedNote'], {
      amount: formatForReading(back, data.currency),
      names: listOf(sides.gaveBack.map(slice => slice.label), words['report.categories.and']),
    })
    : undefined;

  return {
    kind: 'ranked',
    id: 'categories',
    title: words['report.categories'],
    about: words['report.about.categories'],
    rowsAre: words['report.categories.row'],
    rows,
    totalLabel: words['report.categories.spent'],
    total: money(totals.outMinor, data.currency),
    totalNote,
  };
};

/** "A, B y C". */
function listOf(names: readonly string[], and: string): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} ${and} ${names[names.length - 1]}`;
}

/**
 * "De dónde entró tu dinero": income only, by category, with each one's
 * share of it. The total is the headline's own "Ingresos".
 */
export const incomeBreakdown: Section<ReportData> = data => {
  const sides = sidesOf(data);
  if (sides.came.length === 0) return null;

  const totals = totalsOf(data.movements, data.basis);
  const rows: RankedBlock['rows'] = sides.came
    .sort((a, b) => b.amountMinor - a.amountMinor)
    .map(slice => ({
      ...sides.row(slice),
      value: money(slice.amountMinor, data.currency),
      share: shareOf(slice.amountMinor, totals.inMinor),
      flow: 'in' as const,
    }));

  return {
    kind: 'ranked',
    id: 'income',
    title: data.words['report.income'],
    about: data.words['report.about.income'],
    rowsAre: data.words['report.categories.row'],
    rows,
    totalLabel: data.words['report.income.total'],
    total: money(totals.inMinor, data.currency),
  };
};

/**
 * "Lo que pasaste a tus ahorros": money moved to an account or saving of the
 * person's own that is kept out of the balance (an investment, a CDT), and
 * money that came back from one. Neither is spending nor income, so it is
 * kept out of both lists above and their totals. The total is the headline's
 * own "Movido".
 */
export const savingsMoves: Section<ReportData> = data => {
  const sides = sidesOf(data);
  if (sides.moved.length === 0 && sides.received.length === 0) return null;

  const words = data.words;
  const byAmount = (a: Slice, b: Slice) => b.amountMinor - a.amountMinor;
  const rows: RankedBlock['rows'] = [
    ...sides.moved.sort(byAmount).map(slice => ({
      ...sides.row(slice), value: money(slice.amountMinor, data.currency), flow: 'moved' as const,
    })),
    ...sides.received.sort(byAmount).map(slice => ({
      ...sides.row(slice), value: money(slice.amountMinor, data.currency), flow: 'received' as const,
      note: words['report.savings.received'],
    })),
  ];

  const totals = totalsOf(data.movements, data.basis);
  return {
    kind: 'ranked',
    id: 'savings',
    title: words['report.savings'],
    about: words['report.about.savings'],
    rowsAre: words['report.savings.row'],
    rows,
    ...(totals.movedMinor > 0
      ? { totalLabel: words['report.savings.total'], total: money(totals.movedMinor, data.currency) }
      : {}),
  };
};

// ---------------------------------------------------------------------------

/** How many of the biggest are worth listing, and the fewest worth listing at all. */
const BIGGEST = 10;
const BIGGEST_AT_LEAST = 5;

/**
 * The biggest movements of the period.
 *
 * A month that went wrong is usually three movements, not thirty small ones,
 * and this is the fastest way to see whether that is the case. Below a handful
 * of movements the list is just the list again, so it says nothing and removes
 * itself.
 */
export const biggestMovements: Section<ReportData> = data => {
  const spent = data.movements.filter(movement => movement.flow === 'out');
  if (spent.length < BIGGEST_AT_LEAST) return null;

  const rows = [...spent]
    .sort((a, b) => amount(b, data) - amount(a, data))
    .slice(0, BIGGEST)
    .map(movement => ({
      label: movement.transaction.description?.trim() || movement.label,
      value: money(amount(movement, data), data.currency),
      icon: movement.icon,
      customIconId: movement.customIconId,
      flow: movement.flow,
      // The date and the category, which is what tells two similar amounts
      // apart when the note is empty or says the same thing twice.
      note: `${movement.transaction.occurred_on} · ${movement.label}`,
    }));

  return {
    kind: 'ranked',
    id: 'biggest',
    title: data.words['report.biggest'],
    about: data.words['report.about.biggest'],
    rowsAre: data.words['report.biggest.row'],
    rows,
  };
};

// ---------------------------------------------------------------------------

/**
 * Spending split by account, and only when that is a question.
 *
 * With one account chosen the answer is the whole report, so the section is
 * not there. With all of them it is the missing half of the donut: the
 * categories say what the money was for, and this says where it came from -
 * which card is carrying the month.
 */
export const spendingByAccount: Section<ReportData> = data => {
  if (data.account !== null) return null;

  const spent = new Map<number, { name: string; total: number; own: number; currency: string; behind: number }>();
  let all = 0;

  for (const movement of data.movements) {
    if (movement.flow !== 'out' && movement.flow !== 'refund') continue;

    const signed = movement.flow === 'refund' ? -amount(movement, data) : amount(movement, data);
    const id = movement.transaction.account_id;
    const found = spent.get(id);
    const own = movement.flow === 'refund' ? -Math.abs(movement.transaction.amount_minor) : Math.abs(movement.transaction.amount_minor);
    if (found) {
      found.total += signed;
      found.own += own;
      found.behind += 1;
    } else {
      spent.set(id, { name: movement.accountName, total: signed, own, currency: movement.currency, behind: 1 });
    }
    all += signed;
  }

  if (spent.size < 2) return null;

  const accounts = new Map(data.accounts.map(account => [account.id, account]));
  const rows = [...spent.entries()]
    .sort(([, a], [, b]) => b.total - a.total)
    .map(([id, found]) => ({
      label: found.name,
      value: money(found.total, data.currency),
      // To one decimal, as in "En qué gastaste": a whole 0 % reads as nothing.
      share: all > 0 ? shareOf(found.total, all) : undefined,
      behind: found.behind,
      icon: accounts.get(id)?.builtin_icon ?? null,
      customIconId: accounts.get(id)?.custom_icon_id ?? null,
      flow: 'out' as const,
      // An account in dollars or euros is already in pesos here; its own
      // figure beside it, so "$ 98" does not read as dollars (Jose, 2026-12-31).
      note: found.currency !== data.currency
        ? fill(data.words['report.accounts.own'], { amount: formatForReading(found.own, found.currency) })
        : undefined,
    }));

  return {
    kind: 'ranked',
    id: 'accounts',
    title: data.words['report.accounts'],
    about: data.words['report.about.accounts'],
    rowsAre: data.words['report.accounts.row'],
    rows,
    totalLabel: data.words['report.categories.spent'],
    total: money(all, data.currency),
  };
};

// ---------------------------------------------------------------------------

/**
 * The month's spending caps (Jose, 2026-10-28: idea approved): each cap,
 * what it has spent of what it allows, by the caps' own arithmetic - read
 * from Presupuestos, never worked out a second way. Only for a period inside
 * one month, and never when nothing is capped.
 */
export const capsOfMonth: Section<ReportData> = data => {
  const caps = data.caps;
  if (!caps || caps.rows.length === 0) return null;
  const rows: RankedBlock['rows'] = [...caps.rows]
    .sort((a, b) => b.percent - a.percent)
    .map(cap => ({
      label: cap.name,
      value: money(cap.spentMinor, 'COP'),
      share: cap.percent,
      note: fill(data.words[cap.state === 'passed' ? 'report.caps.over' : 'report.caps.of'], {
        percent: cap.percent,
        amount: plainMoney(cap.amountMinor, data.locale),
        over: plainMoney(Math.max(0, cap.spentMinor - cap.amountMinor), data.locale),
      }),
      flow: 'out' as const,
      tone: cap.state === 'passed' ? 'bad' as const : cap.state === 'good' ? 'good' as const : 'warn' as const,
    }));
  return {
    kind: 'ranked',
    id: 'caps',
    title: data.words['report.caps'],
    about: data.words['report.about.caps'],
    rowsAre: data.words['report.caps.row'],
    rows,
  };
};

/** A figure in pesos for a sentence, to the cent: "$ 350.000,00". */
function plainMoney(minor: number, locale: string): string {
  return `$ ${(minor / 100).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// ---------------------------------------------------------------------------

/**
 * The report, in the order it is read - on screen and on the sheet alike.
 *
 * A new analysis is a function above and a line here. Nothing else changes:
 * not the screen, not the spreadsheet.
 */
export const SECTIONS: readonly Section<ReportData>[] = [
  // What happened, then whether that is normal, then what is behind it.
  headlineFigures,
  // Only for a calendar year: what the year adds, right under its figures.
  yearAtAGlance,
  capsOfYear,
  versusBefore,
  unusualJumps,
  // Spending, what came in and what was set aside: three lists, never one.
  categoryBreakdown,
  incomeBreakdown,
  savingsMoves,
  categoriesVersusBefore,
  recurringSpending,
  repeatedCharges,
  spendingByMonth,
  balanceAhead,
  capsOfMonth,
  spendingByAccount,
  biggestMovements,
];

/** Runs them, dropping the ones with nothing to say. */
export function buildReport(data: ReportData): Block[] {
  return SECTIONS.map(section => section(data)).filter((block): block is Block => block !== null);
}

/** Re-exported so a caller needs only this module. */
export type { Block, Value };
