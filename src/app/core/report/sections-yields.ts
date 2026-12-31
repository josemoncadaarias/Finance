/**
 * The analyses of the yields summary.
 *
 * Each is a pure function from the facts gathered once (`YieldsReportData`)
 * to one block, or null when it has nothing to say - the same contract as
 * the money summary's (rule 20). The list at the bottom is the order on the
 * screen and in the spreadsheet.
 */

import { formatForReading } from '../database/money';
import { inflationReference } from '../inflation/inflation';
import { monthName } from '../filters/period';
import type { Block, ComparisonBlock, RankedBlock, Section, TrendBlock } from './blocks';
import { money, percent } from './blocks';
import { daysBetween } from './report-data';
import { fill } from './report-words';
import { averageBalance, investmentReturns, monthEndBalances } from './investments';
import { inPeriod, paidOf, type YieldDayRow, type YieldsReportData } from './yields-data';
import { isBankProductId } from '../yields/bank-months';

/** Keys an investment account below every estimate's negative product id. */
const INVESTMENT_KEY = 1_000_000_000;

/** A rate as stored - E.A. scaled by a million - as a percentage. */
const rateOf = (scaled: number): number => Math.round(scaled / 100) / 100;

const rateText = (scaled: number, locale: string): string =>
  `${rateOf(scaled).toLocaleString(locale, { maximumFractionDigits: 2 })} %`;

/** The days of this period, in the report's currency, with what was left out. */
function periodDays(data: YieldsReportData): { rows: YieldDayRow[]; amounts: Map<YieldDayRow, number> } {
  const rows: YieldDayRow[] = [];
  const amounts = new Map<YieldDayRow, number>();
  for (const day of data.days) {
    if (!inPeriod(data, day.on_date)) continue;
    const amount = data.inReportCurrency(paidOf(day), day.account_id, day.on_date);
    if (amount === null) continue;
    rows.push(day);
    amounts.set(day, amount);
  }
  return { rows, amounts };
}

const sum = (values: Iterable<number>): number => {
  let total = 0;
  for (const value of values) total += value;
  return total;
};

/** The days of the period an investment account was being watched: from its window to today. */
function investedDays(data: YieldsReportData, from: string): { first: string; last: string } {
  const start = data.period.from !== null && data.period.from > from ? data.period.from : from;
  const end = data.period.to !== null && data.period.to < data.today ? data.period.to : data.today;
  return { first: start, last: end };
}

/**
 * What was earning and what it earned, and the yearly rate that makes.
 *
 * The rate is worked out in PESO-DAYS: every peso counts only for the days it
 * was actually earning. A product worked out for 17 days brings 17 days of its
 * balance, a fund on record all year brings every day of its balance, and the
 * return of all of them over that capital is a daily rate, which is turned
 * into a yearly one by compounding: (1 + daily) ^ 365 - 1. Never a sum of
 * percentages. Jose, 2026-09-24: the first version put 98 million of products
 * worked out since September against the whole year, and said 5.49% where the
 * truth was 7.80%.
 *
 * An investment's return comes spread over the days it covers
 * (`investmentReturns`), and interest and an investment's gain are kept apart
 * as well as added up, because the DIAN does not treat them alike. What was
 * estimated for the days before an account was worked out is counted, and
 * counted apart, so the screen can say how much of the total it is.
 */
function earning(data: YieldsReportData) {
  const { rows, amounts } = periodDays(data);
  const interest = sum(amounts.values());
  const estimated = sum(rows.filter(day => day.estimated).map(day => amounts.get(day) ?? 0));

  // Each product once a day, however many parts its rate has.
  const baseOf = new Map<string, number>();
  for (const day of rows) {
    const key = `${day.product_id}|${day.on_date}`;
    if (!baseOf.has(key)) {
      baseOf.set(key, data.inReportCurrency(day.balance_minor, day.account_id, day.on_date) ?? 0);
    }
  }
  let capitalDays = sum(baseOf.values());
  const dates = rows.map(day => day.on_date);

  const returns = investmentReturns(data).filter(one => inPeriod(data, one.on_date));
  const invested = sum(returns.map(one => one.amount));
  for (const investment of data.investments) {
    const span = investedDays(data, investment.from);
    if (span.last < span.first) continue;
    capitalDays += averageBalance(data, investment, span.first, span.last) * daysBetween(span.first, span.last);
    dates.push(span.first, span.last);
  }

  dates.sort();
  const first = dates[0];
  const last = dates[dates.length - 1];
  const days = first === undefined ? 0 : daysBetween(first, last);
  const net = interest + invested;
  const daily = capitalDays > 0 ? net / capitalDays : null;
  const effective = daily === null ? null : Math.pow(1 + daily, 365) - 1;
  return {
    rows, amounts, returns, interest, invested, estimated, net, days, first, last,
    capitalDays,
    /** The money earning on an average day of the period. */
    averageBase: days > 0 ? capitalDays / days : 0,
    effective,
  };
}

/**
 * What the accounts earned in the period, apart: the interest of accounts
 * with products, net of withholding, and what investments grew by (a fund's
 * value, taken out or not). Together they are the yields headline's figure.
 * For the year's summary (`sections-year.ts`).
 */
export function earnedParts(data: YieldsReportData): { interest: number; invested: number } {
  const { interest, invested } = earning(data);
  return { interest, invested };
}

// ---------------------------------------------------------------------------

/**
 * The period in figures: what was earned, what was withheld, a day's worth on
 * average, and what that comes to as a yearly return on what was earning.
 *
 * The return is worked out, not quoted: two products at different rates and
 * a withholding in between make the rate on the product page the wrong
 * answer to "how much did my money actually earn".
 */
