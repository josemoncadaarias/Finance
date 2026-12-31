/**
 * The screen the app opens on: where the money went, in the period and account
 * you are asking about.
 *
 * The donut and the list are two views of one thing, not two screens. The
 * control beside the balance swaps between them, which is how the app Jose
 * used before does it
 * and why it feels quick.
 */

import { EmptyStateComponent } from '../../shared/ui/empty-state.component';
import { FirstStepsComponent } from './first-steps.component';
import { SafeTodayComponent } from './safe-today.component';
import { AskButtonComponent } from '../../shared/ui/ask-button.component';
import { Component, ElementRef, computed, inject, signal, effect, untracked, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { DEVICE } from '../../core/device/device';
import { Keyboard } from '@capacitor/keyboard';
import { IonContent, IonHeader, IonIcon, IonModal, IonSpinner } from '@ionic/angular';

import { DatabaseService } from '../../core/database/database.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { FilterService } from '../../core/filters/filter.service';
import { LayoutService } from '../../core/ui/layout.service';
import { ViewPrefsService } from '../../core/ui/view-prefs.service';
import {
  PERIOD_KINDS, periodLabel, includesToday, rangePeriod, monthName, isoDay,
} from '../../core/filters/period';
import { MovementsStore } from './movements.store';
import { SpendingChartComponent } from './spending-chart.component';
import { MoneyPipe } from '../../shared/money.pipe';
import { SwipeDirective } from '../../shared/swipe.directive';
import { DemoHomeComponent } from '../../shared/demo/demo-home.component';
import { DemoService } from '../../core/demo/demo.service';
import { TourService } from '../../core/tour/tour.service';
import type { EntryKind } from '../entry/entry.component';
import type { Flow, Grouping, Movement, MovementGroup } from './group-movements';
import type { AccountRow, TransactionRow } from '../../core/database/types';
import { ScopeSheetsComponent } from '../../shared/scope/scope-sheets.component';
import { outlined } from '../../core/icons/icon-catalog';
import { CustomIconsService } from '../../core/icons/custom-icons.service';
import { cardStatement } from '../../core/cards/statement';
import { bankFigures, cardMovements } from '../../core/cards/card-data';
import { cardLine } from '../debts/card-words';
import { TodayService } from '../../core/time/today.service';
import { LoansRepository } from '../../core/loans/loans.repository';
import { YieldsRepository } from '../../core/database/repositories/yields.repository';
import { ComposeService } from '../../core/ui/compose.service';
import { AccentService } from '../../core/theme/accent.service';
import { formatMoney, wholeForReading } from '../../core/database/money';
import { BadgeComponent } from '../../shared/ui/badge.component';
import type { Standing } from './movements.store';
import { MOVE_COLOR } from '../../core/theme/palette';
import { AttentionHomeComponent } from './attention-home.component';
import type { TranslationKey } from '../../core/i18n/translations';
import { AmountsEyeComponent } from '../../shared/ui/amounts-eye.component';

const SUMMARY_KEY = 'finance.home.summaryOpen';
function readSummaryOpen(): boolean {
  try { return localStorage.getItem(SUMMARY_KEY) === '1'; } catch { return false; }
}

@Component({
  selector: 'app-movements',
  templateUrl: './movements.page.html',
  styleUrls: ['./movements.page.scss'],
  imports: [AskButtonComponent, EmptyStateComponent, SafeTodayComponent, FirstStepsComponent, 
    AmountsEyeComponent,
    CommonModule, FormsModule, MoneyPipe, DemoHomeComponent, SpendingChartComponent, SwipeDirective, BadgeComponent,
    TranslatePipe, ScopeSheetsComponent, AttentionHomeComponent,
    IonContent, IonHeader, IonIcon, IonModal, IonSpinner,
  ],
})
export class MovementsPage {
  /** A transfer's own blue, whatever the accent. */
  readonly MOVE = MOVE_COLOR;

  readonly filter = inject(FilterService);
  /** "Personaliza tu vista": which of Inicio's blocks show (31f). */
  readonly view = inject(ViewPrefsService);
  /** Inicio's three places in the order chosen: Pendientes, the balance, the chart or list. */
  readonly homeSlots = computed(() => {
    // Pendientes and "Puedes gastar hoy" live inside the balance card since
    // 2026-11-09 (56b, 56c): the card stands where the first of the three is.
    const slots: ('figures' | 'faces')[] = [];
    for (const key of this.view.homeOrder()) {
      const slot = key === 'home.attention' || key === 'home.figures' || key === 'home.today' ? 'figures' : 'faces';
      if (!slots.includes(slot)) slots.push(slot);
    }
    return slots;
  });

  /** Pendientes and "Puedes gastar hoy" inside the open card, in the order chosen. */
  readonly innerRows = computed(() => this.view.homeOrder()
    .filter(key => key === 'home.attention' || (key === 'home.today' && this.view.shown('home.today')))
    .map(key => key === 'home.attention' ? 'attention' as const : 'today' as const));

  /** Whether the balance card shows everything (56c) or one line (56b); kept on the device. */
  readonly summaryOpen = signal(readSummaryOpen());
  /** The phone held sideways: the balance, the chart and the list side by side (58a). */
  readonly layout = inject(LayoutService);
  /** Sideways there is room, so the card always shows everything. */
  readonly cardOpen = computed(() => this.summaryOpen());
  setSummary(open: boolean): void {
    this.summaryOpen.set(open);
    try { localStorage.setItem(SUMMARY_KEY, open ? '1' : '0'); } catch { /* private mode: not kept */ }
  }

  private readonly attentionRow = viewChild(AttentionHomeComponent);
  private readonly todayRow = viewChild(SafeTodayComponent);

  /** The folded card's line (56b): what is pending, what can be spent today; else what came in and went out (56e). */
  readonly glance = computed(() => {
    const items: { key: string; text: string; tone: string }[] = [];
    const attention = this.attentionRow();
    if (attention && attention.total() > 0 && (this.view.shown('home.attention') || attention.urgent())) {
      items.push({ key: 'attention', text: attention.line(), tone: attention.urgent() ? 'red' : 'yel' });
    }
    const today = this.todayRow()?.glance();
    if (today && this.view.shown('home.today')) {
      items.push({ key: 'today', text: this.i18n.t('home.glance.today', { amount: today.text }), tone: today.bad ? 'red' : 'grn' });
    }
    if (items.length === 0) {
      items.push({ key: 'nothing', text: this.i18n.t('home.glance.nothing'), tone: 'grn' });
      for (const tile of this.flowLines()[0] ?? []) {
        items.push({ key: tile.key, text: `${tile.label} ${formatMoney(wholeForReading(tile.amount, this.store.currency()), this.store.currency())}`, tone: 'flow' });
      }
    }
    return items;
  });
  readonly glanceUrgent = computed(() => this.attentionRow()?.urgent() ?? false);

  /** A face turned off is never the one on show (save the list a chart tap opened). */
  private readonly faceWatch = effect(() => {
    const chart = this.view.shown('home.chart'), list = this.view.shown('home.list');
    const first = this.view.first();
    untracked(() => {
      // The face dragged above the other is the one on show (31f).
      if (chart && list && !this.filter.categoryFilter()) this.filter.showList.set(first === 'list');
      if (!chart && !this.filter.showList()) this.filter.showList.set(true);
      if (!list && this.filter.showList() && !this.filter.categoryFilter()) this.filter.showList.set(false);
    });
  });
  readonly store = inject(MovementsStore);
  readonly database = inject(DatabaseService);
  /** The sample data: the welcome on an empty app, the strip while it is loaded (21a, 21c). */
  readonly demo = inject(DemoService);
  private readonly tour = inject(TourService);
  readonly i18n = inject(I18nService);

  readonly status = this.database.status;
  readonly periodKinds = PERIOD_KINDS;

  private readonly compose = inject(ComposeService);
  private readonly accent = inject(AccentService);
  private readonly router = inject(Router);

  /**
   * The accounts that earn - the ones the products screen lists - so the
   * piggy bank beside the balance only appears where it leads somewhere.
   * Read again whenever the data moves: enrolling an account is a change.
   */
  readonly earning = signal<ReadonlySet<number>>(new Set());

  private readonly earningWatch = effect(() => {
    this.database.dataVersion();
    if (this.database.status() !== 'ready') return;
    void untracked(async () => {
      const enrolled = await new YieldsRepository(this.database.driver).accounts();
      this.earning.set(new Set(enrolled.map(entry => entry.account_id)));
      this.loanIds.set(new Set(await new LoansRepository(this.database.driver).ids()));
    });
  });

  /**
   * The open card's statement, said in one line under its credit (29e):
   * what to pay and by when, or that it is late. Nothing without the two days.
   */
  readonly statementLine = signal<{ text: string; late: boolean } | null>(null);

  private readonly statementWatch = effect(() => {
    this.database.dataVersion();
    const account = this.store.selectedAccount();
    if (this.database.status() !== 'ready' || !account || account.type !== 'credit') {
      this.statementLine.set(null);
      return;
    }
    void untracked(async () => {
      const db = this.database.driver;
      const statement = cardStatement({
        statementDay: account.statement_day,
        dueDay: account.due_day,
        today: isoDay(new Date()),
        openingMinor: account.opening_balance_minor,
        movements: await cardMovements(db, account.id),
        bankFigures: (await bankFigures(db)).get(account.id),
      });
      if (this.store.selectedAccount()?.id !== account.id) return;
      const shown = statement.state === 'due' || statement.state === 'partial' || statement.state === 'overdue';
      this.statementLine.set(shown
        ? { text: cardLine(statement, this.i18n, account.currency_code), late: statement.state === 'overdue' }
        : null);
    });
  });

  /** The accounts that are loans: their quick button opens the loan (debts, part 2). */
  readonly loanIds = signal<ReadonlySet<number>>(new Set());

  /**
   * What one account's card offers beside its eye: its debt (a card or a
   * loan), its products (an account that earns) and editing it (not a loan).
   * Two or more fold into one "···" that says what each does (Jose,
   * 2026-10-31: three round buttons crowded a long balance).
   */
  readonly quickActions = computed<('debt' | 'products' | 'edit')[]>(() => {
    const account = this.store.selectedAccount();
    if (!account) return [];
    const loan = this.loanIds().has(account.id);
    const actions: ('debt' | 'products' | 'edit')[] = [];
    if (account.type === 'credit' || loan) actions.push('debt');
    if (this.earning().has(account.id)) actions.push('products');
    if (!loan) actions.push('edit');
    return actions;
  });
  readonly actionsOpen = signal(false);

  /** How each of them reads in that sheet. */
  actionLook(action: 'debt' | 'products' | 'edit', accountId: number): { icon: string; title: TranslationKey; line: TranslationKey } {
    if (action === 'debt') return { icon: 'receipt-outline', title: 'summary.toDebt', line: this.loanIds().has(accountId) ? 'summary.toDebt.loan' : 'summary.toDebt.line' };
    if (action === 'products') return { icon: 'piggy-bank', title: 'summary.toProducts', line: 'summary.toProducts.line' };
    return { icon: 'account-edit', title: 'summary.editAccount', line: 'summary.editAccount.line' };
  }

  /** A card's debt and its statement, or a loan's page. */
  async toDebt(accountId: number): Promise<void> {
    await this.router.navigate(this.loanIds().has(accountId) ? ['/debts/loan', accountId] : ['/debts', accountId]);
  }

  /** Straight into this account's yields, its sheet already open. */

  async toProducts(accountId: number): Promise<void> {
    await this.router.navigate(['/products'], { queryParams: { account: accountId } });
  }

  /** The three ways of reading the list, each with its ordering settled. */
  readonly views: { id: Grouping; label: string; icon: string }[] = [
    { id: 'date', label: 'summary.view.date', icon: 'calendar-outline' },
    { id: 'category', label: 'summary.view.category', icon: 'pie-chart-outline' },
    { id: 'largest', label: 'summary.view.largest', icon: 'trending-down-outline' },
  ];


  /** Icon names arrive with or without their suffix; this settles it. */
  readonly outlined = outlined;

  /** Today, so a picker opens somewhere useful rather than in 1970. */
  /** Today, moving at midnight and on coming back to the app: "Hoy" and "Ayer" follow it. */
  private readonly day = inject(TodayService);
  get today(): string { return this.day.today(); }

  readonly label = computed(() => {
    const text = periodLabel(this.filter.period(), this.i18n.dateLocale(), this.i18n.t('period.all'));
    return text.charAt(0).toUpperCase() + text.slice(1);
  });
  readonly atNewest = computed(() => includesToday(this.filter.period()));
  readonly canStep = computed(() => {
    const kind = this.filter.period().kind;
    return kind !== 'all' && kind !== 'range';
  });

  readonly accountLabel = computed(() =>
    this.store.selectedAccount()?.name ?? this.i18n.t('summary.allAccounts'));

  /**
   * The icon standing for what is on screen: the account's own, or the wallet
   * that means all of them.
   *
   * A screen that shows one account's money and one that shows everything look
   * identical otherwise, and the difference changes what every figure below
   * means.
   */
  readonly customIcons = inject(CustomIconsService);

  /**
   * The image the selected account wears, when it wears one.
   *
   * An account can carry a real bank logo instead of a built-in icon, and
   * this screen drew the built-in one regardless - so every account given
   * a logo showed the wrong picture here while showing the right one on
   * the accounts screen.
   */
  readonly accountImage = computed(() =>
    this.customIcons.urlFor(this.store.selectedAccount()?.custom_icon_id));

  readonly accountIcon = computed(() =>
    this.store.selectedAccount()?.builtin_icon ?? 'albums-outline');

  /**
   * Where in the list the reader is: hard against the top, hard against the
   * bottom, or somewhere between.
   *
   * Both true at once is not a contradiction - it is a list that fits on the
   * screen, and the honest answer there is to show no jump controls at all.
   */
  private readonly atTop = signal(true);
  private readonly atBottom = signal(true);

  // Named, not just "the first ion-content": the two modals below carry one
  // each, and a query by type would start matching whichever opened.
  private readonly content = viewChild<IonContent>('list');
  private readonly searchRow = viewChild<ElementRef<HTMLElement>>('searchRow');

  /**
   * True while the search is being typed into. The keyboard takes half the
   * screen, so the compose bar steps aside and the search scrolls to the top
   * of what is left, with its results under it (Jose, 2026-09-24).
   */
  readonly searching = signal(false);

  /**
   * The keyboard going away ends the search however it went - Android's back
   * button closes it without taking the focus off the field, which would
   * leave the compose bar hidden until something else was tapped.
   */
  private keyboardClosed: { remove: () => Promise<void> } | null = null;

  private listenForKeyboard(): void {
    if (!DEVICE.native) return;
    void Keyboard.addListener('keyboardDidHide', () => {
      if (!this.searching()) return;
      (document.activeElement as HTMLElement | null)?.blur();
      this.searching.set(false);
    }).then(handle => { this.keyboardClosed = handle; });
  }

  ngOnDestroy(): void {
    void this.keyboardClosed?.remove();
  }

  async startSearching(): Promise<void> {
    this.searching.set(true);
    const row = this.searchRow()?.nativeElement;
    const content = this.content();
    if (!row || !content) return;
    // After the keyboard has taken its room, or the target moves under it.
    await new Promise(resolve => setTimeout(resolve, 300));
    await content.scrollToPoint(0, Math.max(row.offsetTop - 8, 0), 250);
  }

  /**
   * Re-reads the position.
   *
   * `ionScroll` fires on every frame of a drag, so this writes a signal only
   * when one of the two answers actually changes - otherwise the whole list
   * would redraw while it is moving, which is the one moment that has to stay
   * cheap. Reading `scrollHeight` is a layout read, but on a windowed list
   * that is a hundred and fifty rows, not four thousand.
   *
   * The 4px slack is for fractional device pixels: on a 2.75x screen the
   * bottom of a scroller is rarely a whole number, and without it the "go
   * down" button never quite goes away.
   */
  private async measure(): Promise<void> {
    const content = this.content();
    if (!content) return;

    const element = await content.getScrollElement();
    const top = element.scrollTop <= 4;
    const bottom = element.scrollTop + element.clientHeight >= element.scrollHeight - 4;

    if (top !== this.atTop()) this.atTop.set(top);
    if (bottom !== this.atBottom()) this.atBottom.set(bottom);
  }

  onScroll(): void {
    void this.measure();
  }

  async toTop(): Promise<void> {
    await this.content()?.scrollToTop(300);
    await this.measure();
  }

  async toBottom(): Promise<void> {
    await this.content()?.scrollToBottom(300);
    await this.measure();
  }

  /**
   * Folding changes how tall the list is, and no scroll event says so, so the
   * position is re-read afterwards - otherwise closing everything while at the
   * bottom leaves a "go down" button pointing at nothing.
   */
  foldAll(): void {
    this.store.toggleAll();
    setTimeout(() => void this.measure(), 0);
  }

  /** True when the list is long enough for any of this to be worth showing. */
  readonly scrollable = computed(() => this.status() === 'ready');

  /**
   * The floating fold control.
   *
   * Absent at the top, because the list's own fold button is sitting there in
   * plain sight and two controls for one job is one too many.
   */
  readonly showFold = computed(() => this.scrollable() && !this.atTop());

  readonly showJumpUp = computed(() => this.scrollable() && !this.atTop());

  readonly showJumpDown = computed(() => this.scrollable() && !this.atBottom());

  /** The image a category wears, for a group heading. */
  iconUrl(id: number | null): string | undefined {
    return this.customIcons.urlFor(id);
  }

  /** The line under the name: which currency, or how many accounts are in. */
  readonly accountHint = computed(() => {
    const account = this.store.selectedAccount();
    if (account) {
      const parts = [account.currency_code];
      if (account.type === 'credit') parts.push(this.i18n.t('summary.creditCard'));
      const products = this.productCounts().get(account.id) ?? 0;
      if (products > 1) parts.push(this.i18n.t('ui.count.products', { count: products }).toLowerCase());
      if (!account.include_in_net_worth) parts.push(this.i18n.t('summary.setAside'));
      if (account.archived) parts.push(this.i18n.t('summary.archived'));
      return parts.join(' · ');
    }

    const counted = this.store.accounts()
      .filter(a => !a.archived && (this.filter.includeExcluded() || a.include_in_net_worth === 1))
      .length;
    const hidden = this.filter.includeExcluded() ? 0 : this.store.hiddenCount();

    return hidden === 0
      ? this.i18n.t('summary.accountsCounted', { count: counted })
      : this.i18n.t('summary.accountsWithHidden', { count: counted, hidden });
  });

  constructor() {
    this.listenForKeyboard();

    // Sent here to see a category's movements (the assistant): the list
    // comes into view, not the top of Inicio.
    effect(() => {
      if (this.filter.revealList() === 0) return;
      setTimeout(() => {
        const row = this.searchRow()?.nativeElement;
        if (row) void this.content()?.scrollToPoint(0, Math.max(row.offsetTop - 8, 0), 300);
      }, 700);
    });

    // The first time Inicio shows accounts, the app's own tour (22a-22g).
    effect(() => {
      if (this.database.status() !== 'ready' || this.demo.empty() !== false || !this.store.standing()) return;
      setTimeout(() => {
        if (this.router.url.startsWith('/movements')) this.tour.offer('home');
      }, 900);
    });

    // The list changed size without a scroll: read the position again, or
    // the arrow down would wait for the first scroll to appear.
    effect(() => {
      this.shownGroups();
      this.filter.showList();
      this.store.standing();
      setTimeout(() => void this.measure(), 60);
      setTimeout(() => void this.measure(), 600);
    });
    // Account and category icons come from the user's data, so which names
    // are needed is not known until runtime. Ionicons draws nothing for a name
    // it was never given - which is exactly why the two main buttons rendered
    // as empty circles.

    // The images accounts wear. Loaded here rather than left to whichever
    // screen happens to have loaded them already: an account with a bank logo
    // was drawing a built-in icon on this screen and the right logo on the
    // accounts one, which is the kind of difference nobody reports as a bug -
    // they just stop trusting the header.
    effect(() => {
      this.database.dataVersion();
      if (this.database.status() === 'ready') void this.customIcons.load();
    });

    // A new question deserves a fresh budget: the pause this avoids is the
    // one before the first rows appear, and that happens again every time
    // the account, the period, the grouping or the search changes.
    effect(() => {
      this.filter.accountId();
      this.filter.period();
      this.filter.grouping();
      this.filter.search();
      this.filter.categoryFilter();
      untracked(() => {
        this.rowBudget.set(MovementsPage.ROW_BUDGET);
        this.groupRows.set(new Map());
      });
    });
  }

  /**
   * How many rows the list is willing to draw at once.
   *
   * Neither the query nor the grouping is what makes a long list slow: eight
   * hundred movements group in under a millisecond. What costs is building
   * eight hundred Ionic components, each a custom element with its own shadow
   * DOM - which is why a year of a credit card stuttered for a second or two
   * before anything appeared.
   *
   * So the list draws whole groups until it has drawn about this many rows,
   * and offers the rest. A budget rather than a page: cutting a group in half
   * would put a heading on screen with a fraction of its movements under it,
   * and the total beside that heading would stop matching what is below it.
   */
  private static readonly ROW_BUDGET = 150;

  readonly rowBudget = signal(MovementsPage.ROW_BUDGET);

  /** The groups actually drawn: whole ones, up to the budget. */
  readonly shownGroups = computed(() => {
    const groups = this.store.groups();
    const budget = this.rowBudget();

    // Headings are cheap and rows are not, so an open group is what counts
    // against the budget. Closed ones cost a single row each.
    const shown = [];
    let rows = 0;
    for (const group of groups) {
      if (shown.length > 0 && rows >= budget) break;
      shown.push(group);
      rows += this.store.isCollapsed(group.key)
        ? 1
        : Math.min(group.movements.length, MovementsPage.GROUP_ROWS);
    }
    return shown;
  });

  /** Movements waiting behind the button, so it can say how many. */
  readonly hiddenGroups = computed(() =>
    this.store.groups().length - this.shownGroups().length);

  /** "Ver 12 días más" / "Ver 8 categorías más": the button names what it shows. */
  readonly moreGroupsKey = computed(() => {
    const grouping = this.filter.grouping();
    return grouping === 'date' ? 'summary.showMoreDays' as const
      : grouping === 'category' ? 'summary.showMoreCategories' as const : 'summary.showMoreGroups' as const;
  });

  showMore(): void {
    this.rowBudget.update(budget => budget + MovementsPage.ROW_BUDGET * 2);
  }

  /**
   * How much of each opened group is drawn.
   *
   * The outer budget counts whole groups, which is right until a single
   * group is enormous - "everything, by category" puts four thousand
   * movements under one heading, and drawing them to honour "at least one
   * group" is the hang it was meant to prevent. A group is windowed too.
   */
  private static readonly GROUP_ROWS = 60;

  private readonly groupRows = signal<ReadonlyMap<string, number>>(new Map());

  rowsShownIn(key: string): number {
    return this.groupRows().get(key) ?? MovementsPage.GROUP_ROWS;
  }

  showMoreIn(key: string): void {
    this.groupRows.update(current => {
      const next = new Map(current);
      next.set(key, this.rowsShownIn(key) + MovementsPage.GROUP_ROWS * 3);
      return next;
    });
  }
  setGrouping(grouping: Grouping): void {
    this.filter.setView(grouping);
  }

  /** Says what the ordering inside each group is, so it is never a guess. */
  withinNote(): string {
    return this.i18n.t(this.filter.grouping() === 'category'
      ? 'summary.within.category'
      : 'summary.within.date');
  }

  private dayLabel(iso: string): string {
    const [year, month, day] = iso.split('-').map(Number);
    return `${day} ${monthName(new Date(year, month - 1, day), this.i18n.dateLocale())} ${year}`;
  }

  /** A flick left or right steps the period, when the period can step. */
  onSwipe(steps: number): void {
    if (this.canStep() && (steps < 0 || !this.atNewest())) {
      this.filter.step(steps);
    }
  }

  add(kind: EntryKind): void {
    this.compose.open(kind);
  }

  /**
   * Opens a movement for correction. Either leg of a transfer opens the whole
   * transfer - both accounts and both amounts - because that is the act that
   * was recorded (ComposeService.edit).
   */
  edit(transaction: TransactionRow): void {
    this.compose.edit(transaction);
  }

  // ---- The redesign's drawing (mockups 1a-1r) ---------------------------

  readonly accentColor = computed(() => this.accent.accent().color);

  /** How many products each account holds, for "COP · 3 productos". */
  readonly productCounts = signal<ReadonlyMap<number, number>>(new Map());

  private readonly productWatch = effect(() => {
    this.database.dataVersion();
    if (this.database.status() !== 'ready') return;
    void untracked(async () => {
      const rows = await this.database.driver.query<{ account_id: number; n: number }>(
        'SELECT account_id, COUNT(*) AS n FROM products GROUP BY account_id');
      this.productCounts.set(new Map(rows.map(row => [row.account_id, row.n])));
    });
  });

  /**
   * The small figures on the card: Entró and Salió, and in the accent,
   * Recibido and Enviado from and to one's own accounts - each only when it
   * holds something, and one left alone sits in the middle (mockup 1q).
   * Across every account Entró and Salió are always there.
   */
  readonly tiles = computed(() => {
    const totals = this.store.totals();
    const all = this.filter.allAccounts();
    const tiles: { key: string; label: string; amount: number; tone: string; transfer: boolean }[] = [];
    const keepIn = all || totals.inMinor > 0 || totals.outMinor === 0;
    const keepOut = all || totals.outMinor > 0 || totals.inMinor === 0;
    if (keepIn) tiles.push({ key: 'in', label: this.i18n.t('summary.in'), amount: totals.inMinor, tone: 'ui-g', transfer: false });
    if (keepOut) tiles.push({ key: 'out', label: this.i18n.t('summary.out'), amount: totals.outMinor, tone: 'ui-r', transfer: false });
    if (!all && totals.receivedMinor > 0) {
      tiles.push({ key: 'received', label: this.i18n.t('summary.received'), amount: totals.receivedMinor, tone: 'ui-t', transfer: true });
    }
    if (!all && totals.movedMinor > 0) {
      tiles.push({ key: 'sent', label: this.i18n.t('ui.sent'), amount: totals.movedMinor, tone: 'ui-t', transfer: true });
    }
    return tiles;
  });

  /** The tiles as two lines: what came in and went out, then what moved (49a). */
  readonly flowLines = computed(() => {
    const icon: Record<string, string> = { in: 'arrow-down', out: 'arrow-up', received: 'swap-horizontal', sent: 'swap-horizontal' };
    const tiles = this.tiles().map(t => ({ ...t, icon: icon[t.key] }));
    // Two figures in all fit one line.
    if (tiles.length <= 2) return tiles.length > 0 ? [tiles] : [];
    return [tiles.filter(t => !t.transfer), tiles.filter(t => t.transfer)].filter(g => g.length > 0);
  });

  /** How much of a card's limit the debt takes, for the bar under it. */
  usedShare(standing: Standing): number | null {
    const limit = standing.limitMinor ?? null;
    if (!limit || limit <= 0) return null;
    const owed = Math.abs(Math.min(standing.amountMinor, 0));
    if (owed === 0) return 0;
    return Math.min(100, Math.max(2, Math.round(owed / limit * 100)));
  }

  /** The same share as a figure, "52 %": 0 when nothing is owed. */
  usedPercent(standing: Standing): number {
    const limit = standing.limitMinor ?? 0;
    if (limit <= 0) return 0;
    // Past 100 when the card went over its limit: said as it is, the bar stops full.
    return Math.round(Math.abs(Math.min(standing.amountMinor, 0)) / limit * 100);
  }

  /**
   * The big figure's size: a long one steps down so it is read whole on a
   * narrow phone (Jose, 2026-10-15: "-7.780.959..." cut by the buttons).
   */
  bigSize(minor: number): string {
    // One step smaller for each digit past six, so a long balance still sits
    // whole beside its buttons (Jose, 2026-10-31).
    const digits = String(Math.abs(Math.trunc(minor / 100))).length;
    return digits >= 12 ? 'd12' : digits >= 10 ? 'd10' : digits >= 9 ? 'd9' : digits >= 8 ? 'd8' : digits >= 7 ? 'd7' : '';
  }

  toggle(key: string): void {
    this.store.toggleGroup(key);
    setTimeout(() => void this.measure(), 0);
  }

  countOf(count: number): string {
    return count === 1 ? this.i18n.t('ui.count.movement') : this.i18n.t('ui.count.movements', { count });
  }

  /** A figure with its sign: "+768.000,00", "−32.000,00". */
  /** A movement as it is, cents and all; a group's total (`whole`) in whole pesos, like the card above. */
  signed(minor: number, currency = this.store.currency(), whole = false): string {
    const shown = whole ? wholeForReading(Math.abs(minor), currency) : Math.abs(minor);
    const text = formatMoney(shown, currency, { withSymbol: false });
    if (minor > 0) return `+${text}`;
    if (minor < 0) return `\u2212${text}`;
    return text;
  }

  /**
   * Green for money arriving, red for money leaving. A refund on a card is
   * money arriving: it is counted as spending undone (never as income), but
   * drawn red beside its "+" it read as an expense (Jose, 2026-10-06).
   */
  toneOf(flow: Flow): string {
    if (flow === 'in' || flow === 'refund') return 'ui-g';
    if (flow === 'out') return 'ui-r';
    return 'ui-t';
  }

  groupColor(group: MovementGroup): string | null {
    return group.movements[0]?.color ?? null;
  }

  groupSeed(group: MovementGroup): number | null {
    return group.movements[0]?.seed ?? null;
  }

  /**
   * The grey line under a movement: whatever its title does not already say.
   * A transfer says where it went ("Cuenta de ahorros → Tarjeta Coral") or
   * where it came from ("Desde Ahorro Verde · Cuenta de ahorros").
   */
  lineOf(movement: Movement): string {
    const t = movement.transaction;
    const all = this.filter.allAccounts();
    const parts: string[] = [];
    if (t.transfer_id !== null) {
      const here = movement.productName ?? movement.accountName;
      if (t.amount_minor < 0) {
        parts.push(`${here} \u2192 ${movement.otherName ?? movement.label}`);
      } else {
        parts.push(t.description ? movement.label : movement.accountName);
        if (movement.productName) parts.push(movement.productName);
      }
    } else {
      if (this.filter.grouping() === 'category') {
        parts.push(this.dayHeading(t.occurred_on));
        if (all) parts.push(movement.accountName);
      } else {
        if (t.description) parts.push(movement.label);
        if (all || !t.description) parts.push(movement.accountName);
        if (movement.productName) parts.push(movement.productName);
      }
      if (this.filter.grouping() === 'largest') parts.push(this.dayHeading(t.occurred_on));
    }
    return parts.join(' · ');
  }

  /**
   * A day as a heading: "Hoy · domingo 27", "Viernes 25"; the month joins it
   * when the period runs over more than one, and the year when it is not
   * this one.
   */
  dayHeading(iso: string): string {
    const [year, month, day] = iso.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    const locale = this.i18n.dateLocale();
    const weekday = date.toLocaleDateString(locale, { weekday: 'long' });
    const period = this.filter.period();
    const oneMonth = period.from !== null && period.to !== null && period.from.slice(0, 7) === period.to.slice(0, 7);
    let text = `${weekday} ${day}`;
    if (!oneMonth) text += locale.startsWith('es') ? ` de ${monthName(date, locale)}` : ` ${monthName(date, locale)}`;
    if (year !== new Date().getFullYear()) text += ` ${year}`;
    const today = this.today;
    const yesterday = shiftDay(today, -1);
    if (iso === today) return this.i18n.t('ui.today.day', { day: text });
    if (iso === yesterday) return this.i18n.t('ui.yesterday.day', { day: text });
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  /** "septiembre": the period, short, for the search's hint. */
  readonly shortLabel = computed(() => {
    const period = this.filter.period();
    return period.kind === 'month' ? this.label().split(' ')[0].toLowerCase() : this.label();
  });
}

function shiftDay(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(year, month - 1, day + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Today as an ISO day, in local time. */

