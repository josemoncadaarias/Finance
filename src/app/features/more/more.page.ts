/**
 * Más: everything the drawer held that is not a tab (mockup `8a`).
 *
 * On top, whose Google account holds the copy and when it was last saved;
 * then rows under small headings, each saying its current value: Tus datos
 * (Movimientos por revisar, Categorías, Avisos del banco, Importar y
 * exportar), Herramientas (Simulador de renta) and Preferencias (Idioma,
 * Apariencia). Monedas y tasas lives under Cuentas only - one way in.
 *
 * Where Google sign-in cannot work (the browser) there is no Google card, and
 * where notifications cannot be read (the browser, an iPhone) there is no
 * Avisos del banco row: nothing to open rather than a screen that says no
 * (Jose, 2026-09-28).
 */

import { FeedbackService } from '../../core/feedback/feedback.service';
import { AskButtonComponent } from '../../shared/ui/ask-button.component';
import { PaywallService } from '../../core/paywall/paywall.service';
import { PLAN, TRIAL_DAYS } from '../../core/paywall/plan';
import { buyOffer, daysLeft } from '../../core/paywall/subscription';
import { TourService } from '../../core/tour/tour.service';
import { ToastService } from '../../shared/ui/toast.service';
import { SaveShareService } from '../../core/assistant/save-share.service';
import { SaveShareSheetComponent } from '../../shared/save-share/save-share-sheet.component';
import { RemindersService } from '../../core/reminders/reminders.service';
import { StocksService } from '../../core/stocks/stocks.service';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { App } from '@capacitor/app';
import { FirstStepsService } from '../../core/ui/first-steps.service';
import { DEVICE } from '../../core/device/device';
import { TodayService } from '../../core/time/today.service';
import { IonContent, IonIcon, IonModal } from '@ionic/angular';

import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import type { Language } from '../../core/i18n/translations';
import { DatabaseService } from '../../core/database/database.service';
import { DemoService } from '../../core/demo/demo.service';
import { ProposalsRepository } from '../../core/database/repositories/proposals.repository';
import { GoogleAccountService } from '../../core/cloud/google-account.service';
import { CloudBackupService } from '../../core/cloud/cloud-backup.service';
import { AvatarComponent } from '../../core/cloud/avatar.component';
import { ThemeService, THEMES, type ThemeChoice } from '../../core/theme/theme.service';
import { AccentService, ACCENTS } from '../../core/theme/accent.service';
import { BankNotifications } from '../../core/notifications/bank-notifications';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { FlagComponent } from '../../shared/ui/flag.component';
import { loadCards, type CardSummary } from '../../core/cards/card-data';
import { isoDay } from '../../core/filters/period';
import { plain, shortDate } from '../debts/card-words';
import { LoansRepository } from '../../core/loans/loans.repository';
import { loanSchedule, type LoanSchedule } from '../../core/loans/schedule';
import { LimitsService } from '../../core/limits/limits.service';
import { GoalsService } from '../../core/goals/goals.service';
import { PrivacyService } from '../../core/ui/privacy.service';

import { ViewPrefsService } from '../../core/ui/view-prefs.service';
import { MonthSummaryService } from '../../core/summary/month-summary.service';
import { YearSummaryService } from '../../core/summary/year-summary.service';
import { barScreen, leftTheBar } from '../../core/ui/bar-choice';