export const yieldHeadline: Section<YieldsReportData> = data => {
  const { rows, returns, interest, invested, estimated, net, days, effective: yearly } = earning(data);
  if ((rows.length === 0 && returns.length === 0) || days === 0) return null;
  const words = data.words;

  const withheld = sum(rows.map(day =>
    data.inReportCurrency(day.withholding_minor, day.account_id, day.on_date) ?? 0));
  const effective = yearly === null ? null : yearly * 100;

  const figures: Extract<Block, { kind: 'figures' }>['figures'] = [
    { label: words['report.yields.net'], value: money(Math.round(net), data.currency), tone: net >= 0 ? 'good' : 'bad',
      note: estimated !== 0 ? fill(words['report.yields.net.withEstimate'], { amount: formatForReading(Math.round(estimated), data.currency) }) : undefined },
    {
      label: words['report.yields.perDay'],
      value: money(Math.round(net / days), data.currency),
      note: fill(words['report.yields.perDayNote'], { days }),
    },
  ];
  // Interest and an investment's gain side by side, when there are both.
  if (rows.length > 0 && returns.length > 0) {
    figures.push(
      { label: words['report.yields.interest'], value: money(Math.round(interest), data.currency),
        note: words['report.yields.interestNote'] },
      { label: words['report.yields.invested'], value: money(Math.round(invested), data.currency),
        tone: invested >= 0 ? 'good' : 'bad', note: words['report.yields.investedNote'] },
    );
  }
  // What was not worked out but estimated, in its own box, in amber.
  if (estimated !== 0) {
    figures.push({
      label: words['report.yields.estimated'], value: money(Math.round(estimated), data.currency),
      tone: 'warn', note: words['report.yields.estimatedNote'],
    });
  }
  if (effective !== null && Number.isFinite(effective)) {
    figures.push({
      label: words['report.yields.effective'],
      value: percent(Math.round(effective * 100) / 100),
      note: words[estimated !== 0 ? 'report.yields.effectiveNote.withEstimate' : 'report.yields.effectiveNote'],
    });
  }
  if (withheld > 0) {
    figures.push({
      label: words['report.yields.withheld'],
      value: money(withheld, data.currency),
      tone: 'warn',
      note: words['report.yields.withheldNote'],
    });
  }

  return {
    kind: 'figures', id: 'yields-headline', title: words['report.yields.headline'],
    about: words['report.yields.about.headline'], figures,
  };
};

/**
 * Where it came from: account by account for all of them, product by product
 * for one - with the rate each is on today, which is what someone deciding
 * where to move money wants beside the figure.
 */
/**
 * A product as the reader knows it. An account holding a single product is
 * just the account - "Savings account" is a name the app gave, not one the
 * person would recognise - and across every account a product carries its
 * account's name in front.
 */
function productLabel(data: YieldsReportData, id: number): string {
  if (isBankProductId(id)) return data.words['report.yields.bankRow'];
  if (id < 0) return data.words['report.yields.estimatedRow'];
  const product = data.products.find(one => one.id === id);
  if (!product) return '?';
  const account = data.accounts.find(one => one.id === product.account_id);
  if (!account) return product.name;
  const alone = data.products.filter(one => one.account_id === product.account_id).length === 1;
  if (alone) return account.name;
  return data.account === null ? `${account.name} · ${product.name}` : product.name;
}

export const yieldByWhere: Section<YieldsReportData> = data => {
  const { rows, amounts } = periodDays(data);
  const perAccount = data.account === null;

  const totals = new Map<number, number>();
  const latest = new Map<number, YieldDayRow>();
  for (const day of rows) {
    const key = perAccount ? day.account_id : day.product_id;
    totals.set(key, (totals.get(key) ?? 0) + (amounts.get(day) ?? 0));
    const seen = latest.get(key);
    if (!seen || day.on_date > seen.on_date
        || (day.on_date === seen.on_date && day.annual_rate_scaled > seen.annual_rate_scaled)) {
      latest.set(key, day);
    }
  }
  // An investment account is one row, under the account, with the return it
  // made on what was in it this period in place of a rate it does not have.
  const investedRate = new Map<number, number>();
  if (perAccount) {
    for (const one of investmentReturns(data)) {
      if (!inPeriod(data, one.on_date)) continue;
      totals.set(one.account_id, (totals.get(one.account_id) ?? 0) + one.amount);
    }
    for (const investment of data.investments) {
      const span = investedDays(data, investment.from);
      const base = span.last < span.first ? 0 : averageBalance(data, investment, span.first, span.last);
      const days = span.last < span.first ? 0 : daysBetween(span.first, span.last);
      const earned = totals.get(investment.account_id) ?? 0;
      if (base > 0 && days > 0) investedRate.set(investment.account_id, Math.pow(1 + earned / base / days, 365) - 1);
      if (!totals.has(investment.account_id)) totals.set(investment.account_id, 0);
    }
  }
  if (totals.size < 2) return null;

  const grand = sum(totals.values());
  const nameOf = (key: number) => perAccount
    ? data.accounts.find(account => account.id === key)?.name ?? '?'
    : productLabel(data, key);
  const iconOf = (key: number) => perAccount ? data.accounts.find(account => account.id === key) : undefined;
  const noteOf = (key: number): string => {
    const rate = investedRate.get(key);
    if (rate !== undefined) {
      return fill(data.words['report.yields.investedRateNote'], {
        rate: `${(Math.round(rate * 10_000) / 100).toLocaleString(data.locale, { maximumFractionDigits: 2 })} %`,
      });
    }
    const day = latest.get(key);
    return day ? fill(data.words['report.yields.rateNote'], { rate: rateText(day.annual_rate_scaled, data.locale) }) : '';
  };

  const block: RankedBlock = {
    kind: 'ranked',
    id: 'yields-where',
    title: data.words[perAccount ? 'report.yields.byAccount' : 'report.yields.byProduct'],
    about: data.words[perAccount ? 'report.yields.about.byAccount' : 'report.yields.about.byProduct'],
    rowsAre: data.words[perAccount ? 'report.yields.rows.accounts' : 'report.yields.rows.products'],
    rows: [...totals.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([key, total]) => ({
        label: nameOf(key),
        value: money(Math.round(total), data.currency),
        share: grand > 0 && total > 0 ? Math.round((total / grand) * 1000) / 10 : 0,
        note: noteOf(key),
        icon: iconOf(key)?.builtin_icon ?? null,
        customIconId: iconOf(key)?.custom_icon_id ?? null,
        // Money that came in is green like every income on the summary; an
        // investment that lost over the period is not.
        flow: total >= 0 ? 'in' as const : 'out' as const,
      })),
    totalLabel: data.words['report.yields.net'],
    total: money(Math.round(grand), data.currency),
  };
  return block;
};

