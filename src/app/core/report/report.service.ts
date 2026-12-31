/**
 * Gathers everything the analyses read, once, and runs them.
 *
 * The one place that talks to the database on the report's behalf. An
 * analysis never does: they all read the `ReportData` this builds, so the
 * cost of the whole report is what is fetched here - this period, and the
 * stretch before it that gives every comparison something to stand against.
 *
 * The movements come from the summary screen's own store, through the same
 * filtering the screen uses. Not a query of its own: the report and the
 * screen have to be able to agree, and two queries eventually will not.
 */

import { inject, Injectable } from '@angular/core';

import { I18nService } from '../i18n/i18n.service';
import { FilterService } from '../filters/filter.service';
import { periodLabel } from '../filters/period';
import { MovementsStore } from '../../features/movements/movements.store';
import { MainCurrencyService } from '../currencies/main-currency.service';
import { LimitsService } from '../limits/limits.service';
import { todayIso } from '../yields/days';
import { buildReport } from './sections';
import type { Block } from './blocks';
import { daysElapsed, equivalentBefore, type ReportData } from './report-data';
import { reportWords } from './report-words';
import { DatabaseService } from '../database/database.service';
import { capsKept, finishedMonths, isCalendarYear, type YearExtras } from './sections-year';
import { cashbackInYear, debtPaidInYear, gmfInYear, ownYields, typedInSimulation } from './year-extras';
import { gatherYieldsReport } from './yields-gather';

@Injectable({ providedIn: 'root' })
export class ReportService {
  private readonly store = inject(MovementsStore);
  private readonly filter = inject(FilterService);
  private readonly i18n = inject(I18nService);
  private readonly main = inject(MainCurrencyService);
  private readonly limits = inject(LimitsService);
  private readonly database = inject(DatabaseService);

  /** Everything the analyses need, for the period and account on screen. */
  async gather(): Promise<ReportData> {
    const period = this.filter.period();
    const locale = this.i18n.dateLocale();
    const words = reportWords(key => this.i18n.t(key));
    const today = todayIso();

    const movements = this.store.inScope();

    const partial: ReportData = {
      period,
      periodLabel: periodLabel(period, locale, this.i18n.t('period.all')),
      account: this.store.selectedAccount(),
      accounts: this.store.accounts(),
      movements,
      basis: this.store.basis(),
      currency: this.store.currency(),
      main: this.main.code(),
      before: null,
      today,
      locale,
      words,
    };

    // The balance ahead, only for a period that reaches today: one more
    // query, the six whole months before this one and this one so far.
    const standing = this.store.standing();
    if (standing !== null && (period.to === null || period.to >= today) && (period.from === null || period.from <= today)) {
      const since = sixMonthsBefore(today);
      partial.future = {
        nowMinor: standing.amountMinor,
        since,
        movements: await this.store.movementsFor({ kind: 'range', from: since, to: today }),
      };
    }

    // The caps of the period's month, for a period inside one month.
    // One account in view: only the caps on that account, since the others count every account.
    if (period.from !== null && period.to !== null && period.from.slice(0, 7) === period.to.slice(0, 7)) {
      const view = this.limits.monthView(period.from.slice(0, 7));
      const account = partial.account;
      partial.caps = {
        month: view.month,
        rows: view.limits.filter(l => account === null || l.terms.accountId === account.id).map(l => ({
          name: l.name, spentMinor: l.status.spentMinor, amountMinor: l.status.amountMinor,
          percent: l.status.percent, state: l.status.state,
        })),
      };
    }

    // A calendar year with every account in view: what only a year adds.
    if (isCalendarYear(partial) && partial.account === null) {
      partial.year = await this.yearExtras(partial).catch(() => null);
    }

    // The same number of days of the period before, which is the only
    // comparison worth drawing. One extra query, and only one: every analysis
    // that compares reads this same list.
    const earlier = equivalentBefore(period, daysElapsed(partial).days);
    if (earlier === null) return partial;

    return {
      ...partial,
      before: {
        period: earlier,
        label: periodLabel(earlier, locale, this.i18n.t('period.all')),
        movements: await this.store.movementsFor(earlier),
        // It is cut short whenever this period is: 21 days against 21.
        clipped: !daysElapsed(partial).whole,
      },
    };
  }

  /** Debts paid, yields, cashback, the 4x1000 and the caps of one calendar year. */
  private async yearExtras(data: ReportData): Promise<YearExtras> {
    const db = this.database.driver;
    const year = Number(data.period.from!.slice(0, 4));
    const yields = await gatherYieldsReport(db, {
      period: { kind: 'range', from: `${year}-01-01`, to: `${year}-12-31` },
      accountId: null,
      today: data.today,
      locale: data.locale,
      words: data.words,
      allLabel: this.i18n.t('period.all'),
      inflation: [],
    });
    const own = ownYields(yields);
    const typed = await typedInSimulation(db, year).catch(() => ({ cashbackMinor: 0, gmfMinor: 0 }));
    const created = await this.limits.createdOn();
    // Presupuestos keeps the movements of the last year and a half: an older
    // year would read as caps kept on nothing spent.
    const months = year >= Number(data.today.slice(0, 4)) - 1 ? finishedMonths(data) : [];
    const views = new Map(months.map(month => [month, this.limits.monthView(month)]));
    const caps = capsKept(
      // Named as Presupuestos names them today.
      this.limits.monthView(data.today.slice(0, 7)).limits
        .map(view => ({ id: view.terms.id, name: view.name, createdOn: created.get(view.terms.id) ?? null }))
        .filter(cap => cap.name !== ''),
      months,
      (id, month) => views.get(month)?.limits.find(one => one.terms.id === id)?.status.state ?? null,
    );
    return {
      year,
      debtPaidMinor: await debtPaidInYear(db, year),
      interestNetMinor: own?.interestMinor ?? null,
      investedMinor: own?.investedMinor ?? null,
      cashbackMinor: await cashbackInYear(db, year),
      gmfMinor: await gmfInYear(db, year),
      cashbackTypedMinor: typed.cashbackMinor,
      gmfTypedMinor: typed.gmfMinor,
      caps,
    };
  }

  /** The report itself: the analyses that had something to say. */
  async build(): Promise<{ data: ReportData; blocks: Block[] }> {
    const data = await this.gather();
    return { data, blocks: buildReport(data) };
  }
}

/** The first day of the month six months before today's: "2026-03-01" on any day of September. */
function sixMonthsBefore(today: string): string {
  const [year, month] = today.split('-').map(Number);
  const at = new Date(Date.UTC(year, month - 1 - 6, 1));
  return at.toISOString().slice(0, 10);
}