@Component({
  selector: 'app-more',
  templateUrl: './more.page.html',
  styleUrls: ['./more.page.scss'],
  imports: [AskButtonComponent, TranslatePipe, AvatarComponent, BadgeComponent, FlagComponent, IonContent, IonIcon, IonModal, SaveShareSheetComponent],
})
export class MorePage {
  readonly privacy = inject(PrivacyService);
  private readonly router = inject(Router);
  private readonly database = inject(DatabaseService);
  readonly i18n = inject(I18nService);
  readonly google = inject(GoogleAccountService);
  readonly cloud = inject(CloudBackupService);
  readonly theme = inject(ThemeService);
  readonly accent = inject(AccentService);
  private readonly limits = inject(LimitsService);
  private readonly goals = inject(GoalsService);
  readonly demo = inject(DemoService);
  private readonly view = inject(ViewPrefsService);
  readonly pro = inject(PaywallService);
  /** The tax simulator is free during the closed test (plan.ts); no PRO tag while it is. */
  readonly taxPaid = PLAN.tax.free === 0;
  readonly feedback = inject(FeedbackService);
  /** Movements saved from bank messages this month, for the free card. */
  private readonly messagesUsed = signal(0);
  readonly proLine = computed(() => this.pro.entitled()
    ? this.paidLine()
    : this.pro.unlocked()
    ? this.i18n.t('pro.card.open')
    : this.freeLine());
  /** What the card offers while not paid: the same as the Finance Pro screen's button (34n-34p). */
  readonly offer = computed(() => {
    const plans = this.pro.plans();
    const trialDays = plans ? plans.yearly?.trialDays ?? plans.monthly?.trialDays ?? null : TRIAL_DAYS;
    return buyOffer({ trialDays, everPaid: this.pro.everPaid(), lapsed: this.pro.lapsed() });
  });
  readonly proTitle = computed(() => this.pro.unlocked() || this.offer() !== 'trial' ? 'pro.name' : 'pro.card.free');
  private freeLine(): string {
    const used = { used: this.messagesUsed(), free: PLAN.noticeMovements.free };
    const offer = this.offer();
    if (offer === 'trial') return this.i18n.t('pro.card.free.line', { days: TRIAL_DAYS, ...used });
    const lapsed = this.pro.lapsed();
    const end = lapsed ? new Date(lapsed) : null;
    if (offer === 'return' && end && !Number.isNaN(end.getTime())) {
      const date = end.toLocaleDateString(this.i18n.dateLocale(), {
        day: 'numeric', month: 'short', ...(end.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
      });
      return this.i18n.t('pro.card.ended.line', { date, ...used });
    }
    return this.i18n.t('pro.card.sub.line', used);
  }
  /** What is paid for, in one line (34h): the trial, the renewal, or until when. */
  private paidLine(): string {
    const sub = this.pro.subscription();
    if (sub?.granted && !sub.until) return this.i18n.t('pro.card.granted');
    const until = sub?.until ? new Date(sub.until) : null;
    if (!until || Number.isNaN(until.getTime())) return this.i18n.t('pro.card.active');
    if (sub?.granted) return this.i18n.t('pro.card.grantedUntil', { date: until.toLocaleDateString(this.i18n.dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' }) });
    if (!sub?.plan) return this.i18n.t('pro.card.active');
    const date = until.toLocaleDateString(this.i18n.dateLocale(), {
      day: 'numeric', month: 'short', ...(until.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
    });
    if (!sub.renews) return this.i18n.t('pro.card.until', { date });
    if (sub.trial) return this.i18n.t('pro.card.trial', { n: daysLeft(sub.until, new Date()) });
    return this.i18n.t('pro.card.renews', { plan: this.i18n.t(sub.plan === 'yearly' ? 'pro.yearly' : 'pro.monthly'), date });
  }

  /** Inicio or Reporte when no longer on the bottom bar (33f); Cuentas is always under Tus finanzas. */
  // The Reporte has its own row in Tus finanzas (Jose, 2026-11-05), so it is
  // not listed here twice.
  readonly offBar = computed(() => leftTheBar(this.view.bar()).filter(id => id !== 'accounts' && id !== 'report').map(barScreen));

  readonly summary = inject(MonthSummaryService);
  readonly yearSummary = inject(YearSummaryService);
  /** Whether a summary waits: the year's first, then the month's. */
  readonly reportWaiting = computed(() => this.yearSummary.pending() !== null || this.summary.pending() !== null);
  /** "Tu resumen de 2026 está listo", "Tu resumen de octubre está listo", or what the Reporte is for. */
  readonly reportLine = computed(() => {
    const year = this.yearSummary.pending();
    if (year !== null) return this.i18n.t('more.report.readyYear', { year });
    const month = this.summary.pending();
    return month ? this.i18n.t('more.report.ready', { month: this.summary.nameOf(month) }) : this.i18n.t('more.report.hint');
  });

  openReport(): void {
    const year = this.yearSummary.pending();
    if (year !== null) { this.yearSummary.open(year); return; }
    const month = this.summary.pending();
    if (month) this.summary.open(month);
    else this.go('/report');
  }

  /** Planes: how this month's limits go, or what a limit is for (14a). */
  readonly plansLate = computed(() => this.limits.current().passed.length > 0);
  private readonly remindersService = inject(RemindersService);
  private readonly stocks = inject(StocksService);
  /** Bolsa de valores: how many positions are held, or what the screen is for. */
  readonly stocksLine = computed(() => {
    const count = this.stocks.heldEverywhere().length;
    return count === 0 ? this.i18n.t('more.stocks.hint') : this.i18n.t('more.stocks.count', { count });
  });
  /** Reminders whose day passed and nobody settled. */
  readonly remindersLate = computed(() => this.remindersService.occurrences().filter(o => o.late).length);
  readonly remindersLine = computed(() => {
    const late = this.remindersLate();
    if (late > 0) return this.i18n.t(late === 1 ? 'more.reminders.late.one' : 'more.reminders.late', { count: late });
    const count = this.remindersService.occurrences().length;
    if (count === 0) return this.i18n.t('more.reminders.hint');
    return this.i18n.t(count === 1 ? 'more.reminders.count.one' : 'more.reminders.count', { count });
  });

  readonly plansLine = computed(() => {
    const v = this.limits.current();
    const goals = this.goals.inCourse().length;
    if (v.limits.length === 0 && goals === 0) return this.i18n.t('more.plans.hint');
    const parts: string[] = [];
    if (v.passed.length) parts.push(this.i18n.t('more.plans.passed', { count: v.passed.length }));
    if (v.fine.length) parts.push(this.i18n.t('more.plans.fine', { count: v.fine.length }));
    if (goals) {
      const late = this.goals.late().length;
      parts.push(this.i18n.t('more.plans.goals', { count: goals }) + (late ? ', ' + this.i18n.t('more.plans.goalsLate', { count: late }) : ''));
    }
    return parts.join(' · ');
  });

  readonly themes = THEMES;
  readonly accents = ACCENTS;

  readonly waiting = signal(0);
  readonly categories = signal<{ active: number; archived: number }>({ active: 0, archived: 0 });
  readonly notificationsSupported = signal(false);
  readonly markedApps = signal(0);
  /** The currencies kept, as the line under "Monedas y TRM": "COP · USD · EUR". */
  readonly currencies = signal<string[]>([]);
  readonly cards = signal<CardSummary[]>([]);
  readonly loans = signal<LoanSchedule[]>([]);

  readonly languageSheet = signal(false);
  readonly saveSheet = signal(false);
  readonly saveShare = inject(SaveShareService);
  readonly appearanceSheet = signal(false);
  readonly toursSheet = signal(false);
  readonly tour = inject(TourService);
  private readonly toast = inject(ToastService);

  private readonly day = inject(TodayService);
  /** This year, read from the clock that follows midnight. */
  get year(): number { return Number(this.day.today().slice(0, 4)); }
  /** The installed version, as Android names it ("1.0.1118"): which Store bundle the phone runs. */
  readonly version = signal<string | null>(null);

  readonly firstSteps = inject(FirstStepsService);

  constructor() {
    effect(() => {
      this.database.dataVersion();
      if (this.database.status() !== 'ready') return;
      void untracked(() => this.load());
    });
    void BankNotifications.isSupported().then(async ({ supported }) => {
      this.notificationsSupported.set(supported);
      if (!supported) return;
      const { apps } = await BankNotifications.apps();
      this.markedApps.set(apps.filter(app => app.watched && !app.hidden).length);
    }).catch(() => this.notificationsSupported.set(false));
    if (DEVICE.native) {
      void App.getInfo().then(info => this.version.set(info.version)).catch(() => undefined);
    }
  }

  private async load(): Promise<void> {
    const db = this.database.driver;
    this.waiting.set(await new ProposalsRepository(db).pendingCount());
    this.messagesUsed.set(await this.pro.messagesThisMonth());
    const row = await db.queryOne<{ active: number; archived: number }>(
      `SELECT SUM(CASE WHEN archived = 0 THEN 1 ELSE 0 END) AS active,
              SUM(CASE WHEN archived = 1 THEN 1 ELSE 0 END) AS archived FROM categories`);
    this.categories.set({ active: row?.active ?? 0, archived: row?.archived ?? 0 });
    this.currencies.set((await db.query<{ code: string }>(
      `SELECT c.code FROM currencies c
       ORDER BY c.code = 'COP' DESC, (SELECT COUNT(*) FROM accounts a WHERE a.currency_code = c.code) DESC, c.code`))
      .map(one => one.code));
    this.cards.set(await loadCards(db, isoDay(new Date())));
    const today = isoDay(new Date());
    this.loans.set((await new LoansRepository(db).all()).filter(l => !l.account.archived)
      .map(l => loanSchedule(l.terms, l.payments, today)));
  }

  /** "Debes 742.300 · paga antes del 10 oct", from the cards' own statements. */
  readonly debtsLine = computed(() => {
    const cards = this.cards().filter(card => card.account.currency_code === 'COP');
    const owed = cards.reduce((total, card) => total + card.statement.debtMinor, 0)
      + this.loans().reduce((total, s) => total + s.balanceMinor, 0);
    if (owed === 0) return this.i18n.t('more.debts.none');
    const days = [
      ...cards.map(card => card.statement)
        .filter(s => s.state === 'due' || s.state === 'partial' || s.state === 'overdue').map(s => s.dueOn!),
      ...this.loans().map(s => s.next?.dueOn).filter((d): d is string => !!d),
    ].sort();
    return days.length > 0
      ? this.i18n.t('more.debts.due', { amount: plain(owed), date: shortDate(days[0], this.i18n) })
      : this.i18n.t('more.debts.owed', { amount: plain(owed) });
  });

  readonly debtsLate = computed(() => this.cards().some(card => card.statement.state === 'overdue')
    || this.loans().some(s => s.overdue.length > 0));

  readonly reviewLine = computed(() => {
    const n = this.waiting();
    if (n === 0) return this.i18n.t('more.review.none');
    return n === 1 ? this.i18n.t('more.review.waitingOne') : this.i18n.t('more.review.waiting', { count: n });
  });

  readonly categoriesLine = computed(() => {
    const { active, archived } = this.categories();
    return archived > 0
      ? this.i18n.t('more.categories.count', { count: active, archived })
      : this.i18n.t('more.categories.countNone', { count: active });
  });

  readonly notificationsLine = computed(() => {
    const n = this.markedApps();
    if (n === 0) return this.i18n.t('more.notifications.none');
    return n === 1 ? this.i18n.t('more.notifications.markedOne') : this.i18n.t('more.notifications.marked', { count: n });
  });

  readonly themeLabel = computed(() =>
    this.i18n.t(THEMES.find(t => t.value === this.theme.choice())?.label as 'theme.system'));

  readonly appearanceLine = computed(() => this.i18n.t('more.appearance.value', {
    theme: this.themeLabel(),
    accent: this.i18n.t(this.accent.accent().label as 'accent.zafiro'),
  }));

  /** When the copy in Drive was written, said the way a person says it. */
  readonly driveLine = computed(() => {
    const copy = this.cloud.copy();
    if (!copy) return this.i18n.t('more.drive.never');
    return this.i18n.t('more.drive.signedIn', { when: this.when(copy.modifiedTime) });
  });

  private when(iso: string): string {
    const at = new Date(iso);
    const now = new Date();
    const locale = this.i18n.dateLocale();
    const time = at.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
    const sameDay = at.toDateString() === now.toDateString();
    if (sameDay) return `${this.i18n.t('ui.today')} ${time}`;
    return `${at.toLocaleDateString(locale, { day: 'numeric', month: 'short' })} ${time}`;
  }

  go(path: string): void {
    void this.router.navigateByUrl(path);
  }

  setLanguage(code: Language): void {
    this.i18n.set(code);
    this.languageSheet.set(false);
  }

  setTheme(choice: ThemeChoice): void {
    this.theme.set(choice);
  }

  /** Inicio's tour again, from its welcome (22i). */
  replayHome(): void {
    this.toursSheet.set(false);
    this.tour.setEnabled(true);
    void this.router.navigateByUrl('/movements').then(() => setTimeout(() => this.tour.replay('home'), 600));
  }

  /** Every tour shows again the next time its part is reached. */
  resetTours(): void {
    this.tour.resetAll();
    this.tour.setEnabled(true);
    this.toursSheet.set(false);
    this.toast.say(this.i18n.t('tour.more.reset.done'));
  }
}