/**
 * Against inflation: did the money keep its value, and by how much.
 *
 * Jose, 2026-09-24. The same days and the same average as the headline, set
 * against the DANE's index over those days. Four figures: inflation at a
 * yearly pace, the real return ((1 + return) / (1 + inflation) - 1), what
 * inflation took from the money that was earning, and what is left of the
 * yield after it. A month the DANE has not published is estimated and the
 * note says which. Pesos only: the index says what pesos lost, and a report
 * of one dollar account has nothing to compare with it.
 */
export const yieldVersusInflation: Section<YieldsReportData> = data => {
  if (data.currency !== 'COP') return null;
  const { rows, returns, net, estimated, first, last, averageBase, capitalDays, effective } = earning(data);
  if ((rows.length === 0 && returns.length === 0) || effective === null || averageBase <= 0) return null;
  const inflation = inflationReference(data.inflation, first, last);
  if (inflation === null) return null;
  const words = data.words;

  // The same peso-days as the return, at the inflation's daily pace.
  const real = (1 + effective) / (1 + inflation.annual) - 1;
  const took = Math.round(capitalDays * (Math.pow(1 + inflation.annual, 1 / 365) - 1));
  const kept = Math.round(net) - took;
  const ahead = real >= 0;
  const round2 = (value: number) => Math.round(value * 10_000) / 100;

  const source = inflation.borrowed !== null
    ? fill(words['report.yields.inflation.borrowed'], { month: monthLabel(inflation.borrowed, data.locale) })
    : inflation.firstMonth === inflation.lastMonth
      ? fill(words['report.yields.inflation.one'], { month: monthLabel(inflation.lastMonth!, data.locale) })
      : fill(words['report.yields.inflation.published'], {
          from: monthName(new Date(`${inflation.firstMonth}-15T12:00:00`), data.locale),
          to: `${monthName(new Date(`${inflation.lastMonth}-15T12:00:00`), data.locale)} ${inflation.lastMonth!.slice(0, 4)}`,
        });

  return {
    kind: 'figures',
    id: 'yields-inflation',
    title: words['report.yields.inflation'],
    about: words['report.yields.about.inflation'],
    figures: [
      {
        label: words['report.yields.inflation.real'],
        value: percent(round2(real)),
        tone: ahead ? 'good' : 'bad',
        note: words[ahead ? 'report.yields.inflation.ahead' : 'report.yields.inflation.behind'],
      },
      {
        label: words['report.yields.inflation.rate'],
        value: percent(round2(inflation.annual)),
        note: source,
      },
      {
        label: words['report.yields.inflation.took'],
        value: money(took, data.currency),
        tone: 'warn',
        note: fill(words['report.yields.inflation.tookNote'], { amount: formatForReading(Math.round(averageBase), data.currency) }),
      },
      {
        label: words['report.yields.inflation.kept'],
        value: money(kept, data.currency),
        tone: kept >= 0 ? 'good' : 'bad',
        note: estimated !== 0
          ? fill(words['report.yields.inflation.keptNote.withEstimate'], { amount: formatForReading(Math.round(estimated), data.currency) })
          : words['report.yields.inflation.keptNote'],
      },
    ],
  };
};

/** "Septiembre 2026", in the reader's own language. */
function monthLabel(month: string, locale: string): string {
  const [year, at] = month.split('-').map(Number);
  const name = monthName(new Date(year, at - 1, 1), locale);
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${year}`;
}

/**
 * Month by month, up to the end of the period: how it has grown.
 *
 * A year at most, and only from the first month anything was worked out -
 * eleven empty bars before the first yield say nothing. The average leaves
 * out a month still running, which would drag it down for no reason but the
 * calendar.
 */
/** The last month the charts reach: the end of the period, or today. */
const lastMonth = (data: YieldsReportData): string =>
  (data.period.to && data.period.to < data.today ? data.period.to : data.today).slice(0, 7);

/**
 * Up to twelve months ending at `end`, from the first one that has anything,
 * every month in between - so a month with nothing is a zero rather than a
 * gap nobody notices.
 */
function monthsUpTo(seen: readonly string[], end: string): string[] {
  const months = seen.filter(month => month <= end).sort();
  if (months.length === 0) return [];
  const [endYear, endMonth] = end.split('-').map(Number);
  const floor = endMonth === 12 ? `${endYear}-01` : `${endYear - 1}-${String(endMonth + 1).padStart(2, '0')}`;
  const all: string[] = [];
  for (let at = months[0] > floor ? months[0] : floor; at <= end; ) {
    all.push(at);
    const [year, month] = at.split('-').map(Number);
    at = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`;
  }
  return all;
}

