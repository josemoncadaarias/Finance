/**
 * The one filter every view obeys.
 *
 * Account and period live here rather than in a page, because the donut, the
 * list and the balance are three readings of the same question and must never
 * disagree about what is being asked.
 */

import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { TodayService } from '../time/today.service';
import { ViewPrefsService } from '../ui/view-prefs.service';

import { currentPeriod, shiftPeriod, type Period, type PeriodKind } from './period';
import type { Grouping, SortWithin } from '../../features/movements/group-movements';
import type { AccountRow } from '../database/types';

@Injectable({ providedIn: 'root' })
export class FilterService {
  /** The account in scope, or null for all of them. */
  readonly accountId = signal<number | null>(null);

  readonly period = signal<Period>(currentPeriod('month'));

  /**
   * When the day changes with the app open, a period that was "the current
   * one" (this month, this week, today...) moves on to the new current one,
   * so Inicio opened on 30 November does not stay on November on 1 December.
   * A period chosen in the past stays where the person left it.
   */
  private readonly days = inject(TodayService);
  private lastDay = this.days.today();
  private readonly followDay = effect(() => {
    const today = this.days.today();
    untracked(() => {
      const before = this.lastDay;
      this.lastDay = today;
      if (before === today) return;
      const shown = this.period();
      if (shown.kind === 'all' || shown.kind === 'range') return;
      const was = currentPeriod(shown.kind, localDate(before));
      if (was.from === shown.from && was.to === shown.to) this.period.set(currentPeriod(shown.kind, localDate(today)));
    });
  });

  /** Which of the three readings of the list is on screen. */
  readonly grouping = signal<Grouping>('date');

  /**
   * How movements are ordered inside each group.
   *
   * Not a control of its own any more: each view settles it. Two side-by-side
   * choices where one silently governed the other read as one contradicting
   * the other — picking "Monto" looked like it would order the whole list.
   */
  readonly sortWithin = signal<SortWithin>('date');

  readonly search = signal('');

  /**
   * The list is shown over the donut; the control beside the balance toggles.
   * It opens on what "Personaliza tu vista" says (31f): the face chosen to
   * come first, or the only one left shown.
   */
  private readonly view = inject(ViewPrefsService);
  readonly showList = signal(!this.view.shown('home.chart') || (this.view.shown('home.list') && this.view.first() === 'list'));

  /**
   * Whether "all accounts" also counts the ones kept out of net worth.
   *
   * Off by default: eToro, XTB and Pibank para renta are exactly the accounts
   * whose figures Jose does not want summed. On, for when he wants to see
   * everything at once anyway.
   */
  readonly includeExcluded = signal(false);

  /** Set by tapping a slice of the donut. */
  readonly categoryFilter = signal<string | null>(null);

  readonly allAccounts = computed(() => this.accountId() === null);

  /**
   * The accounts a query should cover.
   *
   * One selected account is used whatever its flags say — an archived or
   * excluded account is still viewable on its own; it just does not join the
   * total.
   */
  scopeFor(accounts: readonly AccountRow[], everywhere = false): number[] {
    const selected = this.accountId();
    if (selected !== null && !everywhere) return [selected];

    return accounts
      .filter(account => !account.archived)
      .filter(account => this.includeExcluded() || account.include_in_net_worth === 1)
      .map(account => account.id);
  }

  /**
   * Switches the list's reading, and with it the ordering that reading
   * implies: newest first inside a day, largest first inside a category.
   */
  setView(view: Grouping): void {
    this.grouping.set(view);
    this.sortWithin.set(view === 'date' ? 'date' : 'amount');
  }

  setPeriodKind(kind: PeriodKind): void {
    this.period.set(currentPeriod(kind));
  }

  /** One swipe: negative goes back, positive forward. */
  step(steps: number): void {
    this.period.update(period => shiftPeriod(period, steps));
  }

  selectAccount(id: number | null): void {
    this.picked = true;
    this.accountId.set(id);
    // A category picked from one account's donut means nothing in another's.
    this.categoryFilter.set(null);
  }

  /**
   * Opens the app on the account the money actually moves through, once the
   * data is loaded and it is known which one that is.
   *
   * Only until someone chooses for themselves: after that the choice stands,
   * including a deliberate "todas las cuentas", which this must never undo.
   */
  startOn(id: number | null): void {
    if (this.picked || id === null) return;
    this.accountId.set(id);
  }

  /** True once the account was chosen by hand rather than guessed. */
  private picked = false;

  openCategory(label: string): void {
    this.categoryFilter.set(label);
    this.showList.set(true);
  }

  /**
   * Asked from another screen (the assistant's categories): Inicio scrolls
   * down to its list on arriving, so what was asked for is in view.
   */
  readonly revealList = signal(0);

  clearCategory(): void {
    this.categoryFilter.set(null);
  }

  toggleList(): void {
    this.showList.update(shown => !shown);
    if (!this.showList()) this.categoryFilter.set(null);
  }
}

/** An ISO day as a local date, at noon so no clock change moves it. */
function localDate(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}
