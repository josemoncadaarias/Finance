/**
 * Where the money is: every account with its balance, grouped the way the
 * accounts really exist.
 *
 * Balances are never stored, only derived, so this page is a read of the
 * ledger rather than of a cached number that could have drifted.
 */

import { AskButtonComponent } from '../../shared/ui/ask-button.component';
import { splitWorth } from '../../core/worth/worth-split';
import { MainCurrencyService } from '../../core/currencies/main-currency.service';
import { worthInMain } from '../../core/currencies/in-main';
import type { TranslationKey } from '../../core/i18n/translations';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import {
  IonContent, IonRefresher, IonRefresherContent, IonSpinner, IonIcon, IonModal,
} from '@ionic/angular';

import { DatabaseService } from '../../core/database/database.service';
import { LayoutService } from '../../core/ui/layout.service';
import { AccountDetailComponent } from './account-detail.component';
import { FilterService } from '../../core/filters/filter.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { AccountsRepository } from '../../core/database/repositories/accounts.repository';
import { RATE_SCALE, RatesRepository } from '../../core/database/repositories/rates.repository';
import { I18nService } from '../../core/i18n/i18n.service';
import { RatesService } from '../../core/rates/rates.service';
import type { NetWorth } from '../../core/database/repositories/accounts.repository';
import { AccountEditorComponent } from './account-editor.component';
import { LoansRepository } from '../../core/loans/loans.repository';
import type { AccountBalance, AccountRow, GroupedBalance } from '../../core/database/types';
import { MoneyPipe } from '../../shared/money.pipe';
import { convertToBaseMinor, formatMoney } from '../../core/database/money';
import { CustomIconsService } from '../../core/icons/custom-icons.service';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { JumpComponent } from '../../shared/ui/jump.component';
import { AccountsFacesComponent } from '../../shared/ui/accounts-faces.component';
import { AccentService } from '../../core/theme/accent.service';
import { shortDay } from '../../core/filters/period';
import { AmountsEyeComponent } from '../../shared/ui/amounts-eye.component';

/** The colour each currency's code badge wears (2a, 2c). */
const CODE_COLORS: Record<string, string> = { COP: '#2ec4b6', USD: '#34c98b', EUR: '#f6b93b' };