/**
 * What was earning at the close of each month: every product's balance on
 * its last day of the month, in pesos at that day's rate. Deposits make it
 * grow as much as yields do, which is why the chart after it exists.
 */
function balanceByMonth(data: YieldsReportData, end: string): Map<string, number> {
  const last = new Map<string, YieldDayRow>();
  for (const day of data.days) {
    if (day.estimated || day.estimatedBase || day.on_date > data.today || day.on_date.slice(0, 7) > end) continue;
    const key = `${day.on_date.slice(0, 7)}|${day.product_id}`;
    const seen = last.get(key);
    if (!seen || day.on_date > seen.on_date) last.set(key, day);
  }
  const totals = new Map<string, number>();
  for (const [key, day] of last) {
    const month = key.slice(0, 7);
    const amount = data.inReportCurrency(day.balance_minor, day.account_id, day.on_date) ?? 0;
    totals.set(month, (totals.get(month) ?? 0) + amount);
  }
  for (const investment of data.investments) {
    for (const [month, amount] of monthEndBalances(data, investment, end)) {
      totals.set(month, (totals.get(month) ?? 0) + amount);
    }
  }
  return totals;
}

/**
 * The first month every account in the summary has a balance on record - the
 * one a growth chart may start from. A savings account enters the record the
 * day its yields begin, an investment where its window opens, and before an
 * account enters, its money is not missing: it is unrecorded. Starting the
 * chart earlier makes that money look like a deposit - on Jose's own data,
 * "+59.6% since October" that was nothing but his savings accounts' yields
 * starting in September.
 */
function trackedFrom(data: YieldsReportData): string | null {
  const firsts: string[] = [];
  for (const account of data.accounts) {
    const investment = data.investments.find(one => one.account_id === account.id);
    if (investment) {
      firsts.push(investment.from.slice(0, 7));
      continue;
    }
    let first: string | null = null;
    for (const day of data.days) {
      if (day.estimated || day.estimatedBase) continue;
      if (day.account_id === account.id && (first === null || day.on_date < first)) first = day.on_date;
    }
    if (first !== null) firsts.push(first.slice(0, 7));
  }
  return firsts.sort().at(-1) ?? null;
}

/** The months a growth chart covers: from the first every account is on record. */
function growthMonths(data: YieldsReportData, end: string): string[] {
  const floor = trackedFrom(data);
  return monthsUpTo([...earnedByMonth(data, end).keys()], end)
    .filter(month => floor === null || month >= floor);
}

/** What was estimated each month, in pesos at each day's rate. */
function estimatedByMonth(data: YieldsReportData, end: string): Map<string, number> {
  const totals = new Map<string, number>();
  for (const day of data.days) {
    if (!day.estimated || day.on_date > data.today) continue;
    const month = day.on_date.slice(0, 7);
    if (month > end) continue;
    const amount = data.inReportCurrency(paidOf(day), day.account_id, day.on_date);
    if (amount !== null) totals.set(month, (totals.get(month) ?? 0) + amount);
  }
  return totals;
}

/**
 * The interest the accounts with products paid each month, net of
 * withholding, in pesos at each day's rate. Interest only: what an
 * investment grew by is `investedByMonth`.
 */
function interestByMonth(data: YieldsReportData, end: string): Map<string, number> {
  const totals = new Map<string, number>();
  for (const day of data.days) {
    if (day.on_date > data.today) continue;
    const month = day.on_date.slice(0, 7);
    if (month > end) continue;
    const amount = data.inReportCurrency(paidOf(day), day.account_id, day.on_date);
    if (amount === null) continue;
    totals.set(month, (totals.get(month) ?? 0) + amount);
  }
  return totals;
}

/**
 * What investments (a fund, a voluntary pension) grew or shrank by each
 * month: the change in their value, taken out or not. Not interest - Jose,
 * 2026-12-31, read 26.9 million as "Intereses acumulados" when 17 of it was
 * his funds going up.
 */
function investedByMonth(data: YieldsReportData, end: string): Map<string, number> {
  const totals = new Map<string, number>();
  for (const one of investmentReturns(data)) {
    const month = one.on_date.slice(0, 7);
    if (month > end) continue;
    totals.set(month, (totals.get(month) ?? 0) + one.amount);
  }
  return totals;
}

/** What was earned each month, interest and investments together. */
function earnedByMonth(data: YieldsReportData, end: string): Map<string, number> {
  const totals = interestByMonth(data, end);
  for (const [month, amount] of investedByMonth(data, end)) {
    totals.set(month, (totals.get(month) ?? 0) + amount);
  }
  return totals;
}

/**
 * The summary over the person's own accounts only (`is_mine`). With none of
 * their own among those that earn, everything is left as it is: a summary of
 * nothing would hide the only accounts there are.
 */
function onlyMine(data: YieldsReportData): YieldsReportData {
  const mine = new Set(data.accounts.filter(account => account.is_mine !== 0).map(account => account.id));
  if (mine.size === 0 || mine.size === data.accounts.length) return data;
  return {
    ...data,
    accounts: data.accounts.filter(account => mine.has(account.id)),
    products: (data.products ?? []).filter(product => mine.has(product.account_id)),
    days: data.days.filter(day => mine.has(day.account_id)),
    investments: data.investments.filter(investment => mine.has(investment.account_id)),
  };
}

/**
 * How the money grew: what was earning at the close of each month, against
 * the close of the first one. Jose, 2026-09-24: "mostrar una grafica de como
 * va creciendo el dinero". Measured from the first month rather than from
 * zero, the way a stock chart is: drawn from zero, 12% of growth over
 * seventy million is nine bars of the same height. A month that closed
 * below the first is a bar below the line.
 */
export const yieldGrowth: Section<YieldsReportData> = all0 => {
  // With every account in view, only the person's own: someone else's account
  // that joined the record late cut the chart to its months (Jose, 2026-12-31:
  // his 2026 began in November because of his partner's account).
  const data = all0.account === null ? onlyMine(all0) : all0;
  const end = lastMonth(data);
  const totals = balanceByMonth(data, end);
  const all = growthMonths(data, end);
  if (all.length < 2) return null;
  const start = totals.get(all[0]) ?? 0;
  const earned = earnedByMonth(data, end);
  // Inside a sentence a Spanish month is lower case: "desde noviembre 2025".
  const label = monthLabel(all[0], data.locale);
  const first = data.locale.startsWith('es') ? label.charAt(0).toLowerCase() + label.slice(1) : label;
  // Each month says why it is above or below the first: what the yields added
  // since then, and what was put in or taken out - the rest of the change.
  let earnedSince = 0;
  return {
    kind: 'trend',
    id: 'yields-growth',
    title: fill(data.words['report.yields.growth'], { month: first }),
    about: data.words['report.yields.about.growth'],
    points: all.map((month, at) => {
      const change = Math.round((totals.get(month) ?? 0) - start);
      if (at > 0) earnedSince += earned.get(month) ?? 0;
      const moved = Math.round(change - earnedSince);
      const show = (minor: number) => formatForReading(Math.abs(minor), data.currency);
      const says = at === 0 ? fill(data.words['report.yields.growth.base'], { month: first })
        : [fill(data.words[change >= 0 ? 'report.yields.growth.more' : 'report.yields.growth.less'], { amount: show(change), month: first }),
          fill(data.words[Math.abs(moved) < 100_000 ? 'report.yields.growth.onlyEarned'
            : moved > 0 ? 'report.yields.growth.putIn' : 'report.yields.growth.tookOut'],
          { earned: show(Math.round(earnedSince)), moved: show(moved) })].join(' ');
      return { label: monthLabel(month, data.locale), value: money(change, data.currency), says };
    }),
  };
};

/**
 * The interest the accounts have paid in the year, month after month: a
 * running total from January. Jose, 2026-09-24: running it over the chart's
 * twelve months ended September on 21.7 million that matched nothing else on
 * the screen; from January, its last bar is the year so far - the figure of
 * the year's summary. What of it was estimated is drawn lighter inside each
 * bar. Interest only (Jose, 2026-12-31): what investments grew by is the
 * card after it, the way the year's summary keeps them apart.
 */
export const yieldEarnedSoFar: Section<YieldsReportData> = data => {
  const end = lastMonth(data);
  const year = end.slice(0, 4);
  const totals = interestByMonth(data, end);
  const guessed = estimatedByMonth(data, end);
  const all = monthsUpTo([...totals.keys()], end).filter(month => month.startsWith(year));
  if (all.length < 2) return null;
  let running = 0;
  let runningGuess = 0;
  return {
    kind: 'trend',
    id: 'yields-earned-so-far',
    title: fill(data.words['report.yields.soFar'], { year }),
    about: data.words['report.yields.about.soFar'],
    partLabel: guessed.size > 0 ? data.words['report.yields.estimated'] : undefined,
    points: all.map(month => {
      running += totals.get(month) ?? 0;
      runningGuess += guessed.get(month) ?? 0;
      return {
        label: monthLabel(month, data.locale),
        value: money(Math.round(running), data.currency),
        part: guessed.size > 0 ? money(Math.round(runningGuess), data.currency) : undefined,
      };
    }),
  };
};

/**
 * What the investments have grown by in the year, month after month: a
 * running total from January, apart from interest. Each month says, when
 * tapped, how much it added or took away on its own.
 */
export const yieldInvestedSoFar: Section<YieldsReportData> = data => {
  const end = lastMonth(data);
  const year = end.slice(0, 4);
  const totals = investedByMonth(data, end);
  const all = monthsUpTo([...totals.keys()], end).filter(month => month.startsWith(year));
  if (all.length < 2) return null;
  let running = 0;
  return {
    kind: 'trend',
    id: 'yields-invested-so-far',
    title: fill(data.words['report.yields.investedSoFar'], { year }),
    about: data.words['report.yields.about.investedSoFar'],
    points: all.map(month => {
      const that = Math.round(totals.get(month) ?? 0);
      running += totals.get(month) ?? 0;
      return {
        label: monthLabel(month, data.locale),
        value: money(Math.round(running), data.currency),
        says: fill(data.words[that >= 0 ? 'report.yields.investedSoFar.up' : 'report.yields.investedSoFar.down'], {
          amount: formatForReading(Math.abs(that), data.currency),
        }),
      };
    }),
  };
};

/** The interest of each month - interest only, like the running total above it. */
export const yieldByMonth: Section<YieldsReportData> = data => {
  const end = lastMonth(data);
  const totals = interestByMonth(data, end);
  const guessed = estimatedByMonth(data, end);

  const all = monthsUpTo([...totals.keys()], end);
  if (all.length < 2) return null;

  const running = data.today.slice(0, 7);
  const whole = all.filter(month => month !== running);
  const average = whole.length > 0
    ? Math.round(sum(whole.map(month => totals.get(month) ?? 0)) / whole.length)
    : 0;

  const block: TrendBlock = {
    kind: 'trend',
    id: 'yields-by-month',
    title: data.words['report.yields.byMonth'],
    about: data.words['report.yields.about.byMonth'],
    partLabel: guessed.size > 0 ? data.words['report.yields.estimated'] : undefined,
    points: all.map(month => ({
      label: monthLabel(month, data.locale),
      value: money(Math.round(totals.get(month) ?? 0), data.currency),
      part: guessed.size > 0 ? money(Math.round(guessed.get(month) ?? 0), data.currency) : undefined,
    })),
    averageLabel: data.words['report.yields.byMonth.average'],
    average: money(average, data.currency),
    aboveAverage: whole
      .filter(month => (totals.get(month) ?? 0) > average)
      .map(month => monthLabel(month, data.locale)),
  };
  return block;
};