@Component({
  selector: 'app-accounts',
  templateUrl: './accounts.page.html',
  styleUrls: ['./accounts.page.scss'],
  imports: [AskButtonComponent, AccountDetailComponent, 
    AmountsEyeComponent,
    NgTemplateOutlet, MoneyPipe, TranslatePipe, AccountEditorComponent,
    BadgeComponent, JumpComponent, AccountsFacesComponent,
    IonContent, IonRefresher, IonRefresherContent, IonSpinner, IonIcon, IonModal,
  ],
})
export class AccountsPage {
  private readonly database = inject(DatabaseService);
  readonly main = inject(MainCurrencyService);
  private readonly filter = inject(FilterService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly accentService = inject(AccentService);
  readonly accent = computed(() => this.accentService.accent().color);
  private readonly i18n = inject(I18nService);
  readonly rates = inject(RatesService);

  /** Non-null while the editor is open; its account is null when creating. */
  readonly editor = signal<{ account: AccountRow | null } | null>(null);


  readonly grouped = signal<GroupedBalance[] | null>(null);
  /** Today's rate to pesos of each currency on record, for sorting by amount. */
  readonly pesoRates = signal<ReadonlyMap<string, number>>(new Map());
  /** The accounts that are loans: their pencil opens the loan's own form. */
  readonly loanIds = signal<ReadonlySet<number>>(new Set());
  readonly netWorthMinor = signal(0);
  readonly showArchived = signal(false);


  /**
   * The currencies the app knows, and the form for adding one.
   *
   * On this screen rather than behind a settings menu: a currency exists to
   * denominate an account, so this is where someone goes looking for it. It
   * was reachable only from inside the new-account form before, which is to
   * say not reachable at all unless you were already making an account.
   */
  readonly currencies = signal<{ code: string; name: string; symbol: string; used: number }[]>([]);

  /** The total, and every line that makes it. */
  readonly worth = signal<NetWorth | null>(null);
  readonly showBreakdown = signal(false);

  /** Currencies holding money that has no rate to value it with. */
  readonly missingRates = computed(() => this.worth()?.missingRatesFor ?? []);

  /**
   * Net worth as what the person has and what they owe (29a-29c): the very
   * lines of the total split by sign, so the two always add up to it.
   */
  readonly split = computed(() => {
    this.grouped();
    const loans = this.loanIds();
    return splitWorth(this.worth()?.lines ?? [], id =>
      loans.has(id) ? 'loan' : this.isCard(id) ? 'card' : 'other');
  });

  /** The breakdown's two sections, each only when it holds something. */
  readonly sides = computed(() => {
    const s = this.split();
    return [
      { key: 'have', title: 'worth.have' as TranslationKey, lines: s.have, totalMinor: s.haveMinor },
      { key: 'owe', title: 'worth.owe' as TranslationKey, lines: s.owe, totalMinor: -s.oweMinor },
    ].filter(side => side.lines.length > 0);
  });

  /** Lines the total cannot value (no rate), said apart rather than dropped. */
  readonly unvalued = computed(() => (this.worth()?.lines ?? []).filter(l => l.baseMinor === null && l.balance_minor !== 0));

  /** "En 6 cuentas", or that there is nothing yet. */
  readonly haveLine = computed(() => {
    const n = this.split().haveCount;
    if (n === 0) return this.i18n.t('worth.nothingHeld');
    return n === 1 ? this.i18n.t('worth.inOne') : this.i18n.t('worth.inMany', { count: n });
  });

  /** "1 tarjeta · 1 préstamo", or "Sin deudas". */
  readonly oweLine = computed(() => {
    const s = this.split();
    const part = (n: number, one: TranslationKey, many: TranslationKey) =>
      n === 0 ? null : n === 1 ? this.i18n.t(one) : this.i18n.t(many, { count: n });
    const parts = [
      part(s.cards, 'worth.cardOne', 'worth.cardMany'),
      part(s.loans, 'worth.loanOne', 'worth.loanMany'),
      part(s.others, 'worth.redOne', 'worth.redMany'),
    ].filter((p): p is string => p !== null);
    return parts.length === 0 ? this.i18n.t('worth.nothingOwed') : parts.join(' · ');
  });

  /** A figure with this many digits of pesos or more steps its type down, so it is read whole. */
  isLong(minor: number, digits = 9): boolean {
    return String(Math.abs(Math.trunc(minor / 100))).length >= digits;
  }

  /** Open Deudas, from the "what you owe" tile. */
  openDebts(): void {
    void this.router.navigate(['/debts']);
  }

  /** A card's free credit under it in the breakdown, or ''. */
  creditFreeOf(id: number): string {
    const balance = this.balanceOf(id);
    if (!balance || balance.available_credit_minor === null || !balance.account.credit_limit_minor) return '';
    return this.i18n.t('worth.creditFree', {
      amount: formatMoney(balance.available_credit_minor, balance.account.currency_code, { withSymbol: false }),
    });
  }

  readonly status = this.database.status;
  readonly error = this.database.error;

  /** Archived accounts are history; they stay out of the way until asked for. */
  /** How the list is sorted: by what is in each account, or by name. */
  readonly sortBy = signal<'amount' | 'name'>('amount');

  /**
   * The live accounts, sorted as asked.
   *
   * Sorting a group by its largest balance keeps a multi-currency account
   * together: ARQ is one account holding two currencies, and splitting it
   * across the list to sort its halves separately would say otherwise.
   */
  readonly visible = computed(() => {
    const live = (this.grouped() ?? [])
      .map(entry => ({ ...entry, balances: entry.balances.filter(b => !b.account.archived) }))
      .filter(entry => entry.balances.length > 0);

    return this.sorted(live);
  });

  /**
   * Archived accounts, kept entirely apart.
   *
   * An archived account is history and nothing else: its money is gone, spent
   * or moved elsewhere long ago. It is excluded from net worth by the query
   * that computes it, and mixing it into the same list as the live ones - in
   * alphabetical order, next to real balances - said the opposite.
   */
  readonly archived = computed(() => {
    const dead = (this.grouped() ?? [])
      .map(entry => ({ ...entry, balances: entry.balances.filter(b => b.account.archived) }))
      .filter(entry => entry.balances.length > 0);

    return this.sorted(dead);
  });

  private sorted(entries: GroupedBalance[]): GroupedBalance[] {
    const byName = (entry: GroupedBalance) =>
      entry.group?.name ?? entry.balances[0].account.name;

    // A group is placed by its largest balance, so one big currency is not
    // hidden behind an empty sibling. Measured in pesos at today's rate:
    // 16.422,96 dollars are not 16.422 pesos, and sorting the raw figures put
    // every dollar and euro account under the peso ones (review of
    // 2026-12-31). A currency with no rate on record keeps its own figure.
    const rates = this.pesoRates();
    const inPesos = (balance: AccountBalance) => {
      const code = balance.account.currency_code;
      const rate = code === 'COP' ? null : rates.get(code) ?? null;
      return Math.abs(rate === null ? balance.balance_minor : convertToBaseMinor(balance.balance_minor, rate));
    };
    const size = (entry: GroupedBalance) => Math.max(...entry.balances.map(inPesos));

    return [...entries].sort((a, b) =>
      this.sortBy() === 'name'
        ? byName(a).localeCompare(byName(b))
        : size(b) - size(a));
  }

  readonly archivedCount = computed(
    () => (this.grouped() ?? []).flatMap(e => e.balances).filter(b => b.account.archived).length,
  );

  private async loadCurrencies(): Promise<void> {
    // Counted so a currency nothing uses can be told apart from one that is
    // holding money.
    this.currencies.set(await this.database.driver.query<{
      code: string; name: string; symbol: string; used: number;
    }>(
      `SELECT c.code, c.name, c.symbol,
              (SELECT COUNT(*) FROM accounts a WHERE a.currency_code = c.code) AS used
       FROM currencies c ORDER BY used DESC, c.code`,
    ));
  }

  /**
   * A rate as it should be read, in Colombian notation.
   *
   * Angular's number pipe formats in the locale the app was registered with —
   * US English — so 3.116,47 came out as 3,116.47, which reads as three
   * thousand something to the wrong eye and as three point one to the right
   * one.
   */
  rateText(scaled: number): string {
    return new Intl.NumberFormat('es-CO', {
      minimumFractionDigits: 2, maximumFractionDigits: 2,
    }).format(scaled / RATE_SCALE);
  }

  setSort(by: 'amount' | 'name'): void {
    this.sortBy.set(by);
  }

  constructor() {

    // "Es de una cuenta nueva", chosen after reading a statement from the
    // "+": the new-account form opens filled in from it (2h).
    this.route.queryParamMap.subscribe(params => {
      // Or "Crear mi primera cuenta" on an empty Inicio (21a).
      const asked = params.get('new');
      if (asked !== 'statement' && asked !== 'account') return;
      this.editor.set({ account: null });
      void this.router.navigate([], { queryParams: {}, replaceUrl: true });
    });

    // The database opens in the background, so the page cannot read it once at
    // construction and be done. This reruns the moment it becomes ready.
    effect(() => {
      // Reads dataVersion so an import elsewhere in the app refreshes this
      // screen, not just the first open.
      this.database.dataVersion();
      this.main.version();
      if (this.database.status() === 'ready') void this.load();
    });
  }

  async load(): Promise<void> {
    if (this.database.status() !== 'ready') return;

    const accounts = new AccountsRepository(this.database.driver);
    const [grouped, worth] = await Promise.all([
      // A product set outside net worth - the tax CDTs - is not the account's to spend.
      accounts.balancesByGroup({ includeArchived: true, leaveOutSetAside: true }),
      accounts.netWorth(),
    ]);
    const rates = await new RatesRepository(this.database.driver).allInForce('COP', todayIso());
    this.pesoRates.set(new Map([...rates].map(([code, rate]) => [code, rate.rate_scaled])));
    this.grouped.set(grouped);
    this.loanIds.set(new Set(await new LoansRepository(this.database.driver).ids()));
    // In the main currency when it is not the peso (37d): today's rate, and
    // the total is its lines' sum so what you have and owe still add up.
    const shown = worthInMain(worth.lines, this.main.code(), this.main.todayRate());
    this.worth.set({ ...worth, lines: shown.lines, totalMinor: shown.totalMinor });
    this.netWorthMinor.set(shown.totalMinor);
    await this.loadCurrencies();
    await this.loadIcons();
    await this.rates.load();
  }

  async refresh(event: CustomEvent): Promise<void> {
    await this.load();
    (event.target as HTMLIonRefresherElement).complete();
  }

  toggleArchived(): void {
    this.showArchived.update(shown => !shown);
  }

  iconFor(type: string): string {
    switch (type) {
      case 'credit': return 'card-outline';
      case 'cash': return 'cash-outline';
      case 'investment': return 'trending-up-outline';
      default: return 'wallet-outline';
    }
  }

  /**
   * Opens the summary on the account that was tapped.
   *
   * A balance is a total, and the next question is always what it is made
   * of — so the row that shows the number leads to the movements behind it.
   * A currency of a multi-currency account opens on its own, because that
   * is the row the balance belongs to: ARQ USD and ARQ EUR hold different
   * money.
   *
   * Choosing here counts as choosing by hand, so the summary stops guessing
   * which account to open on from then on.
   */
  /**
   * A row tapped: its movements on Inicio - or, sideways, the account shown
   * beside the list (58e), from where "Ver todos sus movimientos" goes on.
   */
  open(account: AccountRow, toHome = false): void {
    if (!toHome && this.layout.cols()) {
      this.selectedId.set(account.id);
      return;
    }
    this.filter.selectAccount(account.id);
    void this.router.navigateByUrl('/movements');
  }

  /** Sideways: the account shown beside the list, and the row lit for it. */
  readonly layout = inject(LayoutService);
  readonly selectedId = signal<number | null>(null);
  readonly selected = computed(() => {
    const id = this.selectedId();
    if (id === null) return null;
    for (const entry of this.grouped() ?? []) {
      const found = entry.balances.find(b => b.account.id === id);
      if (found) return found;
    }
    return null;
  });
  /**
   * The images, from the one service that holds them.
   *
   * This screen used to keep its own copy of the read-the-blobs loop, which is
   * the duplication `CustomIconsService` exists to end - and now that the
   * icons are drawn by <app-icon>, which reads that service, a private copy
   * would have left this screen showing fallbacks while holding the right
   * images in a map nothing looks at.
   */
  private readonly customIcons = inject(CustomIconsService);

  private async loadIcons(): Promise<void> {
    await this.customIcons.load();
  }

  openCurrencies(): void {
    void this.router.navigateByUrl('/currencies');
  }

  /** "COP, USD, EUR · TRM del 27 sept". */
  readonly currenciesLine = computed(() => {
    const codes = this.currencies().filter(c => c.used > 0).map(c => c.code).join(', ');
    const trm = this.rates.current();
    if (!trm) return codes;
    const day = shortDay(trm.on_date, this.i18n.dateLocale());
    return `${codes} · ${this.i18n.t('accounts.trm.on', { date: day })}`;
  });

  readonly archivedToggle = computed(() => {
    const count = this.archivedCount();
    const key = this.showArchived()
      ? (count === 1 ? 'accounts.hideArchived.one' : 'accounts.hideArchived')
      : (count === 1 ? 'accounts.showArchived.one' : 'accounts.showArchived');
    return this.i18n.t(key as 'accounts.showArchived', { count });
  });

  currencyCount(count: number): string {
    return count === 1 ? this.i18n.t('accounts.currencies.one') : this.i18n.t('accounts.currencies', { count });
  }

  /** The grey line under an account: what a card has left, or why it is apart. */
  lineOf(balance: AccountBalance): string {
    const account = balance.account;
    if (balance.available_credit_minor !== null && account.credit_limit_minor) {
      return this.i18n.t('accounts.availableOf', {
        available: formatMoney(balance.available_credit_minor, account.currency_code, { withSymbol: false }),
        limit: formatMoney(account.credit_limit_minor, account.currency_code, { withSymbol: false }),
      });
    }
    if (account.archived) return '';
    if (this.loanIds().has(account.id)) return this.i18n.t('loans.kind');
    if (!account.include_in_net_worth) return this.i18n.t('ui.account.setAside');
    if (this.missingRates().includes(account.currency_code) && balance.balance_minor !== 0) {
      return this.i18n.t('ui.account.noRate');
    }
    return '';
  }

  /** How much of a card's limit is spent, for the bar under it. */
  usedPct(balance: AccountBalance): number {
    const limit = balance.account.credit_limit_minor ?? 0;
    if (limit <= 0) return 0;
    return Math.max(0, Math.min(100, Math.round((limit - (balance.available_credit_minor ?? limit)) / limit * 100)));
  }

  codeColor(code: string): string {
    return CODE_COLORS[code] ?? '#9b7bff';
  }

  codeTint(code: string): string {
    const n = parseInt(this.codeColor(code).slice(1), 16);
    return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, 0.16)`;
  }

  private accountOf(id: number): AccountRow | undefined {
    return this.balanceOf(id)?.account;
  }

  private balanceOf(id: number): AccountBalance | undefined {
    for (const entry of this.grouped() ?? []) {
      for (const balance of entry.balances) if (balance.account.id === id) return balance;
    }
    return undefined;
  }

  iconOf(id: number): string | null { return this.accountOf(id)?.builtin_icon ?? null; }
  customOf(id: number): number | null { return this.accountOf(id)?.custom_icon_id ?? null; }
  colorOf(id: number): string | null { return this.accountOf(id)?.color ?? null; }
  isCard(id: number): boolean { return this.accountOf(id)?.type === 'credit'; }

  edit(account: AccountRow | null): void {
    if (account && this.loanIds().has(account.id)) {
      void this.router.navigate(['/debts/loan', account.id]);
      return;
    }
    this.editor.set({ account });
  }

  onSaved(): void {
    this.editor.set(null);
  }
}

/** Today as an ISO day, in local time. */
function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}