/**
 * This period against the same stretch of the one before, account by account
 * (or product by product for one account). The same days on both sides: 24
 * days of this month against 24 of the last, never against all 31 (rule 20).
 */
export const yieldVersusBefore: Section<YieldsReportData> = data => {
  const before = data.before;
  if (before === null || before.period.from === null || before.period.to === null) return null;
  const perAccount = data.account === null;
  const keyOf = (day: YieldDayRow) => (perAccount ? day.account_id : day.product_id);

  const now = new Map<number, number>();
  const then = new Map<number, number>();
  for (const day of data.days) {
    const amount = data.inReportCurrency(paidOf(day), day.account_id, day.on_date);
    if (amount === null) continue;
    if (inPeriod(data, day.on_date)) now.set(keyOf(day), (now.get(keyOf(day)) ?? 0) + amount);
    else if (day.on_date >= before.period.from && day.on_date <= before.period.to) {
      then.set(keyOf(day), (then.get(keyOf(day)) ?? 0) + amount);
    }
  }
  // An investment seen alone is keyed far below any estimate's negative id.
  const investmentKey = (id: number) => (perAccount ? id : -INVESTMENT_KEY - id);
  for (const one of investmentReturns(data)) {
    const key = investmentKey(one.account_id);
    if (inPeriod(data, one.on_date)) now.set(key, (now.get(key) ?? 0) + one.amount);
    else if (one.on_date >= before.period.from && one.on_date <= before.period.to) {
      then.set(key, (then.get(key) ?? 0) + one.amount);
    }
  }
  if (then.size === 0 || now.size === 0) return null;

  const keys = [...new Set([...now.keys(), ...then.keys()])]
    .sort((a, b) => (now.get(b) ?? 0) - (now.get(a) ?? 0));
  const nameOf = (key: number) => perAccount
    ? data.accounts.find(account => account.id === key)?.name ?? '?'
    : key <= -INVESTMENT_KEY
      ? data.accounts.find(account => account.id === -INVESTMENT_KEY - key)?.name ?? '?'
      : productLabel(data, key);

  // What each row earned on, on each side: a jump of 548% is a balance that
  // grew five times, and the row says so rather than leaving it to be guessed.
  const nowEnd = data.period.to !== null && data.period.to < data.today ? data.period.to : data.today;
  const capital = (key: number, from: string, to: string): number => {
    // One balance per product per day, however many parts its rate has.
    const seen = new Set<string>();
    let total = 0;
    for (const day of data.days) {
      if (day.on_date < from || day.on_date > to) continue;
      if ((perAccount ? day.account_id : day.product_id) !== key) continue;
      const once = `${day.product_id}|${day.on_date}`;
      if (seen.has(once)) continue;
      seen.add(once);
      total += data.inReportCurrency(day.balance_minor, day.account_id, day.on_date) ?? 0;
    }
    let average = total / daysBetween(from, to);
    const investment = data.investments.find(one => investmentKey(one.account_id) === key);
    if (investment) average += averageBalance(data, investment, from > investment.from ? from : investment.from, to);
    return average;
  };
  const baseNote = (key: number): string | undefined => {
    const was = capital(key, before.period.from!, before.period.to!);
    const is = capital(key, data.period.from ?? before.period.to!, nowEnd);
    if (was <= 0 && is <= 0) return undefined;
    return fill(data.words['report.yields.versusBefore.base'], {
      before: formatForReading(Math.round(was), data.currency),
      now: formatForReading(Math.round(is), data.currency),
    });
  };

  const block: ComparisonBlock = {
    kind: 'comparison',
    id: 'yields-versus-before',
    title: data.words['report.yields.versusBefore'],
    about: data.words['report.yields.about.versusBefore'],
    beforeLabel: before.label,
    nowLabel: data.periodLabel,
    caveat: [
      before.clipped ? data.words['report.yields.sameDays'] : null,
      // Estimated days on either side are said, so a jump is not read as real
      // when part of it was estimated.
      data.days.some(day => day.estimated
        && (inPeriod(data, day.on_date) || (day.on_date >= before.period.from! && day.on_date <= before.period.to!)))
        ? data.words['report.yields.versusBefore.estimated'] : null,
    ].filter(Boolean).join(' ') || undefined,
    rows: keys.map(key => {
      const was = then.get(key) ?? 0;
      const is = now.get(key) ?? 0;
      return {
        label: nameOf(key),
        before: money(Math.round(was), data.currency),
        now: money(Math.round(is), data.currency),
        // Against a period that lost money a percentage says nothing true.
        changePercent: was > 0 ? Math.round(((is - was) / was) * 1000) / 10 : null,
        growthIs: 'good' as const,
        note: baseNote(key),
      };
    }),
  };
  return block;
};

/**
 * What is worth saying in words: where the month is heading at this pace,
 * what is still owed and when it lands, how many days were withheld, and
 * which account pays best today.
 */
/** "24 de septiembre", in the reader's language. */
function dayOf(data: YieldsReportData, day: string): string {
  return new Date(`${day}T12:00:00`).toLocaleDateString(data.locale, { day: 'numeric', month: 'long', year: 'numeric' });
}

/**
 * The accounts the app knows nothing about for part of the period in which
 * they already existed: every figure here is worked out from what is in the
 * app, and an account whose earlier days could not even be estimated - no
 * balance before, or a CDT that has not paid yet - has nothing before that
 * to count. The total is then
 * smaller than the truth, and the person has to be told, not left to guess.
 */
function coverage(data: YieldsReportData): { name: string; since: string }[] {
  const start = data.period.from;
  if (start === null) return [];
  const end = data.period.to !== null && data.period.to < data.today ? data.period.to : data.today;
  const out: { name: string; since: string }[] = [];
  for (const account of data.accounts) {
    const investment = data.investments.find(one => one.account_id === account.id);
    let since: string | null = investment ? investment.from : null;
    if (!investment) {
      let paid = 0;
      for (const day of data.days) {
        if (day.account_id !== account.id) continue;
        paid += paidOf(day);
        if (since === null || day.on_date < since) since = day.on_date;
      }
      // An account that has earned nothing on record - a 0% pocket - is
      // missing nothing either.
      if (paid <= 0) continue;
    }
    // Missing only from when the account existed: one opened in June has
    // nothing to tell about May.
    const from = account.opened_on > start ? account.opened_on : start;
    if (since !== null && since > from && since <= end) out.push({ name: account.name, since });
  }
  return out.sort((a, b) => a.since.localeCompare(b.since) || a.name.localeCompare(b.name, data.locale));
}

/**
 * Investments whose last gain or loss was written down more than a month
 * before the end of the period: what happened since is not in any figure,
 * and the rate reads as if the money earned nothing.
 */
function staleReturns(data: YieldsReportData): { name: string; last: string }[] {
  const end = data.period.to !== null && data.period.to < data.today ? data.period.to : data.today;
  const monthBefore = new Date(Date.parse(`${end}T00:00:00Z`) - 31 * 86_400_000).toISOString().slice(0, 10);
  const out: { name: string; last: string }[] = [];
  for (const investment of data.investments) {
    const returns = investment.movements.filter(one => one.is_return === 1 && one.on_date <= end);
    const last = returns.length > 0 ? returns[returns.length - 1].on_date : investment.previous_return_on;
    if (last === null || last < monthBefore) {
      const name = data.accounts.find(account => account.id === investment.account_id)?.name ?? '?';
      out.push({ name, last: last ?? investment.from });
    }
  }
  return out;
}

/**
 * "From January your money earning went from X to Y; Z of that was yields":
 * the growth chart cannot tell what was put in from what was earned, so one
 * sentence does. Null with under two months to compare.
 */
function growthLine(all0: YieldsReportData): string | null {
  // The same accounts as the growth chart, so the sentence and the chart agree.
  const data = all0.account === null ? onlyMine(all0) : all0;
  const end = lastMonth(data);
  const balances = balanceByMonth(data, end);
  const all = growthMonths(data, end);
  if (all.length < 2) return null;
  const from = balances.get(all[0]) ?? 0;
  const to = balances.get(all[all.length - 1]) ?? 0;
  if (from <= 0) return null;
  const earned = earnedByMonth(data, end);
  const yielded = sum(all.slice(1).map(month => earned.get(month) ?? 0));
  const change = Math.round(((to - from) / from) * 1000) / 10;
  return fill(data.words['report.yields.note.growth'], {
    month: monthLabel(all[0], data.locale),
    from: formatForReading(Math.round(from), data.currency),
    to: formatForReading(Math.round(to), data.currency),
    change: `${change > 0 ? '+' : ''}${change.toLocaleString(data.locale)} %`,
    earned: formatForReading(Math.round(yielded), data.currency),
  });
}

/** "A, B y C". */
function listOf(names: readonly string[], and: string): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} ${and} ${names[names.length - 1]}`;
}

export const yieldNotes: Section<YieldsReportData> = data => {
  const words = data.words;
  const lines: { text: string; tone?: 'good' | 'bad' | 'warn' | 'plain' }[] = [];
  const { rows, net } = earning(data);

  const growth = growthLine(data);
  if (growth !== null) lines.push({ text: growth });

  // An account not in the person's name earns for someone else.
  if (data.leftOut && data.leftOut.length > 0) {
    lines.push({ text: fill(words[data.leftOut.length === 1 ? 'report.yields.note.notMine' : 'report.yields.note.notMine.many'],
      { accounts: listOf(data.leftOut, words['report.categories.and']) }) });
  }

  // Where the app knows less than the period asks about, it says so.
  const thin = coverage(data);
  if (thin.length > 0) {
    lines.push({
      tone: 'warn',
      text: fill(words['report.yields.note.coverage'], {
        accounts: thin.map(one => fill(words['report.yields.note.coverage.one'], { account: one.name, date: dayOf(data, one.since) })).join('; '),
      }),
    });
  }
  for (const one of staleReturns(data)) {
    lines.push({ tone: 'warn', text: fill(words['report.yields.note.stale'], { account: one.name, date: dayOf(data, one.last) }) });
  }

  // What was estimated, where and from when - and what it assumes.
  const guessed = rows.filter(day => day.estimated);
  if (guessed.length > 0) {
    const ids = [...new Set(guessed.map(day => day.account_id))];
    const accounts = ids.map(id => data.accounts.find(account => account.id === id)?.name ?? '?')
      .sort((a, b) => a.localeCompare(b, data.locale));
    // The day each of them began to be worked out: one date, or the first and the last.
    const starts = ids.map(id => data.days
      .filter(day => !day.estimated && !day.fromBank && day.account_id === id)
      .reduce<string | null>((first, day) => (first === null || day.on_date < first ? day.on_date : first), null))
      .filter((day): day is string => day !== null).sort();
    const dayOf = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(data.locale, { day: 'numeric', month: 'long' });
    const when = starts.length === 0 ? '' : starts[0] === starts[starts.length - 1]
      ? fill(words['report.yields.note.estimated.on'], { date: dayOf(starts[0]) })
      : fill(words['report.yields.note.estimated.between'], { from: dayOf(starts[0]).split(' ')[0], to: dayOf(starts[starts.length - 1]) });
    lines.push({
      tone: 'warn',
      text: fill(words['report.yields.note.estimated'], {
        amount: formatForReading(Math.round(sum(guessed.map(day => data.inReportCurrency(day.net_minor, day.account_id, day.on_date) ?? 0))), data.currency),
        accounts: accounts.join(', '),
        when,
      }),
    });
  }

  // What came from the banks' statements, typed by the person: a real figure,
  // said apart so nobody wonders why a month looks different from the rest.
  const fromBank = rows.filter(day => day.fromBank);
  if (fromBank.length > 0) {
    const names = [...new Set(fromBank.map(day => day.account_id))]
      .map(id => data.accounts.find(account => account.id === id)?.name ?? '?')
      .sort((a, b) => a.localeCompare(b, data.locale));
    const months = new Set(fromBank.map(day => `${day.account_id}|${day.on_date.slice(0, 7)}`)).size;
    lines.push({
      text: fill(words[months === 1 ? 'report.yields.note.bank.one' : 'report.yields.note.bank'], {
        amount: formatForReading(Math.round(sum(fromBank.map(day => data.inReportCurrency(day.gross_minor, day.account_id, day.on_date) ?? 0))), data.currency),
        count: months,
        accounts: names.join(', '),
      }),
    });
  }

  // Where this month is heading. Only for a month still running, and said to
  // be a projection: rule 20 never passes an estimate off as a figure.
  const { from, to } = data.period;
  if (data.period.kind === 'month' && from && to && data.today >= from && data.today < to && net > 0) {
    const daysSoFar = daysBetween(from, data.today);
    const perDay = net / daysSoFar;
    lines.push({
      text: fill(words['report.yields.note.projection'], {
        amount: formatForReading(Math.round(perDay * daysBetween(from, to)), data.currency),
      }),
    });
  }

  // Owed and not yet paid: parts of a rate paid at the end of the month.
  const owed = data.days.filter(day => day.paid_on !== null && day.paid_on > data.today && day.on_date <= data.today);
  const owedTotal = sum(owed.map(day => data.inReportCurrency(paidOf(day), day.account_id, day.on_date) ?? 0));
  if (owedTotal > 0) {
    const when = owed.filter(day => paidOf(day) > 0).map(day => day.paid_on!).sort()[0];
    lines.push({
      text: fill(words['report.yields.note.pending'], {
        amount: formatForReading(Math.round(owedTotal), data.currency),
        date: new Date(`${when}T12:00:00`).toLocaleDateString(data.locale, { day: 'numeric', month: 'long' }),
      }),
    });
  }

  const withheldDays = new Set(rows.filter(day => day.withholding_minor > 0).map(day => day.on_date)).size;
  if (withheldDays > 0) {
    lines.push({ tone: 'warn', text: fill(words['report.yields.note.withheldDays'], { days: withheldDays }) });
  }

  if (data.account === null) {
    const latest = new Map<number, YieldDayRow>();
    for (const day of data.days) {
      if (day.estimated || day.fromBank || day.on_date > data.today) continue;
      const seen = latest.get(day.account_id);
      if (!seen || day.on_date > seen.on_date) latest.set(day.account_id, day);
    }
    const best = [...latest.values()].sort((a, b) => b.annual_rate_scaled - a.annual_rate_scaled)[0];
    if (best && latest.size > 1) {
      lines.push({
        tone: 'good',
        text: fill(words['report.yields.note.bestRate'], {
          account: data.accounts.find(account => account.id === best.account_id)?.name ?? '?',
          rate: rateText(best.annual_rate_scaled, data.locale),
        }),
      });
    }
  }

  const skipped = data.days.filter(day =>
    inPeriod(data, day.on_date) && data.inReportCurrency(paidOf(day), day.account_id, day.on_date) === null);
  if (skipped.length > 0) {
    const currencies = [...new Set(skipped.map(day =>
      data.accounts.find(account => account.id === day.account_id)?.currency_code ?? '?'))];
    lines.push({ tone: 'warn', text: fill(words['report.yields.note.noRate'], { currency: currencies.join(', ') }) });
  }

  if (lines.length === 0) return null;
  return { kind: 'note', id: 'yields-notes', title: words['report.yields.notes'], lines };
};

/** The order on the screen and in the spreadsheet. */
export const YIELD_SECTIONS: readonly Section<YieldsReportData>[] = [
  yieldHeadline,
  yieldVersusInflation,
  yieldNotes,
  yieldGrowth,
  yieldEarnedSoFar,
  yieldInvestedSoFar,
  yieldByWhere,
  yieldByMonth,
  yieldVersusBefore,
];

/**
 * With every account in view, the summary is over the person's own accounts
 * only: an account not in their name is someone else's yield, retention and
 * tax (Jose, 2026-12-31: "Intereses acumulados en 2026" said $9.825.509 and
 * the year's summary $9.815.803; the $9.706 between them was such an
 * account). It is still there when chosen on its own, and the notes name it.
 */
export function buildYieldsReport(all: YieldsReportData): Block[] {
  const data = all.account === null ? onlyMine(all) : all;
  const leftOut = data === all ? [] : all.accounts
    .filter(account => !data.accounts.some(one => one.id === account.id))
    .map(account => account.name);
  const shown: YieldsReportData = leftOut.length > 0 ? { ...data, leftOut } : data;
  return YIELD_SECTIONS.map(section => section(shown)).filter((block): block is Block => block !== null);
}
