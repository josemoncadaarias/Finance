/**
 * Products: what each one holds, what it earns, and what it has earned.
 *
 * Deliberately its own screen and not a line on the accounts page. What is
 * here is not net worth — it is interest and cashback that accumulated on the
 * side, that the ledger never recorded, and that only becomes real money when
 * it is moved into an account on purpose. Mixing it into a balance would make
 * every total on every other screen quietly wrong.
 *
 * The screen is built around the day, because that is the unit everything else
 * is made of: the rate is applied daily, the withholding rule is written
 * against the daily interest, and a figure that disagrees with a statement is
 * always wrong on some particular day. So the day is what you can see, open,
 * and correct.
 *
 * The accrual runs by itself when the screen opens. There was a button for it
 * and it was a bad idea: nobody should have to know that a total is stale, and
 * "why is this button here" is a worse question than any it answered. It is
 * cheap — one row per account per day, about five thousand rows a year — and
 * it never rewrites a day corrected by hand.
 */

import { EmptyStateComponent } from '../../shared/ui/empty-state.component';
import { AskButtonComponent } from '../../shared/ui/ask-button.component';
import { PaywallService } from '../../core/paywall/paywall.service';
import { TourService } from '../../core/tour/tour.service';
import { DateFieldComponent } from '../../shared/ui/date-field.component';
import { TodayService } from '../../core/time/today.service';
import { Component, ElementRef, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { DEVICE } from '../../core/device/device';
import { Keyboard } from '@capacitor/keyboard';
import { IonContent, IonIcon, IonSpinner, IonModal, IonDatetime } from '@ionic/angular';

import { DatabaseService } from '../../core/database/database.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { BusyOverlayComponent } from '../../shared/busy-overlay.component';
import type { Progress } from '../../core/database/export/progress';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { JumpComponent } from '../../shared/ui/jump.component';
import { AccountsFacesComponent } from '../../shared/ui/accounts-faces.component';
import { TabBarComponent } from '../../shared/ui/tab-bar.component';
import { FirstOpen } from '../../core/ui/first-open';
import { ComposeService } from '../../core/ui/compose.service';
import { AccentService } from '../../core/theme/accent.service';
import { productIcon, productSeed } from '../../core/icons/product-face';
import { I18nService } from '../../core/i18n/i18n.service';
import { AccountsRepository } from '../../core/database/repositories/accounts.repository';
import { CategoriesRepository } from '../../core/database/repositories/categories.repository';
import { TransactionsRepository } from '../../core/database/repositories/transactions.repository';
import { TransfersRepository } from '../../core/database/repositories/transfers.repository';
import { TaxParametersRepository } from '../../core/database/repositories/tax-parameters.repository';
import {
  YieldsRepository, type EarnedBalance, type ProductEntry, type YieldAccount, type YieldDay,
  type YieldProduct, type YieldRate, type PaymentDate,
} from '../../core/database/repositories/yields.repository';
import { ProductKindsRepository, type ProductKind } from '../../core/database/repositories/product-kinds.repository';
import { AccrualEngine, paidOnFor } from '../../core/yields/accrual';
import { removeProductInto } from '../../core/yields/remove-product';
import { accrueAllAndSettle, accrueAndSettle, cdtMaturity, cdtPreview } from '../../core/yields/cdt';
import { EA_SCALE, parsePercentToScaled, scaledPercentToString, type WithholdingRule } from '../../core/yields/yield-math';
import { addDays, endOfMonth } from '../../core/yields/days';
import { amountsHidden, HIDDEN_AMOUNT, parseTypedAmountToMinor } from '../../core/database/money';
import { ToastService } from '../../shared/ui/toast.service';
import { bankMonths, clearBankMonth, monthIsOver, setBankMonth, type BankMonth } from '../../core/yields/bank-months';
import { caretAfterRegroup, groupTypedAmount, typedAmountOf } from '../../core/database/typed-amount';
import type { AccountRow, CategoryRow, IsoDate } from '../../core/database/types';
import { AccountPickerComponent } from '../../shared/account-picker/account-picker.component';
import { outlined } from '../../core/icons/icon-catalog';
import { CustomIconsService } from '../../core/icons/custom-icons.service';
import { todayIso } from '../../core/yields/days';
import { EntryComponent, type EntryRequest } from '../entry/entry.component';
import { ActivatedRoute, NavigationStart, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { FilterService } from '../../core/filters/filter.service';
import { ConfirmComponent } from '../../shared/confirm/confirm.component';
import { movementTouches, orderMovements, productMovements, type MovementOrder, type ProductMovement } from '../../core/yields/product-movements';
import {
  PERIOD_KINDS, currentPeriod, includesToday, periodLabel, rangePeriod, shiftPeriod, type Period, type PeriodKind,
} from '../../core/filters/period';
import { foldText } from '../../core/text/fold-text';
import { MOVE_COLOR } from '../../core/theme/palette';
import { AmountsEyeComponent } from '../../shared/ui/amounts-eye.component';

/** One row of the list: an enrolled account and what it has earned. */
interface ProductLine {
  account: AccountRow;
  earned: EarnedBalance;
  /** The rate in force today, for the subtitle. Null when none is recorded. */
  rate: YieldRate | null;
  /** False when the account is paused: kept, shown, not accrued. */
  enabled: boolean;
  /** The pots this account is split into. Always at least one. */
  products: YieldProduct[];
  /** What this account earned on the most recent day worked out, all products. */
  lastDayMinor: number;
  /** What it has earned so far this month, net: every day dated in it up to today. */
  monthMinor: number;
  /**
   * What the account is actually earning on.
   *
   * The one figure someone checks against their bank, and the screen did
   * not show it anywhere: it was only derivable by opening a day. Zero
   * when nothing has been worked out yet.
   */
  /**
   * What the last day worked out was earned on: what the products held when
   * the day before it closed.
   */
  earnsOnMinor: number;
  /**
   * What they hold now, which is what the next day will earn on - and what
   * the bank's own app shows. This is the figure of the two that answers
   * "how much of my money is earning".
   */
  earnsNextMinor: number;
  /**
   * What each product holds today, by product id.
   *
   * An account's own figure is a summary of everything inside it, so it says
   * nothing about how the parts are doing. This is the part-by-part answer:
   * how much is in each one, what a move would be taking from, and what is
   * left afterwards.
   *
   * A negative one is a product that had money taken out of the account
   * against it and never had it moved in from the product that really held it
   * — worth seeing rather than hiding, because the negative is the reminder.
   */
  heldByProduct: ReadonlyMap<number, number>;
  /** What landed in each product's balance since it was stated: paid yields, income, expenses. */
  landedByProduct: ReadonlyMap<number, number>;
  /** Of that, only what the bank paid. */
  paidYieldByProduct: ReadonlyMap<number, number>;
  /**
   * The available yield: everything the products hold, paid yields included,
   * minus what the account itself says it holds on the summary. What sits in
   * the products that the account has not counted yet, and can be cashed in.
   * The one figure shown for the account everywhere on this screen.
   */
  availableMinor: number;
  /** The day it starts earning from. Nothing before it is worked out. */
  openingOn: IsoDate;
}

/** One thing the bank actually hands over: a day, or a whole month. */
type ProductStepId = 'name' | 'balance' | 'rate' | 'bonus' | 'settings' | 'cdtAmount' | 'cdtRate' | 'cdtMatures' | 'cdtPayments';

/** One step of a product's form: done, missing, optional, or only to read. */
interface ProductStep {
  id: ProductStepId;
  title: string;
  state: 'ok' | 'missing' | 'optional' | 'info';
  /** Saving waits while a required step is missing. */
  required: boolean;
  summary: string;
  /** How "Te falta: ..." names it. */
  lacks: string;
}

interface Payment {
  key: string;
  /** Each product is its own payment, as the bank's app shows them. */
  productId: number;
  component: string;
  payout: 'daily' | 'monthly';
  on: IsoDate;
  netMinor: number;
  withheldMinor: number;
  pending: boolean;
  days: number;
  /**
   * The day behind it, when a payment covers exactly one.
   *
   * Which is every payment of an account that pays daily - and those accounts
   * hide the day list entirely, because it would repeat this one. That left
   * their yields as the only figures on the screen with no way to correct
   * them against the bank. With the day in hand the row opens the same form
   * the day list opens.
   */
  day: YieldDay | null;

  /** The last day the payment covers, and its rate and balance - what the day list reads. */
  lastOn: IsoDate;
  /** The day the app works it out to be paid; `on` differs when the person moved it. */
  dueOn: IsoDate;
  /** Whether any of its days carries what the bank paid instead of what was worked out. */
  corrected: boolean;
  rateScaled: number;
  balanceMinor: number;
}

@Component({
  selector: 'app-products',
  templateUrl: './products.page.html',
  styleUrls: ['./products.page.scss'],
  imports: [AskButtonComponent, EmptyStateComponent, 
    AmountsEyeComponent,
    BusyOverlayComponent, DateFieldComponent, NgTemplateOutlet, BadgeComponent, JumpComponent, AccountsFacesComponent, TabBarComponent,
    EntryComponent, ConfirmComponent, AccountPickerComponent, TranslatePipe,
    IonContent, IonIcon, IonSpinner, IonModal, IonDatetime,
  ],
})
export class ProductsPage {
  /** A transfer's own blue, whatever the accent. */
  readonly MOVE = MOVE_COLOR;

  readonly database = inject(DatabaseService);
  private readonly pro = inject(PaywallService);
  private readonly compose = inject(ComposeService);
  private readonly accent = inject(AccentService);

  // ---------------------------------------------------------------------------
  // The redesign (mockups 4a-4zz): selectors in place of one long scroll
  // ---------------------------------------------------------------------------

  /**
   * An account's page: Productos | Movimientos | Intereses (mockups 47a-47q,
   * Jose 2026-10-29: Pagos and Días read as the same list twice). 'payments'
   * is the Intereses tab; 'days' is how each day was worked out, reached
   * from inside it.
   */
  readonly pageTab = signal<'products' | 'movements' | 'payments' | 'days'>('products');
  /** The "···" of an account's page: what is rarely needed (47b). */
  readonly pageMenu = signal(false);
  /** The sheet saying what the interest not in the balance yet is made of. */
  readonly partsOpen = signal(false);
  /** One date of Intereses opened, with every product it paid (47d). */
  readonly openPayDay = signal<{ on: IsoDate; payments: Payment[] } | null>(null);

  // A product's form is one page of steps (38c-38h; Jose, 2026-10-19): the
  // kind first, then sections that open and close, each saying whether it is
  // done, missing or optional. Tabs that changed under the person, and a save
  // that went through with half the form empty, are what it replaces.

  /** A new product asks its kind before anything else; an existing one has it. */
  readonly kindChosen = signal(true);
  /** Which steps are open. */
  readonly openSteps = signal<ReadonlySet<ProductStepId>>(new Set());
  /** A new high-yield product's spending bonus, typed with it (38e). */
  readonly newBonusOn = signal(false);
  readonly newBonusPercent = signal('');
  readonly newBonusSpend = signal('');
  readonly newBonusMonths = signal('1');
  /**
   * When a new product's rate and bonus apply, typed with the product as the
   * rate sheet of an existing product asks them (Jose, 2026-12-02: the end
   * date was only offered once the product existed). '' for the start means
   * "the day it starts earning"; '' for the end means "no end".
   */
  readonly newRateFrom = signal<IsoDate | ''>('');
  readonly newRateUntil = signal<IsoDate | ''>('');
  readonly newBonusFrom = signal<IsoDate | ''>('');
  readonly newBonusUntil = signal<IsoDate | ''>('');
  /** The day a new product's rate starts: as typed, else when it starts earning. */
  readonly newRateStart = computed<IsoDate>(() => this.newRateFrom() || this.productEarnsFrom() || this.productFrom());
  readonly newBonusStart = computed<IsoDate>(() => this.newBonusFrom() || this.productEarnsFrom() || this.productFrom());

  readonly productSteps = computed<ProductStep[]>(() => {
    const product = this.editingProduct();
    const line = this.openLine();
    const currency = line?.account.currency_code ?? 'COP';
    const t = (key: string, params?: Record<string, string | number>) => this.i18n.t(key as never, params);
    const name = this.productName().trim();
    const steps: ProductStep[] = [{
      id: 'name', title: 'ui.steps.name', state: name ? 'ok' : 'missing', required: true,
      summary: name || t('ui.steps.name.hint'), lacks: 'ui.steps.lacks.name',
    }];

    if (this.productKind() === 'cdt') {
      const capital = parseOrNull(this.productAmount());
      const term = Number(this.cdtTerm().trim());
      const fundedMissing = this.fundingAsked() && this.productFunding() === 'product' && this.productFundingFrom() === null;
      const amountOk = capital !== null && capital > 0 && Number.isInteger(term) && term >= 1 && !fundedMissing;
      steps.push({
        id: 'cdtAmount', title: 'ui.steps.cdtAmount', state: amountOk ? 'ok' : 'missing', required: true,
        summary: amountOk
          ? t('ui.steps.cdtAmount.sum', { amount: this.money(capital!, currency), count: term, date: this.dayText(this.cdtOpenedOn()) })
          : t('ui.steps.cdtAmount.hint'),
        lacks: 'ui.steps.lacks.cdtAmount',
      });
      const rate = percentOrNull(this.cdtRate());
      steps.push({
        id: 'cdtRate', title: 'ui.steps.rate', state: rate !== null ? 'ok' : 'missing', required: true,
        summary: rate !== null ? this.rateText(rate) : t('ui.steps.cdtRate.hint'), lacks: 'ui.steps.lacks.rate',
      });
      const category = this.incomeCategoryById(this.cdtCategory());
      steps.push({
        id: 'cdtMatures', title: 'ui.steps.cdtMatures', state: category ? 'ok' : 'missing', required: true,
        summary: category
          ? (this.cdtTargetName() ? t('ui.steps.cdtMatures.sum', { product: this.cdtTargetName(), category: category.name }) : category.name)
          : t('ui.steps.cdtMatures.hint'),
        lacks: 'ui.steps.lacks.category',
      });
      steps.push({ id: 'settings', title: 'ui.steps.settings', state: 'ok', required: false, summary: this.settingsSummary(), lacks: '' });
      if (product) steps.push({ id: 'cdtPayments', title: 'ui.yields.payments', state: 'info', required: false, summary: t('ui.steps.cdtPayments.hint'), lacks: '' });
      return steps;
    }

    // The balance: typed by the person, never assumed to be zero.
    const amount = parseOrNull(this.productAmount());
    const fundedMissing = this.fundingAsked() && this.productFunding() === 'product' && this.productFundingFrom() === null;
    const balanceOk = amount !== null && amount >= 0 && !fundedMissing;
    const from = this.fundingAsked() && this.productFunding() === 'product' && line
      ? this.productById(line, this.productFundingFrom())?.name ?? '' : '';
    steps.push({
      id: 'balance', title: product ? 'ui.steps.balance.edit' : 'ui.steps.balance', state: balanceOk ? 'ok' : 'missing', required: true,
      summary: product && balanceOk
        ? t('ui.steps.balance.today', { amount: this.money(this.statedNow() + this.productMoved() + this.productYieldIn(), currency) })
        : !balanceOk ? t('ui.steps.balance.hint')
        : from ? t('ui.steps.balance.from', { amount: this.money(amount!, currency), product: from })
        : t('ui.steps.balance.at', { amount: this.money(amount!, currency), date: this.dayText(this.productFrom()) }),
      lacks: 'ui.steps.lacks.balance',
    });

    // The rate: typed with a new product; an existing one shows its history.
    const months = Number(this.productMonths().trim());
    const monthsOk = this.productPayout() === 'daily' || (Number.isInteger(months) && months >= 1);
    const how = this.productPayout() === 'daily' ? t('ui.steps.pays.daily')
      : months === 1 ? t('ui.steps.pays.monthly') : t('ui.steps.pays.months', { count: months });
    if (product) {
      const current = this.productBaseRates().find(rate => this.rateStatus(rate) === 'current') ?? this.productBaseRates().at(-1);
      steps.push({
        id: 'rate', title: 'ui.steps.rate', state: current ? 'ok' : 'missing', required: false,
        summary: current ? `${this.rateText(current.annual_rate_scaled)} · ${how}` : t('ui.steps.rate.hint'), lacks: '',
      });
    } else {
      const rate = percentOrNull(this.productRate());
      const rateOk = rate !== null && monthsOk;
      steps.push({
        id: 'rate', title: 'ui.steps.rate', state: rateOk ? 'ok' : 'missing', required: true,
        summary: rateOk
          ? `${this.rateText(rate)} · ${how}` + (this.newRateUntil() ? ` · ${t('products.rate.untilDate', { date: this.dayText(this.newRateUntil()) })}` : '')
          : t('ui.steps.rate.hint'),
        lacks: 'ui.steps.lacks.rate',
      });
    }

    // The spending bonus: always offered, for a new product too (Jose,
    // 2026-10-19: it only showed when editing, so it was never found).
    if (product) {
      const bonus = this.productBonusRates().find(rate => this.rateStatus(rate) === 'current') ?? this.productBonusRates().at(-1);
      steps.push({
        id: 'bonus', title: 'ui.steps.bonus', state: bonus ? 'ok' : 'optional', required: false,
        summary: bonus ? this.bonusSummary(bonus.annual_rate_scaled, bonus.requires_monthly_spend_minor ?? 0, bonus.payout_months ?? 1)
          : t('ui.steps.bonus.hint'),
        lacks: '',
      });
    } else if (this.newBonusOn()) {
      const rate = percentOrNull(this.newBonusPercent());
      const spend = parseOrNull(this.newBonusSpend().trim());
      const bonusMonths = Number(this.newBonusMonths().trim());
      const ok = rate !== null && rate > 0 && spend !== null && spend > 0 && Number.isInteger(bonusMonths) && bonusMonths >= 1;
      steps.push({
        id: 'bonus', title: 'ui.steps.bonus', state: ok ? 'ok' : 'missing', required: true,
        summary: ok ? this.bonusSummary(rate!, spend!, bonusMonths) : t('ui.steps.bonus.hint'), lacks: 'ui.steps.lacks.bonus',
      });
    } else {
      steps.push({ id: 'bonus', title: 'ui.steps.bonus', state: 'optional', required: false, summary: t('ui.steps.bonus.hint'), lacks: '' });
    }

    steps.push({ id: 'settings', title: 'ui.steps.settings', state: 'ok', required: false, summary: this.settingsSummary(), lacks: '' });
    return steps;
  });

  /** What still has to be filled before the product can be saved. */
  readonly missingSteps = computed(() => this.productSteps().filter(step => step.required && step.state === 'missing'));
  readonly missingText = computed(() => {
    const parts = this.missingSteps().map(step => this.i18n.t(step.lacks as never));
    if (parts.length === 0) return '';
    const list = parts.length === 1 ? parts[0]
      : `${parts.slice(0, -1).join(', ')} ${this.i18n.t('ui.steps.and')} ${parts.at(-1)}`;
    return this.i18n.t('ui.steps.missing', { list });
  });

  isStepOpen(id: ProductStepId): boolean {
    return this.openSteps().has(id);
  }

  toggleStep(id: ProductStepId): void {
    const open = new Set(this.openSteps());
    if (open.has(id)) open.delete(id); else open.add(id);
    this.openSteps.set(open);
  }

  /** The kind, chosen first (38c); the first step opens with it. */
  chooseKind(kind: YieldProduct['kind']): void {
    this.setProductKind(kind);
    this.kindChosen.set(true);
    this.openSteps.set(new Set(['name']));
  }

  /** "Cambiar" on a new product's kind: back to the choice, keeping what was typed. */
  changeKind(): void {
    if (this.editingProduct()) return;
    this.kindChosen.set(false);
  }

  /** Saving with something missing opens what is missing and saves nothing (38f). */
  async trySaveProduct(): Promise<void> {
    const missing = this.missingSteps();
    if (missing.length > 0) {
      this.openSteps.set(new Set([...this.openSteps(), ...missing.map(step => step.id)]));
      return;
    }
    await this.saveProduct();
  }

  private bonusSummary(rate: number, spendMinor: number, months: number): string {
    const params = { rate: this.rateText(rate), amount: this.money(spendMinor), count: months };
    return this.i18n.t(months > 1 ? 'ui.steps.bonus.sumMonths' : 'ui.steps.bonus.sum', params);
  }

  private settingsSummary(): string {
    const parts = [this.i18n.t(this.productWithholds() ? 'ui.steps.settings.withheld' : 'ui.steps.settings.notWithheld')];
    if (!this.productIsDefault()) {
      parts.push(this.i18n.t(this.productCounts() ? 'ui.steps.settings.inWorth' : 'ui.steps.settings.outOfWorth'));
    }
    if (this.productIsDefault() && this.productKind() !== 'cdt') parts.push(this.i18n.t('ui.steps.settings.usual'));
    return parts.join(' · ');
  }

  readonly choosingFunding = signal(false);
  readonly choosingFundingFrom = signal(false);
  readonly choosingCdtInto = signal(false);
  readonly choosingPayout = signal(false);
  readonly choosingCdtCategory = signal(false);
  readonly choosingDeleteTo = signal(false);
  readonly choosingNewUsual = signal(false);

  readonly accentColor = computed(() => this.accent.accent().color);

  async setPageTab(line: ProductLine, tab: 'products' | 'movements' | 'payments' | 'days'): Promise<void> {
    this.pageTab.set(tab);
    // A list opens with only its first section open (Jose, 2026-09-28).
    if (tab === 'movements' && !this.showMovements()) await this.toggleMovements(line);
    if (tab === 'payments') {
      this.showPayments.set(true);
    }
    if (tab === 'days') {
      this.showDays.set(true);
    }
    await this.sheet()?.scrollToTop(0);
  }

  setProductKind(kind: YieldProduct['kind']): void {
    this.productKind.set(kind);
  }

  faceOf(product: YieldProduct): string {
    return productIcon(product);
  }

  seedOf(product: YieldProduct): number {
    return productSeed(product);
  }

  /** The face a product being typed will wear, from its name. */
  draftFace(): string {
    return productIcon({ name: this.productName(), kind: this.productKind(), is_default: this.productIsDefault() ? 1 : null });
  }

  productById(line: ProductLine, id: number | null): YieldProduct | null {
    return id === null ? null : line.products.find(product => product.id === id)
      ?? this.editableProducts().find(product => product.id === id) ?? null;
  }

  incomeCategoryById(id: number | null): CategoryRow | null {
    return this.incomeCategories().find(category => category.id === id)
      ?? this.allCategories().find(category => category.id === id) ?? null;
  }

  /** The grey line of an account on the list: how many products, paused, a condition. */
  accountLine(line: ProductLine): string {
    const parts: string[] = [];
    const count = line.products.length;
    parts.push(count === 1 ? this.i18n.t('ui.count.product') : this.i18n.t('ui.count.products', { count }));
    if (!line.enabled) parts.push(this.i18n.t('products.paused'));
    if (line.rate?.requires_monthly_spend_minor) parts.push(this.i18n.t('products.conditional'));
    if (line.products.length === 1 && line.products[0].kind === 'cdt') parts.push('CDT');
    if (line.account.currency_code !== 'COP') parts.push(this.i18n.t('products.noWithholding'));
    if (line.account.is_mine === 0) parts.push(this.i18n.t('products.notMine'));
    return parts.join(' · ');
  }

  /** "vence el 12 dic", for an account that is one CDT still to pay. */
  nextCdtOf(line: ProductLine): string | null {
    const cdt = line.products.find(product => product.kind === 'cdt' && product.opened_on && product.term_months);
    if (!cdt || !cdt.opened_on || !cdt.term_months) return null;
    const matures = cdtMaturity(cdt.opened_on, cdt.term_months);
    return matures >= today() ? this.i18n.t('ui.yields.matures', { date: this.dayText(matures) }) : null;
  }

  /** "El habitual · 9,25 % E.A.", under a product on the account's page. */
  productRowLine(product: YieldProduct): string {
    const parts: string[] = [];
    if (product.is_default === 1) parts.push(this.i18n.t('products.products.usual'));
    if (product.include_in_net_worth === 0) parts.push(this.i18n.t('products.products.setAside'));
    parts.push(this.productSummary(product));
    if (!product.withholding && product.kind !== 'cdt') parts.push(this.i18n.t('ui.yields.noWithholding'));
    return parts.join(' · ');
  }

  countOf(count: number): string {
    return count === 1 ? this.i18n.t('ui.count.movement') : this.i18n.t('ui.count.movements', { count });
  }

  /** "Hoy · domingo 27", "Martes 15": a day as a heading. */
  dayHeading(iso: string, fallback: string): string {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return fallback;
    const text = this.weekdayDay(iso as IsoDate);
    return iso === today() ? this.i18n.t('ui.today.day', { day: text.toLowerCase() }) : text;
  }

  /** "Domingo 27", "Sábado 12 dic": the day, its weekday first. */
  weekdayDay(iso: IsoDate): string {
    const [year, month, day] = iso.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    const locale = this.i18n.dateLocale();
    const weekday = date.toLocaleDateString(locale, { weekday: 'long' });
    const sameMonth = iso.slice(0, 7) === today().slice(0, 7);
    const text = sameMonth ? `${weekday} ${day}` : `${weekday} ${this.dayText(iso)}`;
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  /** "Jueves 10 sept 2026". */
  longDate(iso: string): string {
    const [year, month, day] = iso.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    const weekday = date.toLocaleDateString(this.i18n.dateLocale(), { weekday: 'long' });
    const text = `${weekday} ${this.dayText(iso as IsoDate)} ${year}`;
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  toneOfFlow(flow: string): string {
    return flow === 'in' ? 'ui-g' : flow === 'out' ? 'ui-r' : 'ui-t';
  }

  signedMoney(minor: number, currency: string): string {
    return `${minor > 0 ? '+' : minor < 0 ? '−' : ''}${this.money(Math.abs(minor), currency)}`;
  }

  /** "Cuenta de ahorros · sobre 52.000.000,00 · 9,25 % E.A." */
  paymentLine(line: ProductLine, payment: Payment): string {
    const parts: string[] = [];
    // Always which product it was, even when the account has only one
    // (Jose, 2026-10-02: "solo dice sobre").
    parts.push(this.productLabel(line, payment.productId));
    parts.push(this.i18n.t('ui.yields.on', { amount: this.money(payment.balanceMinor, line.account.currency_code) }));
    if (payment.payout === 'monthly' && payment.days > 1) parts.push(this.i18n.t('products.payments.ofDays', { count: payment.days }));
    if (payment.component !== 'base') parts.push(payment.component);
    return parts.join(' · ');
  }

  /** A day's line on Días: which product earned, on what and at what rate, as a payment's says it. */
  dayLine(line: ProductLine, day: { product_id: number; balance_minor: number; component?: string }): string {
    const parts = [this.productLabel(line, day.product_id),
      this.i18n.t('ui.yields.on', { amount: this.money(day.balance_minor, line.account.currency_code) })];
    const component = day.component;
    if (component && component !== 'base') parts.push(component);
    return parts.join(' · ');
  }

  /** Product and component pairs whose rate carries a spending condition: a bonus. */
  private readonly bonusComponents = computed(() => new Set(this.rates()
    .filter(rate => rate.requires_monthly_spend_minor !== null)
    .map(rate => `${rate.product_id}|${rate.component}`)));

  /**
   * What a day or a payment was worked out at, said beside its date (Jose,
   * 2026-10-02: to know how and from what each day was worked out): the
   * rate, or that it is a spending bonus - earned at its rate, or not earned
   * that month - or a CDT's payment.
   */
  kindOf(line: ProductLine, productId: number, component: string, rateScaled: number, on: IsoDate): { text: string; tone: string } {
    const rate = this.rateText(rateScaled);
    if (this.productById(line, productId)?.kind === 'cdt') return { text: this.i18n.t('products.dayKind.cdt', { rate }), tone: 'cdt' };
    if (this.bonusComponents().has(`${productId}|${component}`)) {
      if (rateScaled > 0) return { text: this.i18n.t('products.dayKind.bonus', { rate }), tone: 'bonus' };
      // A month still running is judged on what was spent so far: it may yet
      // be earned, so it is pending rather than lost.
      return on.slice(0, 7) >= today().slice(0, 7)
        ? { text: this.i18n.t('products.dayKind.bonusPending'), tone: 'missed' }
        : { text: this.i18n.t('products.dayKind.bonusMissed'), tone: 'missed' };
    }
    return { text: rate, tone: 'rate' };
  }

  /**
   * What a day earned before withholding: what was paid plus what was
   * withheld, so a day corrected against the bank keeps the same relation.
   * Days and Pagos show this in green and the withholding under it (Jose,
   * 2026-10-02: he wanted to see the gross yield, not the net).
   */
  grossOf(day: YieldDay): number {
    return netOf(day) + day.withholding_minor;
  }

  /** The payments of the product being edited: a CDT's list (4v). */
  readonly productPayments = computed(() => {
    const product = this.editingProduct();
    if (!product) return [];
    return this.payments().filter(payment => payment.productId === product.id);
  });

  /** What the product a new one is funded from holds today. */
  fundingHeld(line: ProductLine): number {
    const from = this.productFundingFrom();
    return from === null ? 0 : Math.max(0, this.balanceIn(line, from));
  }

  decimalText(minor: number): string {
    return this.money(minor);
  }

  setDate(which: 'from' | 'earns' | 'cdt', value: string): void {
    if (!value) return;
    if (which === 'from') void this.setProductFrom(value);
    else if (which === 'earns') this.productEarnsFrom.set(value);
    else this.cdtOpenedOn.set(value as IsoDate);
  }

  closePick(which: string): void {
    if (which === 'funding') this.choosingFundingFrom.set(false);
    else if (which === 'cdtInto') this.choosingCdtInto.set(false);
    else if (which === 'deleteTo') this.choosingDeleteTo.set(false);
    else this.choosingNewUsual.set(false);
  }

  pickProduct(which: string, id: number): void {
    if (which === 'funding') this.productFundingFrom.set(id);
    else if (which === 'cdtInto') this.cdtInto.set(id);
    else if (which === 'deleteTo') this.productDeleteTo.set(id);
    else this.productNewUsual.set(id);
    this.closePick(which);
  }

  /**
   * Gasto, Ingreso or Transferir, switched on the form while an account's page
   * is open: a transfer there is between its products, as the "+" opens it.
   */
  switchMovement(request: EntryRequest): void {
    const line = this.openLine();
    if (request.kind === 'transfer' && line && line.products.length > 1 && !request.route) {
      this.movementEdit.set({ ...request, route: { from: line.account.id, to: line.account.id } });
      return;
    }
    this.movementEdit.set(request);
  }

  /**
   * The "+" of the bar, while an account's page is open: Gasto and Ingreso
   * open the form on this account and its products, Transferir moves money
   * between them - or, with one product, from this account to another.
   */
  /** Any tab of the bar leaves the account's page. */
  private readonly leaveOnNavigation = inject(Router).events.subscribe(event => {
    // Only when leaving this screen: taking `?account=` off the address is a
    // navigation too, and closing on it shut the account the piggy bank had
    // just opened (Jose, 2026-09-28).
    if (event instanceof NavigationStart && this.openLine() !== null
        && event.url.split('?')[0] !== '/products') this.closeDetail();
  });

  private readonly composeOnThisAccount = effect(() => {
    const line = this.openLine();
    untracked(() => {
      if (!line) { this.compose.handler = null; this.compose.context.set(null); return; }
      this.compose.context.set(line.account.id);
      this.compose.handler = kind => {
        const shown = this.openLine();
        if (!shown) return false;
        if (kind === 'transfer') {
          if (shown.products.length > 1) this.openMove(shown);
          else this.openTransfer(shown);
        } else {
          this.openEntry(shown, kind);
        }
        return true;
      };
    });
  });
  private readonly i18n = inject(I18nService);
  readonly customIcons = inject(CustomIconsService);
  private readonly toast = inject(ToastService);
  readonly status = this.database.status;

  readonly lines = signal<ProductLine[]>([]);
  readonly loading = signal(false);
  readonly working = signal(false);

  /**
   * What is happening while the screen cannot be used, for the overlay.
   *
   * Working five years of yields out again takes seconds on a phone, and a
   * screen that says nothing for seconds reads as one that has crashed.
   */
  readonly busyState = signal<{ label: string; detail: string; percent: number | null } | null>(null);
  readonly error = signal('');

  /** The last day the accrual reached, across every account. */
  readonly lastAccrued = signal<IsoDate | null>(null);

  /** The account whose detail sheet is open. */
  readonly openLine = signal<ProductLine | null>(null);
  private readonly tour = inject(TourService);
  /** The first account page ever opened says what it holds (22h). */
  private readonly yieldsTour = effect(() => {
    if (this.openLine() === null) return;
    setTimeout(() => { if (this.openLine() !== null && this.form() === 'none') this.tour.offer('yields'); }, 700);
  });
  private readonly allDays = signal<YieldDay[]>([]);
  /** The paydays corrected by hand for the open account. */
  private readonly paymentDates = signal<PaymentDate[]>([]);

  /**
   * Which products the yields are being read for, by id. Null is all of them.
   *
   * An account with four products showed four products' worth of days in one
   * list, which is not a list anyone can hold beside the bank's own app: the
   * bank pays each product apart and shows each one apart. Kept as a set so
   * "these two" is as easy to ask as "this one".
   */
  readonly chosenProducts = signal<ReadonlySet<number> | null>(null);
  readonly pickingProducts = signal(false);

  readonly openDays = computed(() => {
    const chosen = this.chosenProducts();
    return chosen === null
      ? this.allDays()
      : this.allDays().filter(day => chosen.has(day.product_id));
  });

  /** True while the lists are showing everything they could. */
  readonly allProductsChosen = computed(() => this.chosenProducts() === null);

  /** What the button says: "todos" or how many are picked. */
  readonly chosenProductsLabel = computed(() => {
    const chosen = this.chosenProducts();
    if (chosen === null) return this.i18n.t('products.products.all');

    const line = this.openLine();
    if (chosen.size === 1 && line) {
      const only = line.products.find(product => chosen.has(product.id));
      if (only) return only.name;
    }
    return this.i18n.t('products.products.some', { count: chosen.size });
  });

  isProductChosen(id: number): boolean {
    const chosen = this.chosenProducts();
    return chosen === null || chosen.has(id);
  }

  /**
   * Picks a product, or adds and removes one once some are picked.
   *
   * The first tap from "all" means THAT product, on its own. It used to mean
   * "all of them except this one" - the list started with everything ticked,
   * so tapping the product you wanted removed it and ticked the other two.
   * Jose read that as a bug and he was right to: nobody opens a filter to say
   * what they do not want to see.
   *
   * After that it behaves as a list: tapping another adds it, tapping a
   * ticked one takes it away, and taking the last one away goes back to all,
   * because nothing chosen answers no question.
   */
  toggleProduct(id: number): void {
    const line = this.openLine();
    if (!line) return;

    const chosen = this.chosenProducts();
    if (chosen === null) {
      this.chosenProducts.set(new Set([id]));
      return;
    }

    const next = new Set(chosen);
    if (!next.delete(id)) next.add(id);

    this.chosenProducts.set(
      next.size === 0 || next.size === line.products.length ? null : next);
  }

  chooseAllProducts(): void {
    this.chosenProducts.set(null);
  }

  /** Which form is showing inside the detail sheet. */
  readonly form = signal<'none' | 'day' | 'payment' | 'rate' | 'product' | 'bank'>('none');

  /** The monthly payment being corrected, and the day typed for it. */
  readonly openPayment = signal<Payment | null>(null);
  readonly paymentOn = signal<IsoDate>(today());

  /**
   * A payment of several days, checked against the bank (Jose, 2026-09-30):
   * what it paid and the day it paid it. A payment of one day opens the day.
   */
  openPaymentForm(payment: Payment): void {
    if (payment.payout === 'daily' && payment.day) { this.openDayForm(payment.day); return; }
    this.resetForm();
    this.openPayment.set(payment);
    this.amount.set(decimalOf(payment.netMinor));
    this.paymentOn.set(payment.on);
    this.paymentMethod.set('');
    this.form.set('payment');
    if (payment.payout === 'monthly') void this.readPaymentMethod(payment);
  }

  /** How this bank works the payment out, as learned from what was corrected (2026-12-01). */
  readonly paymentMethod = signal('');

  private async readPaymentMethod(payment: Payment): Promise<void> {
    const t = (key: string, params?: Record<string, string | number>) => this.i18n.t(key as never, params);
    const line = this.lines().find(one => one.products.some(product => product.id === payment.productId));
    const product = line?.products.find(one => one.id === payment.productId);
    if (!line || !product || product.kind === 'cdt') return;
    const learned = (await this.repos().yields.payMethods())[`${payment.productId}|${payment.component}`];
    if (!learned?.base) { this.paymentMethod.set(t('products.method.default')); return; }
    const parts = [
      t(learned.base === 'close' ? 'products.method.close' : 'products.method.open'),
      t('products.method.year', { days: learned.year ?? 365 }),
    ];
    if (learned.compound) parts.push(t('products.method.compound'));
    if (learned.round === 'period') parts.push(t('products.method.period'));
    const how = parts.length === 1 ? parts[0]
      : parts.slice(0, -1).join(', ') + t('products.method.and') + parts.at(-1);
    const periods = learned.periods ?? 1;
    const result = (learned.gap ?? 0) === 0
      ? t(periods === 1 ? 'products.method.exact.one' : 'products.method.exact', { count: periods })
      : t(periods === 1 ? 'products.method.gap.one' : 'products.method.gap', {
          count: periods, amount: this.money(learned.gap ?? 0, line.account.currency_code),
        });
    if (this.openPayment()?.key === payment.key) {
      this.paymentMethod.set(t('products.method.learned', { how }) + ' ' + result);
    }
  }

  /** What the bank paid can be typed once every day of the payment has happened. */
  paymentClosed(payment: Payment): boolean {
    return today() >= payment.dueOn;
  }

  async savePayment(): Promise<void> {
    const line = this.openLine();
    const payment = this.openPayment();
    if (!line || !payment) return;

    const on = this.paymentOn();
    if (!on || on < payment.dueOn) {
      this.error.set(this.i18n.t('products.payment.tooEarly', { date: this.longDate(payment.dueOn) }));
      return;
    }
    const closed = this.paymentClosed(payment);
    const minor = closed ? this.parsed() : null;
    if (closed && (minor === null || minor < 0)) {
      this.error.set(this.i18n.t('products.error.amount'));
      return;
    }

    this.saving.set(true);
    try {
      const { db, yields, tax } = this.repos();
      if (on !== payment.on) {
        await yields.movePayment(line.account.id, payment.productId, payment.component, payment.dueOn, payment.on, on);
      }
      if (minor !== null && minor !== payment.netMinor) {
        await yields.correctPayment(payment.productId, payment.component, on, minor);
      }
      // What lands on another day, or another figure, changes what every day
      // after it earns on: those days are worked out again.
      await yields.clearDays(line.account.id, on < payment.on ? on : payment.on);
      await accrueAndSettle(db, yields, tax, line.account.id, today());
      await yields.markAccrued(today(), { onlyIfKnown: true });
      this.database.dataChanged();
      this.form.set('none');
      await this.afterOwnChange(line.account.id);
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  /** Forgets both corrections: the payment goes back to the day and figure worked out. */
  async undoPayment(): Promise<void> {
    const line = this.openLine();
    const payment = this.openPayment();
    if (!line || !payment) return;

    this.saving.set(true);
    try {
      const { db, yields, tax } = this.repos();
      await yields.unlockPayment(payment.productId, payment.component, payment.on);
      if (payment.on !== payment.dueOn) {
        await yields.movePayment(line.account.id, payment.productId, payment.component, payment.dueOn, payment.on, payment.dueOn);
      }
      await yields.clearDays(line.account.id, payment.dueOn < payment.on ? payment.dueOn : payment.on);
      await accrueAndSettle(db, yields, tax, line.account.id, today());
      await yields.markAccrued(today(), { onlyIfKnown: true });
      this.database.dataChanged();
      this.form.set('none');
      await this.afterOwnChange(line.account.id);
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  readonly openDay = signal<YieldDay | null>(null);
  readonly amount = signal('');
  readonly note = signal('');
  readonly onDate = signal<IsoDate>(today());
  readonly categoryId = signal<number | null>(null);
  readonly incomeCategories = signal<CategoryRow[]>([]);
  readonly saving = signal(false);

  private readonly sheet = viewChild<IonContent>('sheet');
  readonly sheetAtTop = signal(true);
  private readonly sheetAtBottom = signal(true);

  readonly showSheetUp = computed(() => !this.sheetAtTop());
  readonly showSheetDown = computed(() => !this.sheetAtBottom());

  /**
   * Where the sheet is, read only when the answer changes.
   *
   * The 4px slack is for fractional device pixels: the bottom of a scroller
   * is rarely a whole number, and without it the "go down" button never quite
   * goes away.
   */
  private async measureSheet(): Promise<void> {
    const content = this.sheet();
    if (!content) return;

    const element = await content.getScrollElement();
    const top = element.scrollTop <= 4;
    const bottom = element.scrollTop + element.clientHeight >= element.scrollHeight - 4;

    if (top !== this.sheetAtTop()) this.sheetAtTop.set(top);
    if (bottom !== this.sheetAtBottom()) this.sheetAtBottom.set(bottom);
  }

  onSheetScroll(): void {
    void this.measureSheet();
  }

  /**
   * True while there are movement groups worth folding.
   *
   * "Los más grandes" is one flat list with no groups in it, and a section
   * that is closed has nothing on screen to fold.
   */
  readonly foldableGroups = computed(() =>
    this.showMovements() && this.movementsView() !== 'largest' && this.movementGroups().length > 1);

  /**
   * Folds them, and reads the sheet's position again: folding changes how
   * tall it is and no scroll event says so, which would leave a "go down"
   * button pointing at nothing.
   */
  foldAllGroups(): void {
    this.toggleAllGroups();
    setTimeout(() => void this.measureSheet(), 0);
  }

  async sheetToTop(): Promise<void> {
    await this.sheet()?.scrollToTop(300);
    await this.measureSheet();
  }

  async sheetToBottom(): Promise<void> {
    await this.sheet()?.scrollToBottom(300);
    await this.measureSheet();
  }


  /** The settings form, filled from the account being edited. */
  readonly withholds = signal(true);
  private editingEnabled = true;
  readonly rates = signal<YieldRate[]>([]);
  readonly editableProducts = signal<YieldProduct[]>([]);

  /** Whether the product being edited is the account's usual one. */
  readonly productIsDefault = signal(false);

  /**
   * The balance row on screen, when one is being corrected rather than added.
   *
   * Without it a changed date wrote a second balance beside the first, and the
   * first went on winning - so the field looked like it was ignoring what was
   * typed into it.
   */
  readonly editingBalanceId = signal<number | null>(null);

  /** The date that balance had before it was edited, to redo the days between. */
  readonly editingBalanceFrom = signal<string | null>(null);

  /** When that balance was typed: on its own day, what was recorded before it is inside it. */
  private readonly editingBalanceTypedAt = signal<string | null>(null);

  /**
   * What has moved through this product since the date in the form.
   *
   * Read for the date being typed, not for today. The breakdown used to show
   * the figure in the field against what the engine works out for today, and
   * those two answer different questions: with a balance dated tomorrow the
   * engine is still describing today, so "moved since that date" showed a
   * payment made the day before the date it claimed to be counting from.
   */
  readonly productMoved = signal(0);

  private async readProductMoved(): Promise<void> {
    const line = this.openLine();
    const product = this.editingProduct();
    if (!line || !product) { this.productMoved.set(0); return; }

    const { yields } = this.repos();
    // The stored figure's own day splits by when it was typed; a figure being
    // typed now has everything already recorded that day inside it.
    const typedAt = this.productFrom() === this.editingBalanceFrom()
      ? this.editingBalanceTypedAt() : new Date().toISOString();
    this.productMoved.set(await yields.movedInProductSince(
      line.account.id, product.id, this.productFrom(), product.id === line.products[0]?.id, typedAt));
  }

  /** The date field changed, so the figure under it has to follow. */
  async setProductFrom(date: string): Promise<void> {
    this.productFrom.set(date);
    await this.readProductMoved();
  }

  /** What kind of money an entry is, and where it landed. */
  /** The income or expense screen for a product's yields, while it is open. */

  /** Everything that has landed on the open account's products by hand. */
  /** The account's movements: collapsed until asked for, and read then. */
  readonly showMovements = signal(false);
  readonly movements = signal<ProductMovement[]>([]);
  /**
   * The order of the account's movements, kept on the device (Jose,
   * 2026-12-03): by date, newest or oldest first, grouped by day; or by
   * amount, largest or smallest first, as one list.
   */
  readonly movementsOrder = signal<MovementOrder>(readMovementsOrder());
  readonly showMovementsOrder = signal(false);
  readonly movementOrders: readonly { id: MovementOrder; label: string; hint: string; icon: string }[] = [
    { id: 'newest', label: 'ui.prodOrder.newest', hint: 'ui.prodOrder.newestHint', icon: 'calendar-outline' },
    { id: 'oldest', label: 'ui.prodOrder.oldest', hint: 'ui.prodOrder.oldestHint', icon: 'time-outline' },
    { id: 'largest', label: 'ui.prodOrder.largest', hint: 'ui.prodOrder.largestHint', icon: 'trending-down-outline' },
    { id: 'smallest', label: 'ui.prodOrder.smallest', hint: 'ui.prodOrder.smallestHint', icon: 'trending-up-outline' },
  ];
  readonly movementsOrderLabel = computed(() =>
    this.movementOrders.find(option => option.id === this.movementsOrder())?.label ?? 'ui.prodOrder.newest');
  chooseMovementsOrder(order: MovementOrder): void {
    this.movementsOrder.set(order);
    try { localStorage.setItem(MOVEMENTS_ORDER_KEY, order); } catch { /* private mode: kept for this visit */ }
    this.showMovementsOrder.set(false);
  }
  /** By date the list is grouped by day; by amount it is one list. */
  readonly movementsView = computed<'date' | 'category' | 'largest'>(() =>
    this.movementsOrder() === 'newest' || this.movementsOrder() === 'oldest' ? 'date' : 'largest');

  /** What is typed in the movements' search; blank shows every movement. */
  readonly movementsSearch = signal('');
  /** True while that search is typed into: the compose bar steps aside. */
  readonly searching = signal(false);
  private readonly movementsSearchRow = viewChild<ElementRef<HTMLElement>>('movementsSearchRow');

  /** The search up at the top of what the keyboard leaves, its results under it. */
  async startSearching(): Promise<void> {
    this.searching.set(true);
    const row = this.movementsSearchRow()?.nativeElement;
    const content = this.sheet();
    if (!row || !content) return;
    await new Promise(resolve => setTimeout(resolve, 300));
    const scroller = await content.getScrollElement();
    const top = row.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    await content.scrollToPoint(0, Math.max(top - 8, 0), 250);
  }

  /**
   * The keyboard going away ends the search however it went - Android's back
   * button closes it without taking the focus off the field.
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
  /** One product's movements only, or every product's when null. */
  /** A movement of the account being corrected on the movement screen. */
  readonly movementEdit = signal<EntryRequest | null>(null);

  private readonly router = inject(Router);
  private readonly filter = inject(FilterService);
  private readonly route = inject(ActivatedRoute);

  /**
   * An account asked for by whoever sent the app here - the summary screen's
   * piggy bank - as `?account=ID`. Its sheet opens once the accounts are
   * read, and the parameter is taken off the address so that coming back to
   * this screen later does not open it again.
   */
  private readonly wantedAccount = toSignal(
    this.route.queryParamMap.pipe(map(params => Number(params.get('account')) || null)),
    { initialValue: null },
  );

  private readonly openWanted = effect(() => {
    const wanted = this.wantedAccount();
    const lines = this.lines();
    if (wanted === null || lines.length === 0) return;
    untracked(() => {
      const line = lines.find(entry => entry.account.id === wanted);
      if (line) void this.open(line);
      void this.router.navigate([], { queryParams: {}, replaceUrl: true });
    });
  });
  /** Groups closed by hand; every group starts open, as on the summary. */
  readonly movementFold = new FirstOpen(() => this.movementGroups().map(group => group.key));
  /** The two lists under the movements, closed until asked for. */
  readonly showPayments = signal(false);
  readonly showDays = signal(false);
  /** A withdrawal left without its movement, being asked about. */
  readonly orphanWithdrawal = signal<{ id: number; on_date: IsoDate; amount_minor: number } | null>(null);

  /** Which stretch of time the movements cover, chosen the way the summary chooses it. */
  readonly movementsPeriod = signal<Period>(currentPeriod('month'));
  readonly periodKinds = PERIOD_KINDS;
  readonly showMovementsPeriodSheet = signal(false);
  readonly choosingMovementsRange = signal(false);

  /** Which end of the range the calendar is setting. One at a time. */
  readonly movementsRangeSide = signal<'from' | 'to'>('from');
  readonly movementsRangeStart = signal<string | null>(null);
  readonly movementsRangeEnd = signal<string | null>(null);
  /** Today, so a date picker opens somewhere useful; follows the clock with the app left open. */
  private readonly day = inject(TodayService);
  get todayDay(): IsoDate { return this.day.today(); }
  /** The date pickers' language, following the app's. */
  readonly dateLocale = computed(() => this.i18n.dateLocale());

  readonly movementsPeriodLabel = computed(() => {
    const label = periodLabel(this.movementsPeriod(), this.i18n.dateLocale(), this.i18n.t('period.all'));
    return label.charAt(0).toUpperCase() + label.slice(1);
  });
  readonly movementsAtNewest = computed(() => includesToday(this.movementsPeriod()));
  readonly movementsCanStep = computed(() => {
    const kind = this.movementsPeriod().kind;
    return kind !== 'all' && kind !== 'range';
  });

  readonly shownMovements = computed(() => {
    // The same products the yields are being read for. One question asked
    // once for the whole sheet: it was asked twice, in two different
    // controls, and the two could disagree about the same account.
    const chosen = this.chosenProducts();
    const { from, to } = this.movementsPeriod();

    // The search reads what each row says - its title and the line under it -
    // without accents or case, as the summary screen's does.
    const term = foldText(this.movementsSearch());
    const line = this.openLine();
    return this.movements().filter(movement =>
      (from === null || movement.on >= from)
      && (to === null || movement.on <= to)
      && (chosen === null || [...chosen].some(id => movementTouches(movement, id)))
      && (term === '' || line === null
        || foldText(`${this.movementTitle(line, movement)} ${this.movementDetail(line, movement)}`).includes(term)));
  });

  /** How many movements the period holds before any search: the search shows past ten (47q). */
  readonly movementCount = computed(() => {
    const { from, to } = this.movementsPeriod();
    return this.movements().filter(movement => (from === null || movement.on >= from) && (to === null || movement.on <= to)).length;
  });

  /** Grouped as asked: by day, by category, or one list from the largest down. */
  readonly movementGroups = computed(() => {
    const view = this.movementsView();
    const items = orderMovements(this.shownMovements(), this.movementsOrder());
    if (view === 'largest') {
      return [{
        key: 'all', title: '', totalMinor: 0, flow: 'moved' as const, icon: null, customIconId: null,
        items,
      }];
    }
    const groups = new Map<string, { key: string; title: string; totalMinor: number; items: ProductMovement[] }>();
    for (const movement of items) {
      const [key, title]: [string, string] = view === 'date'
        ? [movement.on, this.longDayText(movement.on)]
        : this.categoryOf(movement);
      const group = groups.get(key) ?? { key, title, totalMinor: 0, items: [] };
      group.items.push(movement);
      // A transfer between two products takes nothing out of the account.
      if (movement.type !== 'transfer') group.totalMinor += movement.amountMinor;
      groups.set(key, group);
    }
    const list = [...groups.values()].map(group => {
      const first = group.items[0];
      const categoryRow = view === 'category' && first.type === 'transaction' && first.transaction.transfer_id === null
        ? first.transaction : null;
      return {
        ...group,
        // The colour of the rule down the group, as on the summary.
        flow: (group.totalMinor > 0 ? 'in' : group.totalMinor < 0 ? 'out' : 'moved') as 'in' | 'out' | 'moved',
        icon: categoryRow?.category_icon ?? null,
        customIconId: categoryRow?.category_custom_icon_id ?? null,
        // Within a category, largest first; within a day, newest first.
        items: view === 'category'
          ? [...group.items].sort((a, b) => Math.abs(b.amountMinor) - Math.abs(a.amountMinor))
          : group.items,
      };
    });
    // By category, what took the most out comes first.
    return view === 'category' ? list.sort((a, b) => a.totalMinor - b.totalMinor) : list;
  });

  /** The product form. */
  readonly editingProduct = signal<YieldProduct | null>(null);
  readonly productName = signal('');
  /** The day this product starts earning. Nothing before it is worked out. */
  readonly productEarnsFrom = signal('');
  readonly productKind = signal<YieldProduct['kind']>('high_yield');

  /**
   * Where the product being edited was opened from: the account's own screen
   * or its settings. Leaving the product goes back there - it always went to
   * the settings, which read as being thrown somewhere else for someone who
   * had tapped the product straight from the account.
   */


  /** How a high-yield product is paid, as set on the product. */
  readonly productPayout = signal<'daily' | 'monthly'>('daily');
  readonly productMonths = signal('1');
  /** A new high-yield product's first rate, typed with it. */
  readonly productRate = signal('');

  /** A CDT's terms, as typed. Its amount is `productAmount`. */
  readonly cdtOpenedOn = signal<IsoDate>(today());
  readonly cdtTerm = signal('');
  readonly cdtRate = signal('');
  readonly cdtCategory = signal<number | null>(null);
  readonly cdtInto = signal<number | null>(null);
  /** The withholding rule in force, for the preview. */
  readonly cdtRule = signal<WithholdingRule | null>(null);

  /** The product being edited's own rate history, and its spending bonus if it has one. */
  readonly productBaseRates = computed(() => this.rates().filter(rate =>
    rate.product_id === this.editingProduct()?.id && rate.requires_monthly_spend_minor === null));
  readonly productBonusRates = computed(() => this.rates().filter(rate =>
    rate.product_id === this.editingProduct()?.id && rate.requires_monthly_spend_minor !== null));

  /** The products a CDT can mature into: any other that is not itself a CDT. */
  readonly cdtTargets = computed(() => this.editableProducts().filter(product =>
    product.id !== this.editingProduct()?.id && product.kind !== 'cdt'));
  readonly cdtTargetName = computed(() =>
    this.cdtTargets().find(product => product.id === this.cdtInto())?.name ?? '');

  /** What the CDT being typed will pay, or null until enough of it is typed. */
  readonly cdtPreviewNow = computed(() => {
    const capital = parseOrNull(this.productAmount());
    const term = Number(this.cdtTerm().trim());
    const opened = this.cdtOpenedOn();
    if (capital === null || capital <= 0 || !Number.isInteger(term) || term < 1 || !opened) return null;
    let rate: number;
    try {
      rate = parsePercentToScaled(this.cdtRate());
    } catch {
      return null;
    }
    return cdtPreview({
      capitalMinor: capital, annualRateScaled: rate, openedOn: opened, termMonths: term,
      rule: this.cdtRule(), withholds: this.productWithholds(),
    });
  });
  readonly productAmount = signal('');
  readonly productFrom = signal<IsoDate>(today());

  /** Removing the product being edited, once asked for: where its balance goes, and how much it is. */
  readonly confirmingProductDelete = signal(false);
  readonly productDeleteTo = signal<number | null>(null);
  readonly productDeleteHeld = signal(0);
  /** Which product becomes the usual one when the usual one is removed. */
  readonly productNewUsual = signal<number | null>(null);
  /** How many movements and earned days name the product being removed. */
  readonly productDeleteHistory = signal(0);

  /**
   * Where a new product's money comes from: out of another product, which is
   * nearly always the truth now that products exist, or typed in by hand, as
   * an adjustment. Out of another product it is recorded as a transfer, so
   * both balances and the history agree.
   */
  readonly productFunding = signal<'product' | 'manual'>('product');
  readonly productFundingFrom = signal<number | null>(null);

  /** Only a new product with money in it has anything to ask; a CDT always has. */
  readonly fundingAsked = computed(() =>
    !this.editingProduct() && (this.productKind() === 'cdt' || (parseOrNull(this.productAmount()) ?? 0) > 0));
  /** Whether the product being edited has its yield withheld at all. */
  readonly productWithholds = signal(true);
  /** Whether the product being edited counts towards the account's balance and net worth. */
  readonly productCounts = signal(true);
  /** Yields landed in the product being edited since its balance was stated. */
  readonly productYieldIn = signal(0);

  /** A new product earning nothing has no payday to ask about. */
  readonly productRateAboveZero = computed(() => {
    try {
      return parsePercentToScaled(this.productRate()) > 0;
    } catch {
      return false;
    }
  });

  /** The products a removed one can hand its balance to. */
  readonly otherProducts = computed(() =>
    this.editableProducts().filter(product => product.id !== this.editingProduct()?.id));

  /** The name of the product that receives it, for the confirmation. */
  readonly productDeleteTargetName = computed(() =>
    this.otherProducts().find(product => product.id === this.productDeleteTo())?.name ?? '');

  /** The rate form: a rate of the product being edited, or its spending bonus. */
  readonly rateIsBonus = signal(false);
  readonly rateUntil = signal<IsoDate | ''>('');

  /** Armed once, acted on twice: a destructive button should ask first. */
  readonly confirmingStop = signal(false);
  readonly editingRate = signal<YieldRate | null>(null);
  readonly ratePercent = signal('');
  readonly rateFrom = signal<IsoDate>(today());
  readonly rateSpend = signal('');
  /** Months of spending a bonus is judged on, and paid at the end of. */
  readonly rateMonths = signal('1');

  /**
   * The next three paydays of a product paid every so many months, as dates.
   *
   * Worked out by the same rule the engine pays by, from what is typed in the
   * form, so "every 3 months from July" reads as "30 sep, 31 dic, 31 mar"
   * instead of a sentence about how months are counted.
   */
  readonly paydayPreview = computed(() => {
    if (this.productPayout() !== 'monthly') return '';
    const months = Number(this.productMonths().trim());
    const from = this.productBaseRates().at(-1)?.valid_from ?? this.productFrom();
    if (!Number.isInteger(months) || months < 1 || !from) return '';

    const dates: string[] = [];
    let payday = paidOnFor('monthly', months, from, from > today() ? from : today());
    for (let count = 0; count < 3; count++) {
      dates.push(this.dayText(payday));
      payday = paidOnFor('monthly', months, from, addDays(payday, 1));
    }
    return this.i18n.t('products.payout.nextPaydays', { dates: dates.join(', ') });
  });

  /** Accounts that could be enrolled but are not. */
  readonly candidates = signal<AccountRow[]>([]);
  readonly picking = signal(false);

  /**
   * The peso total, and only the peso total.
   *
   * Dollars earned and pesos earned do not add up without choosing a rate,
   * and choosing one here would be inventing a figure. The foreign ones are
   * listed on their own instead — the same rule net worth follows.
   */
  readonly copTotalMinor = computed(() => this.ownCopLines()
    .reduce((sum, line) => sum + line.availableMinor, 0));

  /** What every peso account earned on the last day worked out. */
  readonly earnedLastDayMinor = computed(() => this.ownCopLines()
    .reduce((sum, line) => sum + line.lastDayMinor, 0));

  /**
   * The peso accounts in the person's own name: the only ones whose interest
   * is theirs. An account marked "Está a mi nombre" off (someone else's,
   * followed in the app) is still listed with what it earned, but its
   * interest never joins the person's totals - the same rule the tax side
   * follows (Jose, 2026-12-31: "lo que no tengo en cuenta son rendimientos").
   */
  readonly ownCopLines = computed(() => this.copLines().filter(line => line.account.is_mine !== 0));

  /**
   * What the peso accounts have earned so far this month - every day worked
   * out in it, net of withholding - for the line under the total (Jose,
   * 2026-10-02: one day's yield said little; the month so far says more).
   */
  readonly earnedThisMonthMinor = computed(() => this.ownCopLines()
    .reduce((sum, line) => sum + line.monthMinor, 0));

  /** "octubre", for that line. */
  readonly thisMonthName = computed(() => new Date(`${today().slice(0, 7)}-15T12:00:00`)
    .toLocaleDateString(this.i18n.dateLocale(), { month: 'long' }));

  readonly copLines = computed(() =>
    this.lines().filter(line => line.account.currency_code === 'COP'));

  readonly foreignLines = computed(() =>
    this.lines().filter(line => line.account.currency_code !== 'COP'));

  /** Days the withholding could not be worked out, across every account. */
  readonly unknownWithholdingDays = computed(() =>
    this.lines().reduce((sum, line) => sum + line.earned.daysWithUnknownWithholding, 0));

  /**
   * Re-entrancy guard. A plain field and not a signal, on purpose.
   *
   * The effect below reads whatever signals the synchronous start of
   * `refresh()` touches, and `refresh()` also writes them — so a signal here
   * made the effect depend on a value it sets, and the screen recomputed
   * forever with "calculating" on it. A plain boolean is invisible to the
   * reactive graph, which is exactly what a guard should be.
   */
  private busy = false;

  ngOnDestroy(): void {
    this.leaveOnNavigation.unsubscribe();
    this.compose.handler = null;
    this.compose.context.set(null);
    void this.keyboardClosed?.remove();
  }

  constructor() {
    this.listenForKeyboard();
    // A message belongs to the form it was raised on. Leaving that form - or
    // the account, or opening an entry screen - clears it; an error from the
    // product form used to stay on every screen visited after it.
    effect(() => {
      this.form();
      this.openLine();
      untracked(() => this.error.set(''));
    });

    effect(() => {
      // Read the two things that should re-run this, and nothing else.
      const version = this.database.dataVersion();
      const ready = this.database.status() === 'ready';

      // Everything inside runs outside the tracking context: refresh() writes
      // signals, and any of them read on its way in would become a dependency
      // of this effect and start it again as soon as it finished.
      untracked(() => {
        // A change this screen made itself has already been taken care of, on
        // the one account it touched. Reading the other twelve again is what
        // made moving money between two products take seconds on the phone.
        if (ready && version !== this.selfVersion) void this.refresh();
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Reading
  // ---------------------------------------------------------------------------

  private repos() {
    const db = this.database.driver;
    return {
      db,
      accounts: new AccountsRepository(db),
      categories: new CategoriesRepository(db),
      transactions: new TransactionsRepository(db),
      transfers: new TransfersRepository(db),
      yields: new YieldsRepository(db),
      tax: new TaxParametersRepository(db),
    };
  }

  /**
   * Brings every account up to today and then reads the result.
   *
   * One call, because the two halves are never wanted apart: a screen showing
   * yesterday's total is a screen showing a wrong total.
   */
  async refresh(): Promise<void> {
    // A refresh asked for while one is running is not dropped: it waits, and
    // one more runs afterwards. Dropping it is what left a deleted movement's
    // product showing the old balance - the movement screen announced the
    // change, which started a refresh, and the reopen that followed returned
    // at once and read the figures from before the delete.
    if (this.refreshing) {
      this.refreshAgain = true;
      return this.refreshing;
    }
    this.refreshing = (async () => {
      do {
        this.refreshAgain = false;
        await this.refreshOnce();
      } while (this.refreshAgain);
    })().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  /**
   * The data version this screen wrote itself.
   *
   * Its own edits already refresh the account they touched, so the effect
   * watching the database has nothing to do about them - and what it would do
   * is read every other account for no reason.
   *
   * Null until this screen has read anything, and that is the point: the
   * database's version starts at 0 too, so a plain 0 here matched it and the
   * screen skipped its very first load. Opening the products before anything
   * else had written to the database showed nothing at all, and only the
   * refresh button brought it back. Null is never equal to a number.
   */
  private selfVersion: number | null = null;

  private refreshing: Promise<void> | null = null;
  private refreshAgain = false;

  private async refreshOnce(): Promise<void> {
    this.working.set(true);
    this.error.set('');
    try {
      const { db, yields, tax } = this.repos();

      // Only when something it depends on has changed, and only for the
      // accounts it changed in. Opening this screen worked five years of
      // yields out again every time, and later every account again after any
      // movement at all - a coffee on the credit card included.
      // With one account's page open - or about to open, from the piggy bank
      // or a row of Cuentas - only that account is worked out. The others
      // wait until the list itself is back on screen (`backToList`).
      const stale = await yields.staleAccounts(today());
      const focus = this.openLine()?.account.id ?? this.wantedAccount();
      const work = focus === null ? stale : stale.filter(id => id === focus);
      this.othersWaiting = focus !== null && stale.some(id => id !== focus);
      if (work.length > 0) {
        await accrueAllAndSettle(db, yields, tax, today(), progress => this.report('busy.yields', progress), work);
        await yields.markAccrued(today(), focus === null ? {} : { only: work });
      }
      await this.report('busy.reading');
      await this.load();
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.working.set(false);
      this.busyState.set(null);
    }
  }

  /** Recomputes from scratch, for after a rate or an opening figure changed. */
  async recalculate(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.working.set(true);
    this.error.set('');
    try {
      const { db, yields, tax } = this.repos();
      for (const entry of await yields.accounts()) {
        await yields.clearDays(entry.account_id);
      }
      await accrueAllAndSettle(db, yields, tax, today(), progress => this.report('busy.yields', progress));
      await yields.markAccrued(today());
      await this.report('busy.reading');
      await this.load();
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.working.set(false);
      this.busyState.set(null);
      this.busy = false;
    }
  }

  /**
   * Says how far along it is, and hands the screen back long enough to draw
   * it. Without the pause the bar would appear only once the work had
   * finished, which is the one moment it is of no use.
   */
  private async report(label: string, progress?: Progress): Promise<void> {
    const percent = progress && progress.total > 0
      ? Math.min(100, Math.round((progress.done / progress.total) * 100))
      : null;
    this.busyState.set({
      label: this.i18n.t(label as never),
      detail: progress && progress.total > 0
        ? this.i18n.t('busy.steps', { done: progress.done, total: progress.total })
        : '',
      percent,
    });
    await new Promise(resolve => setTimeout(resolve));
  }

  /**
   * Rebuilds one account's line, in place.
   *
   * Everything on this screen was read again whenever anything changed - all
   * thirteen accounts, two hundred and forty-five questions - because moving
   * money between two products of ONE account is a change like any other as
   * far as a screen watching the database can tell. It is not: the other
   * twelve are exactly as they were, and asking after them is what made a
   * transfer between products take seconds to show on the phone.
   */
  private async refreshOne(accountId: number): Promise<void> {
    const { accounts, yields } = this.repos();

    const entry = (await yields.accounts()).find(row => row.account_id === accountId);
    const balance = await accounts.balance(accountId);
    if (!entry || !balance) { await this.refresh(); return; }

    const [line] = await this.linesFor(
      [entry],
      new Map([[accountId, balance.account]]),
      new Map([[accountId, balance.balance_minor]]),
      new Map([[accountId, await yields.products(accountId)]]),
      new Map([[accountId, await yields.earned(accountId)]]),
    );
    if (!line) { await this.refresh(); return; }

    this.lines.update(lines => lines
      .map(row => (row.account.id === accountId ? line.line : row))
      .sort((a, b) => b.availableMinor - a.availableMinor));
    const last = line.last;
    if (last && (this.lastAccrued() === null || last > this.lastAccrued()!)) this.lastAccrued.set(last);

    // The sheet is showing this account: it shows the line just rebuilt.
    if (this.openLine()?.account.id === accountId) await this.open(line.line);
  }

  /**
   * The lines of the given accounts, each with the last day it worked out.
   *
   * One implementation for opening the screen, which draws every account,
   * and for rebuilding the one account just changed. The questions are asked
   * for all the accounts at once: on a phone each one crosses into the native
   * side, and thirteen accounts asking fourteen questions each is what this
   * screen spent its time on.
   */
  private async linesFor(
    enrolled: readonly YieldAccount[],
    accountOf: ReadonlyMap<number, AccountRow>,
    balanceOf: ReadonlyMap<number, number>,
    productsOf: ReadonlyMap<number, YieldProduct[]>,
    earnedOf: ReadonlyMap<number, EarnedBalance>,
  ): Promise<{ line: ProductLine; last: IsoDate | null }[]> {
    const { db, yields, tax } = this.repos();
    const shown = enrolled.filter(entry => accountOf.has(entry.account_id));
    const ids = shown.map(entry => entry.account_id);
    const productsOfShown = new Map(ids.map(id => [id, productsOf.get(id) ?? []]));

    const lastDays = await yields.lastDaysOf(ids, today());
    const monthOf = await yields.earnedBetween(ids, `${today().slice(0, 7)}-01`, today());
    const landedOf = await yields.landedByProducts(today(), productsOfShown);
    const heldOf = await new AccrualEngine(db, yields, tax).heldByProducts(today(), productsOfShown);

    const out: { line: ProductLine; last: IsoDate | null }[] = [];
    for (const entry of shown) {
      const id = entry.account_id;
      const products = productsOfShown.get(id)!;
      // What was actually handed over that day. A product paid at the end of
      // the month earns every day too, but nothing of it arrives until then.
      const { last, bands, daysOfLast, paidThatDay } = lastDays.get(id)!;
      const landed = landedOf.get(id)!;
      const held = heldOf.get(id)!;
      // Every movement counts on both sides - the products' balances and the
      // account's - so the difference is only what the products hold beyond it.
      const productsMinor = products.reduce(
        (sum, product) => sum + (held.get(product.id) ?? 0) + (landed.total.get(product.id) ?? 0), 0);
      const accountMinor = balanceOf.get(id) ?? 0;

      out.push({
        last,
        line: {
          account: accountOf.get(id)!,
          earned: earnedOf.get(id) ?? await yields.earned(id),
          rate: bands[0] ?? null,
          enabled: entry.enabled !== 0,
          products,
          lastDayMinor: paidThatDay.reduce((sum, day) => sum + netOf(day), 0),
          monthMinor: monthOf.get(id) ?? 0,
          // One figure per PRODUCT, not per row. A day of an account with two
          // rate components is two rows carrying the same base, and adding
          // them showed Uala earning on twice what it holds.
          earnsOnMinor: [...new Map(daysOfLast.map(day => [day.product_id, day])).values()]
            .reduce((sum, day) => sum + day.balance_minor, 0),
          heldByProduct: held,
          earnsNextMinor: productsMinor,
          availableMinor: productsMinor - accountMinor,
          openingOn: entry.opening_on,
          landedByProduct: landed.total,
          paidYieldByProduct: landed.yields,
        },
      });
    }
    return out;
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    try {
      const { db, accounts, categories, yields } = this.repos();
      const enrolled = await yields.accounts();
      const all = await accounts.list({ includeArchived: true });
      const byId = new Map(all.map(account => [account.id, account]));

      // Asked once for every account rather than once per account: on a
      // phone each question crosses into the native side, and thirteen
      // accounts asking ten questions each is what made this screen slow.
      const earned = await yields.earnedAll();
      const balances = new Map((await accounts.balances({ includeArchived: true }))
        .map(entry => [entry.account.id, entry.balance_minor]));
      const productsOf = new Map<number, YieldProduct[]>();
      for (const product of await yields.allProducts()) {
        productsOf.set(product.account_id, [...(productsOf.get(product.account_id) ?? []), product]);
      }

      const built = await this.linesFor(enrolled, byId, balances, productsOf, earned);
      const lines = built.map(entry => entry.line);
      let newest: IsoDate | null = null;
      for (const { last } of built) {
        if (last && (newest === null || last > newest)) newest = last;
      }

      lines.sort((a, b) => b.availableMinor - a.availableMinor);
      this.lines.set(lines);
      this.lastAccrued.set(newest);
      this.incomeCategories.set(await categories.list({ kind: 'income' }));
      this.allCategories.set(await categories.list());
      // The kinds a product's own movement can be, which the user keeps.
      this.productKinds.set(await new ProductKindsRepository(db).list({ includeArchived: true }));
      await this.customIcons.load();

      // What could still be added. An archived account is history and is
      // never offered; anything else can be added, deliberately, by name.
      const enrolledIds = new Set(enrolled.map(entry => entry.account_id));
      this.candidates.set(all.filter(account =>
        account.archived === 0 && !enrolledIds.has(account.id)));
    } finally {
      this.loading.set(false);
    }
  }

  /**
   * What the bank actually hands over, which is not the same as what the app
   * works out day by day.
   *
   * A daily component pays every day, so a day IS a payment. A monthly one
   * works out a figure every day and pays the lot at the end of the month,
   * so a month is one payment and the days inside it are only how it got
   * there. Showing the daily figures as though they were payments is what
   * made a monthly account look like it had already been paid in the middle
   * of September.
   *
   * This is the list to hold beside the bank app: same date, same rate, same
   * figure - or a difference worth chasing.
   */
  readonly payments = computed(() => {
    const out = new Map<string, Payment>();

    const todayIso = today();
    // A payment moved by hand is found by the day it was made.
    const moved = new Map(this.paymentDates()
      .map(row => [`${row.product_id}|${row.component}|${row.paid_on}`, row.due_on]));

    for (const day of this.openDays()) {
      const monthly = day.payout === 'monthly';
      // The day it is handed over, as written when the day was worked out.
      // Older days fall back to the rule they were computed under.
      const on = day.paid_on ?? (monthly ? endOfMonth(day.on_date) : day.on_date);
      // Per product: the bank pays each one apart, and its app is read product
      // by product. Adding them up gave a figure no screen of the bank shows.
      const key = `${day.product_id}|${day.component}|${on}`;

      const payment = out.get(key) ?? {
        key, productId: day.product_id, component: day.component, payout: day.payout, on,
        netMinor: 0, withheldMinor: 0, pending: monthly && on > todayIso, days: 0, day: null,
        lastOn: day.on_date, rateScaled: day.annual_rate_scaled, balanceMinor: day.balance_minor,
        dueOn: moved.get(`${day.product_id}|${day.component}|${on}`) ?? on, corrected: false,
      };
      if (day.locked === 1) payment.corrected = true;
      payment.netMinor += netOf(day);
      payment.withheldMinor += day.withholding_minor;
      payment.days += 1;
      // Only where it is the whole payment: correcting one day of thirty
      // would leave the other twenty-nine saying something else.
      payment.day = payment.days === 1 ? day : null;
      // The rate and balance of the last day it covers, as the day list shows them.
      if (day.on_date >= payment.lastOn) {
        payment.lastOn = day.on_date;
        payment.rateScaled = day.annual_rate_scaled;
        payment.balanceMinor = day.balance_minor;
      }
      out.set(key, payment);
    }

    return [...out.values()].sort((a, b) => b.on.localeCompare(a.on) || a.productId - b.productId);
  });

  /**
   * True when this account hands every yield over the same day it earns it.
   *
   * Then "what the bank paid" and "how it was worked out" are the same list
   * written twice - same date, same rate, same figure - and two sections that
   * always agree are two chances to wonder which one to believe. The day list
   * only has something of its own to say when a payment gathers several days
   * into one, which is what a monthly rate does.
   */
  readonly paysEveryDay = computed(() => {
    const all = this.payments();
    return all.length > 0 && all.every(payment => payment.payout === 'daily' && payment.days === 1);
  });

  /** Payments grouped by month, so a year of daily ones stays readable. */
  readonly paymentsByMonth = computed(() => {
    const months = new Map<string, {
      key: string; payments: Payment[]; netMinor: number; withheldMinor: number;
    }>();

    for (const payment of this.payments()) {
      // A monthly payment belongs to the month it was earned in, not the one
      // it lands in: October's interest, paid on 1 November, is October's
      // (Jose, 2026-10-29: "Noviembre · lo que va del mes" read as wrong).
      const key = (payment.payout === 'monthly' ? payment.lastOn : payment.on).slice(0, 7);
      const month = months.get(key) ?? { key, payments: [], netMinor: 0, withheldMinor: 0 };
      month.payments.push(payment);
      month.netMinor += payment.netMinor;
      month.withheldMinor += payment.withheldMinor;
      months.set(key, month);
    }
    return [...months.values()];
  });

  /**
   * Intereses (47c): each month, one row per DATE with what every product
   * paid that day together. A row of one payment opens it as before; a row
   * of several opens the day with each product (47d).
   */
  readonly interestMonths = computed(() => this.paymentsByMonth().map(month => {
    const dates = new Map<IsoDate, Payment[]>();
    for (const payment of month.payments) {
      const list = dates.get(payment.on) ?? [];
      list.push(payment);
      dates.set(payment.on, list);
    }
    return {
      ...month,
      pending: month.payments.every(payment => payment.pending),
      dates: [...dates.entries()].map(([on, payments]) => ({
        on, payments,
        netMinor: payments.reduce((sum, payment) => sum + payment.netMinor, 0),
        pending: payments.every(payment => payment.pending),
      })),
    };
  }));

  /**
   * The card on top of Intereses, said as parts that add up (Jose,
   * 2026-10-29: "Rendido 907.498" next to 5.483.292 made no sense). What the
   * products hold beyond the account's balance is the total; of it, what the
   * app worked out and was already paid, and the rest - what the products
   * held when the app began following the account and what was typed by hand.
   */
  interestParts(line: ProductLine): { paidByApp: number; byHand: number; cashedOut: number; rest: number } {
    const e = line.earned;
    const paidByApp = Math.max(0, e.accrued_minor - e.pendingMinor);
    const byHand = e.adjusted_minor;
    const cashedOut = Math.abs(e.withdrawn_minor);
    // Whatever is left so the parts always add up to the total: what the
    // products held when the app began, and anything else that moved in them.
    const rest = line.availableMinor - paidByApp - byHand + cashedOut;
    return { paidByApp, byHand, cashedOut, rest: Math.abs(rest) < 100 ? 0 : rest };
  }

  /**
   * Every time interest of this account was moved into its balance, newest
   * first (Jose, 2026-12-11: the total alone did not say when or how much).
   * Read when the sheet of what the interest is made of opens.
   */
  readonly cashedOutList = signal<{ id: number; on: IsoDate; minor: number; note: string | null; transactionId: number | null }[]>([]);

  async openParts(line: ProductLine): Promise<void> {
    this.cashedOutList.set([]);
    this.partsOpen.set(true);
    const rows = await new YieldsRepository(this.database.driver).withdrawals(line.account.id);
    this.cashedOutList.set(rows
      .map(row => ({ id: row.id, on: row.on_date, minor: row.amount_minor, note: row.note, transactionId: row.transaction_id }))
      .reverse());
  }

  /** A cash-in of the list opened in the one movement form, to correct or delete it. */
  async openCashedOut(row: { transactionId: number | null }): Promise<void> {
    if (row.transactionId === null) return;
    const found = await new TransactionsRepository(this.database.driver).findById(row.transactionId);
    if (!found) return;
    this.partsOpen.set(false);
    this.movementEdit.set({ kind: 'income', editing: found });
  }

  /**
   * "Pasar intereses a mi saldo" (Jose, 2026-12-11: the way existed only as
   * an answer of "¿Qué cambia?" in an income, and nobody found it). The one
   * movement form, on this account, answered "Pasar al saldo", with every
   * peso waiting written - the person may lower it to move a part - and the
   * category the last cash-in of this account used.
   */
  async cashInterest(line: ProductLine): Promise<void> {
    this.partsOpen.set(false);
    const last = await this.database.driver.query<{ category_id: number | null }>(
      `SELECT t.category_id FROM product_cashouts c JOIN transactions t ON t.id = c.transaction_id
       WHERE c.account_id = ? AND t.category_id IS NOT NULL ORDER BY c.on_date DESC, c.id DESC LIMIT 1`,
      [line.account.id]);
    this.movementEdit.set({
      kind: 'income',
      preferredAccountId: line.account.id,
      start: {
        amountMinor: Math.max(0, line.availableMinor), onDate: today(), note: '',
        categoryId: last[0]?.category_id ?? null, scope: 'netWorth',
      },
    });
  }

  signed(minor: number, currency: string): string {
    return `${minor < 0 ? '−' : '+'}${this.money(Math.abs(minor), currency)}`;
  }

  /** What one date of Intereses says under it: the product, or how many. */
  payDayLine(line: ProductLine, payments: readonly Payment[]): string {
    const products = new Set(payments.map(payment => payment.productId));
    if (products.size === 1) {
      const one = payments[0];
      const kind = this.kindOf(line, one.productId, one.component, one.rateScaled, one.lastOn);
      return `${this.productLabel(line, one.productId)} · ${kind.text}`;
    }
    return this.i18n.t('ui.int.between', { count: products.size });
  }

  openPayDate(payments: Payment[], on: IsoDate): void {
    if (payments.length === 1) { this.openPaymentForm(payments[0]); return; }
    this.openPayDay.set({ on, payments });
  }

  /** From the day of several products to one of them, to correct it against the bank. */
  correctFromDay(payment: Payment): void {
    this.openPayDay.set(null);
    setTimeout(() => this.openPaymentForm(payment), 250);
  }

  productsIn(payments: readonly Payment[]): number {
    return new Set(payments.map(payment => payment.productId)).size;
  }

  sumNet(payments: readonly Payment[]): number {
    return payments.reduce((sum, payment) => sum + payment.netMinor, 0);
  }

  /** This month's withholding of the account on show, said once under the figure. */
  readonly monthWithheld = computed(() => {
    const month = today().slice(0, 7);
    return this.allDays().filter(day => day.on_date.startsWith(month))
      .reduce((sum, day) => sum + day.withholding_minor, 0);
  });

  /** "Arriba" once the page has left its top, never arrows over figures (47j). */
  async toTopOfSheet(): Promise<void> {
    await this.sheet()?.scrollToTop(300);
  }

  /** The page's menu, then where it leads. */
  async fromPageMenu(line: ProductLine, what: 'report' | 'summary' | 'recalc' | 'stop' | 'resume'): Promise<void> {
    this.pageMenu.set(false);
    if (what === 'report') await this.openYieldsReport(line.account.id);
    else if (what === 'summary') await this.goToSummary(line);
    else if (what === 'recalc') await this.recalculate();
    else if (what === 'stop') await this.stopAccruing();
    else await this.resumeAccruing();
  }

  // ---- What the bank's statement says a month paid (Jose, 2026-12-30) -------
  //
  // One place for it, in the account's own list of payments: under each month
  // the app worked out, and as months of their own for the ones before, which
  // the app only estimates. The figure is the month's gross and withholding as
  // the statement has them, and it is what the yields summary and the
  // income-tax simulator use for that month (`core/yields/bank-months.ts`).

  /** The open account's months typed from the statement. */
  readonly bankFigures = signal<BankMonth[]>([]);

  bankFigureOf(month: string): BankMonth | null {
    return this.bankFigures().find(one => one.month === month) ?? null;
  }

  /** Whether a month can take the statement's figure: only once it is over. */
  bankMonthOpen(month: string): boolean {
    return monthIsOver(month, today());
  }

  /**
   * The months of the tax year before the first one the app worked out, which
   * it only estimates, newest first. The tax year is today's, or last year's
   * in January, when the year to declare has just closed.
   */
  readonly estimatedMonths = computed<string[]>(() => {
    const line = this.openLine();
    if (!line) return [];
    const now = today();
    const year = Number(now.slice(0, 4)) - (now.slice(5, 7) === '01' ? 1 : 0);
    const worked = this.allDays().map(day => day.on_date.slice(0, 7)).sort()[0] ?? null;
    const opened = line.account.opened_on?.slice(0, 7) ?? null;
    const out: string[] = [];
    for (let number = 12; number >= 1; number -= 1) {
      const month = `${year}-${String(number).padStart(2, '0')}`;
      if (!monthIsOver(month, now)) continue;
      if (worked !== null && month >= worked) continue;
      if (opened !== null && month < opened) continue;
      out.push(month);
    }
    return out;
  });

  /** What a month's row says of the statement: its figure, or that there is none yet. */
  bankLine(month: string, estimated: boolean): string {
    const figure = this.bankFigureOf(month);
    const currency = this.openLine()?.account.currency_code ?? 'COP';
    if (figure) {
      return this.i18n.t('products.bank.line', {
        gross: this.money(figure.gross_minor, currency), withheld: this.money(figure.withholding_minor, currency),
      });
    }
    return this.i18n.t(estimated ? 'products.bank.none.estimated' : 'products.bank.none');
  }

  readonly bankMonth = signal<string | null>(null);
  readonly bankGross = signal('');
  readonly bankWithheld = signal('');

  openBankForm(month: string): void {
    const figure = this.bankFigureOf(month);
    this.error.set('');
    this.bankMonth.set(month);
    this.bankGross.set(figure ? decimalOf(figure.gross_minor) : '');
    this.bankWithheld.set(figure && figure.withholding_minor > 0 ? decimalOf(figure.withholding_minor) : '');
    this.form.set('bank');
  }

  private typedMinor(raw: string): number | null {
    const text = raw.trim();
    if (text.length === 0) return null;
    try { return parseTypedAmountToMinor(text); } catch { return null; }
  }

  async saveBankMonth(): Promise<void> {
    const line = this.openLine();
    const month = this.bankMonth();
    if (!line || !month) return;
    const gross = this.typedMinor(this.bankGross());
    const withheld = this.typedMinor(this.bankWithheld()) ?? 0;
    if (gross === null) { this.error.set(this.i18n.t('products.bank.needGross')); return; }
    if (withheld > gross) { this.error.set(this.i18n.t('products.bank.tooMuch')); return; }
    await setBankMonth(this.database.driver, { account_id: line.account.id, month, gross_minor: gross, withholding_minor: withheld }, today());
    await this.afterBankChange(line, 'products.bank.saved', month);
  }

  async clearBankFigure(): Promise<void> {
    const line = this.openLine();
    const month = this.bankMonth();
    if (!line || !month) return;
    await clearBankMonth(this.database.driver, line.account.id, month);
    await this.afterBankChange(line, 'products.bank.cleared', month);
  }

  private async afterBankChange(line: ProductLine, said: 'products.bank.saved' | 'products.bank.cleared', month: string): Promise<void> {
    this.bankFigures.set(await bankMonths(this.database.driver, [line.account.id]));
    this.form.set('none');
    this.toast.say(this.i18n.t(said, { month: this.monthText(month) }));
    // Nothing on this screen reads the figure but these rows; the summary and
    // the simulator read it when they open.
    this.selfVersion = this.database.dataVersion() + 1;
    this.database.dataChanged();
  }

  /** Months of the working-out that the user has opened. */
  /** The months of payments: only the newest open (Jose, 2026-09-28). */
  readonly paymentFold = new FirstOpen(() => this.paymentsByMonth().map(month => month.key));

  isWorkingOpen(key: string): boolean {
    return this.paymentFold.isOpen(key);
  }

  toggleWorking(key: string): void {
    setTimeout(() => void this.measureSheet(), 0);
    this.paymentFold.toggle(key);
  }

  readonly allPaymentMonthsClosed = computed(() => this.paymentFold.allClosed());

  /** Opens every month of the payments, or closes every one. */
  togglePaymentMonths(): void {
    this.paymentFold.toggleAll();
    setTimeout(() => void this.measureSheet(), 0);
  }

  readonly allDayMonthsClosed = computed(() => this.dayFold.allClosed());

  /** Opens every month of the day list, or closes every one. */
  toggleDayMonths(): void {
    this.dayFold.toggleAll();
    setTimeout(() => void this.measureSheet(), 0);
  }

  /** The months of the day list: only the newest open (Jose, 2026-09-28). */
  readonly dayFold = new FirstOpen(() => this.daysByMonth().map(month => month.key));

  /**
   * The days gathered by month, newest first.
   *
   * A year of an account with two products is seven hundred rows, and they
   * are all the same shape. Nobody scrolls that. The month is the unit a
   * bank statement uses and the unit a monthly payer is paid in, so it is
   * the one worth opening.
   */
  readonly daysByMonth = computed(() => {
    const months = new Map<string, {
      key: string; days: YieldDay[]; netMinor: number; withheldMinor: number; dayCount: number;
    }>();

    for (const day of this.openDays()) {
      const key = day.on_date.slice(0, 7);
      const month = months.get(key) ?? { key, days: [], netMinor: 0, withheldMinor: 0, dayCount: 0 };
      month.days.push(day);
      month.netMinor += netOf(day);
      month.withheldMinor += day.withholding_minor;
      months.set(key, month);
    }

    // Days, not rows. One day of an account with two rate components is two
    // rows, and the header said "2 days" for a single Wednesday.
    for (const month of months.values()) {
      month.dayCount = new Set(month.days.map(day => day.on_date)).size;
    }
    return [...months.values()];
  });

  isMonthOpen(key: string): boolean {
    return this.dayFold.isOpen(key);
  }

  toggleMonth(key: string): void {
    setTimeout(() => void this.measureSheet(), 0);
    this.dayFold.toggle(key);
  }


  /** `2026-09` as a month someone reads, in their own language. */
  monthText(key: string): string {
    const [year, month] = key.split('-').map(Number);
    const text = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(
      this.i18n.language() === 'en' ? 'en-GB' : 'es-CO',
      { month: 'long', year: 'numeric', timeZone: 'UTC' }).replace(' de ', ' ');
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  /** The product a day belongs to, for a list that mixes several. */
  productNameOf(line: ProductLine, day: YieldDay): string {
    return line.products.find(product => product.id === day.product_id)?.name ?? '';
  }

  // ---------------------------------------------------------------------------
  // The detail sheet
  // ---------------------------------------------------------------------------

  async open(line: ProductLine): Promise<void> {
    const sameAccount = this.openLine()?.account.id === line.account.id;
    this.openLine.set(line);
    this.form.set('none');
    this.resetForm();
    if (!sameAccount) {
      // Another account: its movements start collapsed, every product shown.
      this.pageTab.set('products');
      this.showMovements.set(false);
      // The ids belong to the account that was open. Carried into another
      // account they match nothing, and every list comes up empty for good -
      // which is what Jose hit: "ya no vuelve a mostrar más movimientos".
      this.chosenProducts.set(null);
      this.movementsPeriod.set(currentPeriod('month'));
      this.movementsRangeStart.set(null);
      this.movementsRangeEnd.set(null);
      this.movementsSearch.set('');
      this.movements.set([]);
      this.movementFold.reset();
      this.showPayments.set(false);
      this.showDays.set(false);

      /*
       * Everything else a section remembers about the account that was open.
       *
       * Jose found this one: he opened "what the bank had already paid",
       * closed that account, opened another, and the section was still open
       * showing the first account's figure. Anything below belongs to the
       * account it was opened on - which month was expanded, which day, what
       * was half-confirmed - and none of it means anything in the next one.
       */
      this.paymentFold.reset();
      this.dayFold.reset();
      this.confirmingStop.set(false);
      this.confirmingZeroDay.set(false);
      this.openDay.set(null);
      this.error.set('');
    }
    // The products list says each product's rate, so the rates are read here
    // too, not only when the settings open.
    this.rates.set(await this.repos().yields.rateHistory(line.account.id));
    const { yields } = this.repos();
    // Newest first: the day someone came here to check is almost always a
    // recent one, and the list can run to thousands.
    const days = (await yields.days(line.account.id)).reverse();
    this.paymentDates.set(await yields.paymentDates(line.account.id));
    this.bankFigures.set(await bankMonths(this.database.driver, [line.account.id]));
    this.allDays.set(days);
    // The month someone came here to look at is almost always this one.
    // Closed, both of them. They opened on their latest month, which is fine
    // for one month and not for the two years these lists will hold: the
    // months are the index, and an index that is already open is a wall.
    this.dayFold.reset();
    this.paymentFold.reset();
    // Open already, as after a correction: read again, so it shows the change.
    if (this.showMovements()) await this.loadMovements(line);
  }

  /** The account list of the sheet's title: every account on this screen, each with its products. */
  readonly pickingAccount = signal(false);
  readonly accountsWithProducts = computed(() => this.lines().map(line => line.account));
  readonly canSwitchAccount = computed(() => this.lines().length > 1 && this.form() === 'none');

  /** Another account's sheet, in place: the same as closing this one and opening that. */
  async switchAccount(account: AccountRow): Promise<void> {
    this.pickingAccount.set(false);
    const line = this.lines().find(one => one.account.id === account.id);
    if (!line || line.account.id === this.openLine()?.account.id) return;
    await this.open(line);
    if (this.othersWaiting) await this.bringUp(line.account.id);
    await this.sheet()?.scrollToTop(0);
  }

  /**
   * True while some account other than the open one still has days to work
   * out: the page of one account brought only that one up to date.
   */
  private othersWaiting = false;

  /** Back from an account's page to the list, which shows every account. */
  backToList(): void {
    this.closeDetail();
    if (this.othersWaiting) void this.refresh();
  }

  /** The account whose page is now open, brought up to date if it was waiting. */
  private async bringUp(accountId: number): Promise<void> {
    const { db, yields, tax } = this.repos();
    if (!(await yields.staleAccounts(today())).includes(accountId)) return;
    this.working.set(true);
    try {
      await accrueAllAndSettle(db, yields, tax, today(), progress => this.report('busy.yields', progress), [accountId]);
      await yields.markAccrued(today(), { only: [accountId] });
      await this.refreshOne(accountId);
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.working.set(false);
      this.busyState.set(null);
    }
  }

  closeDetail(): void {
    this.openLine.set(null);
    this.allDays.set([]);
    this.openDay.set(null);
    this.form.set('none');
  }

  /**
   * One step back rather than all the way out.
   *
   * Back from a rate is the product it belongs to; back from a product is
   * wherever the product was opened from. Closing outright is the X's job, and
   * conflating the two is how someone loses a form they were filling in.
   */
  async back(): Promise<void> {
    const where = this.form();
    if (where === 'rate') {
      await this.openProduct(this.editingProduct());
    } else if (where === 'product') {
      await this.closeProduct();
    } else {
      this.form.set('none');
    }
  }

  /** Leaves a product without saving, back to the account it belongs to. */
  async closeProduct(): Promise<void> {
    this.form.set('none');
  }

  /** After a product was saved or removed: its account read again, and shown. */
  private async returnFromProduct(line: ProductLine): Promise<void> {
    await this.afterOwnChange(line.account.id);
    this.form.set('none');
  }

  /** Opens the income or expense screen for the yields of the account on screen. */
  openEntry(line: ProductLine, kind: 'income' | 'expense'): void {
    // The one movement form, on this account and its usual product (Jose,
    // 2026-10-08: one form for everything, opened as the screen asks).
    this.movementEdit.set({ kind, preferredAccountId: line.account.id });
  }

  /**
   * The yields summary: of one account from its sheet, of every account that
   * earns from the list. The account goes into the app's one filter, as it
   * does for the movements summary, and the report reads it from there.
   */
  async openYieldsReport(accountId: number | null): Promise<void> {
    this.filter.selectAccount(accountId);
    if (this.openLine() !== null) {
      this.closeDetail();
      await new Promise(resolve => setTimeout(resolve, 350));
    }
    await this.router.navigate(['/report'], { queryParams: { of: 'yields' } });
  }

  /**
   * To the summary screen, on this account. Asked for by Jose on 2026-09-24:
   * from an account's yields to its movements is one tap, not closing the
   * sheet, opening the menu and choosing the account again.
   */
  async goToSummary(line: ProductLine): Promise<void> {
    this.filter.selectAccount(line.account.id);
    this.closeDetail();
    await new Promise(resolve => setTimeout(resolve, 350));
    await this.router.navigateByUrl('/movements');
  }

  /**
   * One account changed, by something this screen did: only that account is
   * read again, and the effect watching the database is told to stand down.
   */
  private async afterOwnChange(accountId: number): Promise<void> {
    this.selfVersion = this.database.dataVersion();
    await this.refreshOne(accountId);
  }

  /**
   * Opens the form for moving money from one product to another.
   *
   * Emptying an alcancia into the savings account, opening a CDT with part of
   * it: the bank calls these withdrawals and top-ups, and from the account's
   * point of view nothing happens at all - the same money is still there. So
   * it is written as a transfer whose two legs are in the same account and
   * differ only in the product, which sums to zero and leaves the balance
   * untouched while moving what each product earns on.
   */
  /** Opens the transfer screen, between two products of the account on screen. */
  openMove(line: ProductLine): void {
    if (line.products.length < 2) return;
    // Both ends on this account: the form starts on the route its money
    // usually takes between its products.
    this.movementEdit.set({ kind: 'transfer', route: { from: line.account.id, to: line.account.id } });
  }

  /**
   * Moving money to another account, from the account it is leaving.
   *
   * The movement screen's own transfer form, opened on this account, so the
   * one thing that varies is already answered. The two kinds of move sit
   * beside each other because they are the same act at two scales: between
   * this account's products, and between accounts.
   */
  openTransfer(line: ProductLine): void {
    // From this account, to wherever it usually sends money.
    this.movementEdit.set({ kind: 'transfer', preferredAccountId: line.account.id, preferredSide: 'from' });
  }

  /** Opens one day so it can be checked against a statement and corrected. */
  openDayForm(day: YieldDay): void {
    this.resetForm();
    this.openDay.set(day);
    this.amount.set(decimalOf(day.actual_net_minor ?? day.net_minor));
    this.form.set('day');
  }

  /**
   * Reads the account's own figures again - its rates, its products, whether
   * it is still earning - for the sheet that shows them.
   *
   * This was a screen of its own, "Ajustes de la cuenta", which by the end
   * showed only figures the account's sheet already showed and products that
   * are edited from it. Jose, 2026-09-16: there is nothing left in it.
   */
  async readAccount(): Promise<void> {
    const line = this.openLine();
    if (!line) return;

    const { yields } = this.repos();
    const entry = await yields.account(line.account.id);
    this.editingEnabled = entry?.enabled !== 0;
    this.rates.set(await yields.rateHistory(line.account.id));
    this.editableProducts.set(await yields.products(line.account.id));
  }

  async stopAccruing(): Promise<void> {
    const line = this.openLine();
    if (!line) return;

    // Two taps, not one. Stopping an account is easy to hit by accident and
    // silent when it happens: the figures simply stop moving.
    if (!this.confirmingStop()) { this.confirmingStop.set(true); return; }
    this.confirmingStop.set(false);

    this.saving.set(true);
    try {
      const { yields } = this.repos();
      await yields.setEnabled(line.account.id, false);
      await this.afterOwnChange(line.account.id);
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  /** Starts an account up again, from where it left off. */
  async resumeAccruing(): Promise<void> {
    const line = this.openLine();
    if (!line) return;

    this.saving.set(true);
    try {
      const { yields } = this.repos();
      await yields.setEnabled(line.account.id, true);
      await this.afterOwnChange(line.account.id);
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  /**
   * Opens one product to be named, given a balance, or removed.
   *
   * The name is free text on purpose: every bank calls these something
   * different - alcancias, bolsillos, metas, espacios - and inventing one
   * word for all of them would only be right for one bank.
   */
  /** One product is free (rule 21): an account that earns brings its first. */
  async startEnrol(): Promise<void> {
    if (await this.pro.allow('products')) this.picking.set(true);
  }

  async newProduct(): Promise<void> {
    if (await this.pro.allow('products')) await this.openProduct(null);
  }

  async openProduct(product: YieldProduct | null): Promise<void> {
    const line = this.openLine();
    if (!line) return;
    const { yields, tax } = this.repos();

    // Coming back from one of its rates keeps the origin the product had.

    const fromRate = this.form() === 'rate';
    this.editingProduct.set(product);
    this.confirmingProductDelete.set(false);
    if (!fromRate) {
      this.kindChosen.set(product !== null);
      this.openSteps.set(new Set());
      this.newBonusOn.set(false);
      this.newBonusPercent.set('');
      this.newBonusSpend.set('');
      this.newBonusMonths.set('1');
      this.newRateFrom.set('');
      this.newRateUntil.set('');
      this.newBonusFrom.set('');
      this.newBonusUntil.set('');
    }
    this.error.set('');

    // The account's products and rates, fresh. Only the settings screen used
    // to load them, so a product opened straight from the account's list never
    // showed its delete button - the form believed the account had no other
    // product.
    this.editableProducts.set(await yields.products(line.account.id));
    this.rates.set(await yields.rateHistory(line.account.id));
    this.withholds.set((await yields.account(line.account.id))?.withholding !== 0);
    // A new product starts with the account's answer; an existing one has its own.
    this.productWithholds.set(product ? product.withholding === 1 : this.withholds());
    this.productCounts.set(product ? product.include_in_net_worth !== 0 : true);

    this.productName.set(product?.name ?? '');
    this.productEarnsFrom.set(product?.earns_from || today());
    this.productKind.set(product?.kind ?? 'high_yield');
    this.productPayout.set(product?.payout ?? 'daily');
    this.productMonths.set(String(product?.payout_months ?? 1));
    // Empty until typed: a new product asks for its rate (0 is a rate too).
    this.productRate.set('');
    // A brand new product is not the usual one unless the account has none.
    this.productIsDefault.set(product
      ? product.is_default === 1
      : line.products.every(other => other.is_default !== 1));

    // A CDT's terms. It matures into the usual product unless it was told
    // otherwise, and its yield is recorded under the first income category
    // until another is chosen.
    const targets = this.cdtTargets();
    this.cdtOpenedOn.set(product?.opened_on ?? today());
    this.cdtTerm.set(product?.term_months ? String(product.term_months) : '');
    const cdtRate = product?.kind === 'cdt' ? this.rates().find(rate => rate.product_id === product.id) : undefined;
    this.cdtRate.set(cdtRate ? scaledPercentToString(cdtRate.annual_rate_scaled) : '');
    this.cdtCategory.set(product?.income_category_id ?? this.incomeCategories()[0]?.id ?? null);
    this.cdtInto.set(product?.matures_into_product_id
      ?? (targets.find(target => target.is_default === 1) ?? targets[0])?.id ?? null);
    this.cdtRule.set(await tax.withholdingRule(today()));

    if (product) {
      const history = await yields.productBalances(product.id);

      // The last balance recorded, whatever date it carries - NOT the last one
      // in force today.
      //
      // Filtering to today is what the engine does, and it is right there: a
      // balance dated next week does not describe this week. It is wrong here.
      // An editor has to show what is stored, and this one hid anything dated
      // ahead - so setting a date in the future saved correctly, showed the
      // previous balance on reopening, and read exactly like a form that
      // ignores what is typed into it.
      const current = history.at(-1);
      // A product that followed the account balance has no figure of its own
      // yet: it starts from what it holds today, so saving keeps its balance.
      // A CDT's amount is its capital: the figure stated plus the transfer that
      // funded it, which is how its balance reads the day it opens.
      const funding = product.kind === 'cdt' && product.opened_on && product.term_months
        ? await yields.cdtFunding(product.id, product.opened_on, cdtMaturity(product.opened_on, product.term_months))
        : 0;
      this.productAmount.set(decimalOf(current ? current.amount_minor + funding : Math.max(0, this.heldIn(line, product.id))));
      this.productFrom.set(current?.valid_from ?? today());
      this.editingBalanceId.set(current?.id ?? null);
      this.editingBalanceFrom.set(current?.valid_from ?? null);
      this.editingBalanceTypedAt.set(current?.created_at ?? null);
      await this.readProductMoved();
      this.productYieldIn.set(
        (await yields.landedByProduct(line.account.id, today())).total.get(product?.id ?? -1) ?? 0);
    } else {
      // Empty until typed: a balance of zero is said, never assumed (38f).
      this.productAmount.set('');
      this.productFunding.set('product');
      this.productFundingFrom.set((line.products.find(other => other.is_default === 1) ?? line.products[0])?.id ?? null);
      this.productFrom.set(today());
      this.editingBalanceId.set(null);
      this.editingBalanceFrom.set(null);
      this.productMoved.set(0);
      this.productYieldIn.set(0);
    }
    this.form.set('product');
  }

  /**
   * Saves a product: a high-yield one with its balance and how it is paid, or
   * a CDT with its terms.
   *
   * A high-yield product's figure is what the bank says it holds today, which
   * already includes every yield the bank has paid into it. That is why it
   * replaces the base rather than adding to it.
   */
  async saveProduct(): Promise<void> {
    const line = this.openLine();
    if (!line) return;

    const name = this.productName().trim();
    if (name.length === 0) {
      this.error.set(this.i18n.t('products.error.name'));
      return;
    }
    if (this.productKind() === 'cdt') {
      await this.saveCdt(line, name);
      return;
    }

    // Every product holds the balance the person types in; income, expenses
    // and transfers keep it square from there.
    const amount = parseOrNull(this.productAmount());
    if (amount === null || amount < 0) {
      this.error.set(this.i18n.t('products.error.amount'));
      return;
    }

    const payout = this.productPayout();
    const months = payout === 'monthly' ? Number(this.productMonths().trim()) : 1;
    if (!Number.isInteger(months) || months < 1) {
      this.error.set(this.i18n.t('products.error.months'));
      return;
    }

    // A new product with money in it says where that money came from.
    const funded = !this.editingProduct() && amount > 0 && this.productFunding() === 'product';
    if (funded && this.productFundingFrom() === null) {
      this.error.set(this.i18n.t('products.error.fundingFrom'));
      return;
    }

    // A new product can be given its first rate in the same form.
    let firstRate: number | null = null;
    if (!this.editingProduct() && this.productRate().trim().length > 0) {
      try {
        firstRate = parsePercentToScaled(this.productRate());
      } catch {
        this.error.set(this.i18n.t('products.error.rate'));
        return;
      }
    }

    // An end before its start would be a rate that never applies.
    if (!this.editingProduct()
      && ((this.newRateUntil() && this.newRateUntil() < this.newRateStart())
        || (this.newBonusOn() && this.newBonusUntil() && this.newBonusUntil() < this.newBonusStart()))) {
      this.error.set(this.i18n.t('products.error.rateUntil'));
      return;
    }

    this.saving.set(true);
    try {
      const { db, yields, tax } = this.repos();
      await db.transaction(async () => {
        const existing = this.editingProduct();
        const id = existing
          ? existing.id
          : await yields.addProduct({
              account_id: line.account.id,
              name,
              source: 'manual',
              kind: 'high_yield',
              sort_order: line.products.length,
              payout,
              payout_months: months,
              earns_from: this.productEarnsFrom() || this.productFrom(),
            });

        if (existing) {
          await yields.renameProduct(id, name);
          // A product that used to follow the account balance holds what was
          // typed from now on.
          await yields.setProductSource(id, 'manual');

          // Moving the day it starts earning changes which days exist at all,
          // so its account is worked out again from the beginning. Days
          // corrected by hand are left alone, as everywhere else.
          const moved = this.productEarnsFrom();
          if (moved && moved !== existing.earns_from) {
            await yields.setProductEarnsFrom(id, moved);
            await yields.clearDays(line.account.id, '0000-01-01');
          }
        }
        await yields.setProductPayout(id, payout, months);
        if ((existing?.withholding ?? -1) !== (this.productWithholds() ? 1 : 0)) {
          await yields.setProductWithholding(id, this.productWithholds());
          // Every day it earned is withheld differently now.
          if (existing) await yields.clearDays(line.account.id);
        }
        // A rate of zero is no rate: nothing is recorded for it.
        if (firstRate !== null && firstRate > 0) {
          await yields.setRate({
            account_id: line.account.id, product_id: id, component: 'base',
            payout, payout_months: months, valid_from: this.newRateStart(), valid_to: this.newRateUntil() || null,
            annual_rate_scaled: firstRate,
          });
        }
        // A spending bonus typed with a new product (38e): a second line of
        // its rate, judged on each period's spending and paid at its end.
        const bonusRate = percentOrNull(this.newBonusPercent());
        const bonusSpend = parseOrNull(this.newBonusSpend().trim());
        const bonusMonths = Number(this.newBonusMonths().trim());
        if (!existing && this.newBonusOn() && bonusRate !== null && bonusRate > 0 && bonusSpend !== null && bonusSpend > 0) {
          await yields.setRate({
            account_id: line.account.id, product_id: id, component: this.i18n.t('products.rate.bonusName'),
            payout: 'monthly', payout_months: bonusMonths, valid_from: this.newBonusStart(), valid_to: this.newBonusUntil() || null,
            annual_rate_scaled: bonusRate, requires_monthly_spend_minor: bonusSpend, fallback_annual_rate_scaled: null,
          });
        }

        // Correcting the balance on screen, or recording a new one. The first
        // moves the row that is being looked at, date included; the second
        // adds one, which is what a balance read on a later day is.
        const balanceId = this.editingBalanceId();
        if (balanceId !== null) {
          await yields.moveProductBalance(balanceId, {
            valid_from: this.productFrom(), amount_minor: amount,
          });
        } else if (funded) {
          await this.fundFromProduct(line, id, this.productFundingFrom()!, this.productFrom(), amount, name);
        } else {
          await yields.setProductBalance({
            product_id: id, valid_from: this.productFrom(), amount_minor: amount,
          });
        }

        // Unticking is not a way to leave an account without one: every
        // account needs somewhere for money to land.
        if (this.productIsDefault()) {
          await yields.setDefaultProduct(line.account.id, id);
        }
        await this.saveNetWorthSwitch(yields, existing, id);

        // Every product of the account is worked out again from that date: a
        // figure moving between products changes what the others earn on too.
        //
        // From the EARLIER of the two dates when one is being moved. Moving a
        // balance forward leaves the days between the old date and the new one
        // standing on a figure that no longer applies to them.
        const wasFrom = this.editingBalanceFrom();
        let redoFrom = wasFrom !== null && wasFrom < this.productFrom()
          ? wasFrom : this.productFrom();

        // Being paid differently changes every day the product has earned, so
        // those days are worked out again from its first rate - or from the day
        // the account started, if it has none.
        if (existing && (existing.payout !== payout || existing.payout_months !== months)) {
          const first = this.productBaseRates()[0]?.valid_from
            ?? (await yields.account(line.account.id))?.opening_on;
          if (first && first < redoFrom) redoFrom = first;
        }
        await yields.clearDays(line.account.id, redoFrom);
      });

      await accrueAndSettle(db, yields, tax, line.account.id, today());
      // Only this account changed and it has just been worked out, so opening
      // the screen afterwards has nothing left to do.
      await yields.markAccrued(today(), { onlyIfKnown: true });
      // The summary and the accounts screen show the account without what is set aside.
      this.database.dataChanged();
      await this.returnFromProduct(line);
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  /**
   * Records whether the product counts towards net worth, when that changed.
   * The usual product always does, whatever the switch said.
   */
  private async saveNetWorthSwitch(yields: YieldsRepository, existing: YieldProduct | null, id: number): Promise<void> {
    const counts = this.productIsDefault() || existing?.is_default === 1 || this.productCounts();
    if ((existing?.include_in_net_worth ?? 1) !== (counts ? 1 : 0)) {
      await yields.setProductNetWorth(id, counts);
    }
  }

  /**
   * Saves a CDT: its amount from the day it opened, its one rate, and its terms.
   *
   * A CDT holds one figure at one rate for its whole term, so saving it again
   * replaces both rather than adding a history. It is worked out again from the
   * day it opened - or the day it used to open, if that was earlier - and, if
   * that day has already come, it matures and closes straight away.
   */
  private async saveCdt(line: ProductLine, name: string): Promise<void> {
    const capital = parseOrNull(this.productAmount());
    if (capital === null || capital <= 0) {
      this.error.set(this.i18n.t('products.error.amount'));
      return;
    }
    const term = Number(this.cdtTerm().trim());
    if (!Number.isInteger(term) || term < 1) {
      this.error.set(this.i18n.t('products.error.months'));
      return;
    }
    let rate: number;
    try {
      rate = parsePercentToScaled(this.cdtRate());
    } catch {
      this.error.set(this.i18n.t('products.error.rate'));
      return;
    }
    const category = this.cdtCategory();
    if (category === null) {
      this.error.set(this.i18n.t('products.error.category'));
      return;
    }
    const opened = this.cdtOpenedOn();
    const into = this.cdtInto();
    const funded = !this.editingProduct() && this.productFunding() === 'product';
    if (funded && this.productFundingFrom() === null) {
      this.error.set(this.i18n.t('products.error.fundingFrom'));
      return;
    }

    this.saving.set(true);
    try {
      const { db, yields, tax } = this.repos();
      const existing = this.editingProduct();
      await db.transaction(async () => {
        const id = existing
          ? existing.id
          : await yields.addProduct({
              account_id: line.account.id,
              name,
              source: 'manual',
              kind: 'cdt',
              sort_order: line.products.length,
              payout: 'monthly',
              payout_months: term,
              opened_on: opened,
              term_months: term,
              matures_into_product_id: into,
              income_category_id: category,
            });

        if (existing) {
          await yields.renameProduct(id, name);
          await yields.setCdtTerms(id, {
            opened_on: opened, term_months: term, matures_into_product_id: into, income_category_id: category,
          });
          for (const old of this.rates().filter(candidate => candidate.product_id === id)) {
            await yields.removeRate(old.id);
          }
        }

        if (funded) {
          await this.fundFromProduct(line, id, this.productFundingFrom()!, opened, capital, name);
        } else {
          // Minus the transfer that funded it, if one did: that money is already in.
          await yields.setCdtCapital(id, {
            opened_on: opened, matures_on: cdtMaturity(opened, term), capital_minor: capital,
          });
        }
        await yields.setProductWithholding(id, this.productWithholds());
        await this.saveNetWorthSwitch(yields, existing, id);
        await yields.setRate({
          account_id: line.account.id, product_id: id, component: 'base',
          payout: 'monthly', payout_months: term, valid_from: opened, annual_rate_scaled: rate,
        });

        const redoFrom = existing?.opened_on && existing.opened_on < opened ? existing.opened_on : opened;
        await yields.clearDays(line.account.id, redoFrom);
      });

      await accrueAndSettle(db, yields, tax, line.account.id, today());
      // Only this account changed and it has just been worked out, so opening
      // the screen afterwards has nothing left to do.
      await yields.markAccrued(today(), { onlyIfKnown: true });
      this.database.dataChanged();
      await this.returnFromProduct(line);
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  /**
   * Asks before removing a product, and where its balance should go.
   *
   * It used to remove it on the first tap, taking every day it earned with it.
   * The usual product is chosen by default - it is where unassigned money
   * already lands - unless the one being removed is the usual one, and then
   * the first of the others.
   */
  async startDeleteProduct(): Promise<void> {
    const line = this.openLine();
    const product = this.editingProduct();
    if (!line || !product) return;

    if (line.products.length <= 1) {
      this.error.set(this.i18n.t('products.error.lastProduct'));
      return;
    }

    const others = this.otherProducts();
    const usual = others.find(other => other.is_default === 1) ?? others[0];
    this.productDeleteTo.set(usual?.id ?? null);
    this.productNewUsual.set(usual?.id ?? null);

    const { db, yields, tax } = this.repos();
    const held = await new AccrualEngine(db, yields, tax).heldByProduct(line.account.id, today());
    const landed = await yields.landedByProduct(line.account.id, today());
    // The balance as the product shows it: that is what has to go somewhere.
    this.productDeleteHeld.set((held.get(product.id) ?? 0) + (landed.total.get(product.id) ?? 0));
    this.productDeleteHistory.set(await yields.productHistoryCount(product.id));
    this.confirmingProductDelete.set(true);
  }

  /**
   * Opens a new product with money out of another one.
   *
   * The new product starts empty the day before, and a transfer carries the
   * money in on the day itself: a balance counts movements from the day after
   * it is stated when working out what a day earns, so this is what makes the
   * money earn from its first day - and the other product's balance goes down
   * by the same, with the transfer in both products' history.
   */
  private async fundFromProduct(
    line: ProductLine, productId: number, fromId: number, on: IsoDate, amount: number, name: string,
  ): Promise<void> {
    const { yields, transfers } = this.repos();
    await yields.setProductBalance({ product_id: productId, valid_from: addDays(on, -1), amount_minor: 0 });
    await transfers.create({
      occurred_on: on,
      description: this.i18n.t('products.product.fundedNote', { name }),
      from: { account_id: line.account.id, product_id: fromId, amount_minor: amount },
      to: { account_id: line.account.id, product_id: productId, amount_minor: amount },
    });
  }

  /** Set while a removal was started from the settings list, not the product's form. */
  private deletingFromList = false;

  /** Removal straight from the settings list, asking the same question. */
  async deleteFromList(product: YieldProduct): Promise<void> {
    await this.openProduct(product);
    this.deletingFromList = true;
    await this.startDeleteProduct();
    if (!this.confirmingProductDelete()) this.deletingFromList = false;
  }

  /** The question closed. Cancelled after starting from the list, it goes back to the list. */
  productDeleteClosed(): void {
    this.confirmingProductDelete.set(false);
    if (!this.deletingFromList) return;
    this.deletingFromList = false;
    if (this.form() === 'product') void this.closeProduct();
  }

  /** Removes the product, handing its balance, movements and earnings to the one chosen. */
  async deleteProduct(): Promise<void> {
    const line = this.openLine();
    const product = this.editingProduct();
    const into = this.productDeleteTo();
    if (!line || !product || into === null) return;

    this.saving.set(true);
    try {
      const { db, yields, tax } = this.repos();
      await removeProductInto(db, yields, tax, line.account.id, product.id, into, today(),
        this.i18n.t('products.product.removedNote', { name: product.name }));
      // Removing the usual product needs a new one: the one chosen, which is
      // not necessarily where the balance went.
      const usual = this.productNewUsual();
      if (product.is_default === 1 && usual !== null && usual !== into) {
        await yields.setDefaultProduct(line.account.id, usual);
      }
      // Done, not cancelled: the screen it returns to is decided below.
      this.deletingFromList = false;
      this.confirmingProductDelete.set(false);
      this.database.dataChanged();
      // The whole account again, not just the settings: the products' figures
      // on screen were read before the balance moved, and reopening only the
      // settings left the destination showing its old balance until a refresh.
      await this.returnFromProduct(line);
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  /**
   * Opens a rate of the product being edited: one to correct, a new one from a
   * date, or - with `bonus` - a spending bonus.
   *
   * A rate belongs to its product and has no name to type. The product's own
   * rates are one line, one after another in time; a spending bonus is a second
   * line beside it, judged on each month and paid at its end.
   */
  startRateForm(rate: YieldRate | null = null, bonus = false): void {
    this.error.set('');
    this.editingRate.set(rate);
    this.rateIsBonus.set(rate ? rate.requires_monthly_spend_minor !== null : bonus);
    this.rateUntil.set(rate?.valid_to ?? '');
    this.ratePercent.set(rate ? scaledPercentToString(rate.annual_rate_scaled) : '');
    this.rateFrom.set(rate?.valid_from ?? today());
    this.rateSpend.set(rate?.requires_monthly_spend_minor ? decimalOf(rate.requires_monthly_spend_minor) : '');
    this.rateMonths.set(String(rate?.payout_months ?? 1));
    this.form.set('rate');
  }

  /**
   * Records a rate of the product being edited. A change is a new row from a date.
   *
   * Editing the old one would rewrite what was true last month, and the days
   * already computed under it would stop being explainable. The rate in force
   * on a day is the most recent row on or before it, so a rate dated in the
   * future simply waits its turn - which is how Plata's drop to 9% on
   * 2026-11-09 was recorded two months early.
   */
  async saveRate(): Promise<void> {
    const line = this.openLine();
    const product = this.editingProduct();
    if (!line || !product) return;

    const bonus = this.rateIsBonus();
    let scaled: number;
    try {
      scaled = parsePercentToScaled(this.ratePercent());
    } catch {
      this.error.set(this.i18n.t('products.error.rate'));
      return;
    }

    const spend = bonus ? parseOrNull(this.rateSpend().trim()) : null;
    if (bonus && (spend === null || spend <= 0)) {
      this.error.set(this.i18n.t('products.error.amount'));
      return;
    }
    const bonusMonths = Number(this.rateMonths().trim());
    if (bonus && (!Number.isInteger(bonusMonths) || bonusMonths < 1)) {
      this.error.set(this.i18n.t('products.error.months'));
      return;
    }
    if (this.rateUntil() && this.rateUntil() < this.rateFrom()) {
      this.error.set(this.i18n.t('products.error.rateUntil'));
      return;
    }

    // Which line of the product this rate belongs to. Names already on record
    // are kept, because the days of yield are filed under them.
    const existing = this.editingRate();
    const component = existing?.component
      ?? (bonus
        ? this.productBonusRates()[0]?.component ?? this.i18n.t('products.rate.bonusName')
        : this.productBaseRates()[0]?.component ?? 'base');

    this.saving.set(true);
    try {
      const { db, yields, tax } = this.repos();
      await db.transaction(async () => {
        if (existing) await yields.removeRate(existing.id);
        await yields.setRate({
          account_id: line.account.id,
          product_id: product.id,
          component,
          // A bonus is judged on the spending of its period and paid at its
          // end, or not at all; the product's own rate is paid the way the
          // product is.
          payout: bonus ? 'monthly' : product.payout,
          payout_months: bonus ? bonusMonths : product.payout_months,
          valid_from: this.rateFrom(),
          valid_to: this.rateUntil() || null,
          annual_rate_scaled: scaled,
          requires_monthly_spend_minor: spend,
          fallback_annual_rate_scaled: null,
        });
        // From the earliest day either version of the rate touches. Moving
        // a rate backwards has to redo the days it now covers as well.
        const redoFrom = existing && existing.valid_from < this.rateFrom()
          ? existing.valid_from : this.rateFrom();
        await yields.clearDays(line.account.id, redoFrom);
      });

      await accrueAndSettle(db, yields, tax, line.account.id, today());
      // Only this account changed and it has just been worked out, so opening
      // the screen afterwards has nothing left to do.
      await yields.markAccrued(today(), { onlyIfKnown: true });
      await this.backToProduct(line, product.id);
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  async removeRate(rate: YieldRate): Promise<void> {
    const line = this.openLine();
    if (!line) return;

    this.saving.set(true);
    try {
      const { db, yields, tax } = this.repos();
      await db.transaction(async () => {
        await yields.removeRate(rate.id);
        await yields.clearDays(line.account.id, rate.valid_from);
      });
      await accrueAndSettle(db, yields, tax, line.account.id, today());
      // Only this account changed and it has just been worked out, so opening
      // the screen afterwards has nothing left to do.
      await yields.markAccrued(today(), { onlyIfKnown: true });
      this.database.dataChanged();
      if (rate.product_id !== null) await this.backToProduct(line, rate.product_id);
      else await this.afterOwnChange(line.account.id);
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  /** Back to a product's form, with the account and its figures read again. */
  private async backToProduct(line: ProductLine, productId: number): Promise<void> {
    await this.afterOwnChange(line.account.id);
    await this.readAccount();
    const product = this.editableProducts().find(candidate => candidate.id === productId);
    if (product) await this.openProduct(product);
  }

  /**
   * One line about a product, for the settings list: the rate it earns and how
   * it is paid, or the day a CDT matures.
   */
  productSummary(product: YieldProduct): string {
    if (product.kind === 'cdt') {
      return product.opened_on && product.term_months
        ? this.i18n.t('products.product.cdtMatures', {
            date: this.longDayText(cdtMaturity(product.opened_on, product.term_months)),
          })
        : this.i18n.t('products.product.kind.cdt');
    }

    const current = this.rates().filter(rate =>
      rate.product_id === product.id && rate.requires_monthly_spend_minor === null
      && this.rateStatus(rate) === 'current').at(-1);
    // With no rate there is nothing paid, so no payday to mention.
    if (!current || current.annual_rate_scaled <= 0) return this.i18n.t('products.product.noRate');
    const rate = this.rateText(current.annual_rate_scaled);
    const paid = product.payout === 'daily' ? this.i18n.t('products.payout.daily')
      : product.payout_months === 1 ? this.i18n.t('products.payout.monthly')
      : this.i18n.t('products.payout.everyMonths', { count: product.payout_months });
    return `${rate} · ${paid}`;
  }

  /** How a rate is paid, in words: every day, every month, or every so many months. */
  payoutText(rate: YieldRate): string {
    if (rate.payout === 'daily') return this.i18n.t('products.payout.daily');
    const months = rate.payout_months ?? 1;
    return months === 1
      ? this.i18n.t('products.payout.monthly')
      : this.i18n.t('products.payout.everyMonths', { count: months });
  }

  /** Adds an account to the module, with nothing accrued and no rate yet. */
  async enrol(account: AccountRow): Promise<void> {
    this.saving.set(true);
    try {
      const { db, yields, tax } = this.repos();
      await yields.enrol({
        account_id: account.id,
        default_product_name: this.i18n.t('products.product.defaultName'),
        opening_on: today(),
        withholding: account.currency_code === 'COP',
        // Most banks pay monthly. Claiming daily would credit interest on
        // money the bank has not handed over.
        payout: 'monthly',
      });

      // Every product holds a balance the person states. The one an account
      // starts with begins at what the account holds today, to be corrected
      // against the bank - not as a product that follows the account.
      const [first] = await yields.products(account.id);
      if (first && first.source === 'ledger') {
        const held = (await new AccrualEngine(db, yields, tax).heldByProduct(account.id, today())).get(first.id) ?? 0;
        await db.transaction(async () => {
          await yields.setProductSource(first.id, 'manual');
          await yields.setProductBalance({ product_id: first.id, valid_from: today(), amount_minor: Math.max(0, held) });
        });
      }
      this.picking.set(false);
      this.database.dataChanged();

      // Straight into the new account's settings, where its products are
      // added: an account just started has only the one it began with.
      await this.refresh();
      const fresh = this.lines().find(row => row.account.id === account.id);
      if (fresh) await this.open(fresh);
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  private resetForm(): void {
    this.error.set('');
    this.confirmingStop.set(false);
    this.amount.set('');
    this.note.set('');
    this.onDate.set(today());
    this.categoryId.set(null);
    this.openDay.set(null);
    this.saving.set(false);
  }

  /**
   * Records what the bank really paid on one day.
   *
   * What the app worked out stays exactly where it is, in `net_minor`; the
   * correction goes beside it. The day is then locked, so a recompute leaves
   * it alone — the same protection a hand-edited movement gets from a
   * re-import.
   */
  /** Open while a day is being cleared. */
  readonly confirmingZeroDay = signal(false);

  /**
   * "The bank paid nothing that day."
   *
   * Asked for as deleting a yield, and this is what deleting one means here.
   * A day cannot simply be removed: the engine walks the calendar and would
   * write it again on the next pass. Corrected to zero and locked, it stays
   * on record saying the bank paid nothing - which is the fact - survives
   * every recompute, and can still be undone, which a deleted row could not.
   */
  async zeroDay(): Promise<void> {
    const line = this.openLine();
    const day = this.openDay();
    this.confirmingZeroDay.set(false);
    if (!line || !day) return;

    this.saving.set(true);
    try {
      const { yields } = this.repos();
      await yields.correctDay(day.product_id, day.on_date, 0);
      this.database.dataChanged();
      await this.afterOwnChange(line.account.id);
      this.form.set('none');
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  async saveDay(): Promise<void> {
    const line = this.openLine();
    const day = this.openDay();
    if (!line || !day) return;

    const minor = this.parsed();
    if (minor === null || minor < 0) {
      this.error.set(this.i18n.t('products.error.amount'));
      return;
    }

    this.saving.set(true);
    try {
      const { yields } = this.repos();
      await yields.correctDay(day.product_id, day.on_date, minor);
      this.database.dataChanged();
      await this.afterOwnChange(line.account.id);
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  /** Gives a corrected day back to the engine. */
  async undoDay(): Promise<void> {
    const line = this.openLine();
    const day = this.openDay();
    if (!line || !day) return;

    this.saving.set(true);
    try {
      const { yields } = this.repos();
      await yields.unlockDay(day.product_id, day.on_date);
      this.database.dataChanged();
      await this.afterOwnChange(line.account.id);
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  /** Deletes an entry and works the days out again without it. */

  /** The name of the product a rate belongs to, or the account itself. */
  productNameById(id: number | null): string {
    if (id === null) return this.i18n.t('products.rate.everyProduct');
    return this.editableProducts().find(product => product.id === id)?.name ?? '';
  }

  /** What an entry is called on the screen. */
  readonly allGroupsCollapsed = computed(() => this.movementFold.allClosed());

  isGroupCollapsed(key: string): boolean {
    return !this.movementFold.isOpen(key);
  }

  toggleGroup(key: string): void {
    this.movementFold.toggle(key);
  }

  /** The middle button between the arrows: folds or opens everything of the tab on show. */
  readonly sheetFolded = computed<boolean | null>(() => {
    const tab = this.pageTab();
    if (tab === 'movements') return this.movementsView() === 'largest' ? null : this.allGroupsCollapsed();
    if (tab === 'payments') return this.allPaymentMonthsClosed();
    if (tab === 'days') return this.allDayMonthsClosed();
    return null;
  });

  sheetFold(): void {
    const tab = this.pageTab();
    if (tab === 'movements') this.toggleAllGroups();
    else if (tab === 'payments') this.togglePaymentMonths();
    else if (tab === 'days') this.toggleDayMonths();
  }

  toggleAllGroups(): void {
    this.movementFold.toggleAll();
  }

  /** In, out, or only moved between products - the dot and colour of a row. */
  movementFlow(movement: ProductMovement): 'in' | 'out' | 'moved' {
    if (movement.type === 'transfer') return 'moved';
    return movement.amountMinor < 0 ? 'out' : 'in';
  }

  stepMovementsPeriod(steps: number): void {
    this.movementFold.reset();
    this.movementsPeriod.update(period => shiftPeriod(period, steps));
  }

  chooseMovementsPeriod(kind: string): void {
    if (kind === 'range') {
      // The sheet stays open: a range needs two dates, and starts from the
      // period on screen, as on the summary.
      const current = this.movementsPeriod();
      this.movementsRangeStart.set(this.movementsRangeStart() ?? current.from ?? this.todayDay);
      this.movementsRangeEnd.set(this.movementsRangeEnd() ?? current.to ?? this.todayDay);
      this.choosingMovementsRange.set(true);
      return;
    }
    this.choosingMovementsRange.set(false);
    this.movementsPeriod.set(currentPeriod(kind as PeriodKind));
    this.showMovementsPeriodSheet.set(false);
  }

  applyMovementsRange(): void {
    const from = this.movementsRangeStart();
    const to = this.movementsRangeEnd();
    if (!from || !to) return;
    // Picked back to front is swapped rather than refused.
    const [start, end] = [from.slice(0, 10), to.slice(0, 10)].sort();
    this.movementsPeriod.set(rangePeriod(start, end));
    this.choosingMovementsRange.set(false);
    this.showMovementsPeriodSheet.set(false);
  }

  movementsRangeLabel(): string {
    const from = this.movementsRangeStart();
    const to = this.movementsRangeEnd();
    if (!from || !to) return '';
    const [start, end] = [from.slice(0, 10), to.slice(0, 10)].sort();
    return `${this.longDayText(start)} – ${this.longDayText(end)}`;
  }

  /** Opens or closes the account's movements, reading them when it opens. */
  async toggleMovements(line: ProductLine): Promise<void> {
    const open = !this.showMovements();
    this.showMovements.set(open);
    if (open) await this.loadMovements(line);
  }

  private async loadMovements(line: ProductLine): Promise<void> {
    const { yields, transactions } = this.repos();
    const rows = await transactions.listDetailed({ accountIds: [line.account.id] });
    const entries = await yields.adjustments(line.account.id);
    const withdrawals = await yields.withdrawals(line.account.id);
    const startDays = await yields.productStartDays(line.account.id, today());
    this.movements.set(productMovements({
      accountId: line.account.id, products: line.products, startDays, transactions: rows, entries, withdrawals,
    }));
  }

  /**
   * Opens a movement where it can be seen, corrected or deleted: one of the
   * account on the movement screen - the same the summary uses, products and
   * all - and an entry on the product alone on its income or expense screen.
   */
  openMovement(line: ProductLine, movement: ProductMovement): void {
    // One end of a transfer that changed this product only: the transfer is
    // opened whole, on the movement screen, like any other transfer.
    if (movement.type === 'entry' && movement.entry.transfer_id != null) {
      this.movementEdit.set({
        kind: 'transfer',
        editing: { id: -1, transfer_id: movement.entry.transfer_id, account_id: line.account.id,
                   product_id: movement.entry.product_id, amount_minor: movement.entry.amount_minor,
                   occurred_on: movement.entry.on_date } as unknown as EntryRequest['editing'],
      });
      return;
    }
    if (movement.type === 'entry') {
      const entry = movement.entry as ProductEntry;
      const kind = movement.amountMinor < 0 ? 'expense' : 'income';
      // Half of a movement of the account: the movement is what is corrected.
      if (entry.transaction_id != null) {
        void new TransactionsRepository(this.database.driver).findById(entry.transaction_id).then(row => {
          if (row) this.movementEdit.set({ kind: row.amount_minor < 0 ? 'expense' : 'income', editing: row });
        });
        return;
      }
      this.movementEdit.set({ kind, editingEntry: entry });
      return;
    }
    if (movement.type === 'withdrawal') {
      // Nothing to correct on a movement screen: its movement is gone.
      this.orphanWithdrawal.set(movement.withdrawal);
      return;
    }
    const row = movement.transaction;
    this.movementEdit.set({
      kind: row.transfer_id !== null ? 'transfer' : row.amount_minor < 0 ? 'expense' : 'income',
      editing: row,
    });
  }

  /**
   * Deletes a withdrawal whose movement was deleted.
   *
   * A cash-in is a movement plus a withdrawal. Before the two were deleted
   * together, deleting the movement from the summary left the withdrawal
   * behind, still taking its amount off the product's balance.
   */
  async removeOrphanWithdrawal(): Promise<void> {
    const line = this.openLine();
    const withdrawal = this.orphanWithdrawal();
    if (!line || !withdrawal) return;
    this.saving.set(true);
    try {
      const { db, yields, tax } = this.repos();
      await this.report('busy.deletingMovement');
      await db.transaction(async () => {
        await yields.removeWithdrawal(withdrawal.id);
        await yields.clearDays(line.account.id, withdrawal.on_date);
      });
      await accrueAndSettle(db, yields, tax, line.account.id, today());
      // Only this account changed and it has just been worked out, so opening
      // the screen afterwards has nothing left to do.
      await yields.markAccrued(today(), { onlyIfKnown: true });
      this.orphanWithdrawal.set(null);
      this.database.dataChanged();
      await this.afterOwnChange(line.account.id);
    } catch (error) {
      this.error.set(messageOf(error));
    } finally {
      this.saving.set(false);
    }
  }

  /** Corrected or deleted on the movement screen: the account is worked out again. */
  async movementSaved(): Promise<void> {
    await this.report('busy.yields');
    this.movementEdit.set(null);
    const line = this.openLine();
    if (!line) return;
    // A correction can move a movement to any day, so every day is redone;
    // days corrected by hand stay, as always.
    const { db, yields, tax } = this.repos();
    await yields.clearDays(line.account.id);
    await accrueAndSettle(db, yields, tax, line.account.id, today());
    await yields.markAccrued(today(), { onlyIfKnown: true });
    this.database.dataChanged();
    await this.afterOwnChange(line.account.id);
  }

  movementTitle(line: ProductLine, movement: ProductMovement): string {
    switch (movement.type) {
      case 'transfer':
        return `${this.productLabel(line, movement.fromProductId)} → ${this.productLabel(line, movement.toProductId)}`;
      case 'entry':
        if (movement.entry.transfer_id != null) {
          return this.i18n.t(movement.amountMinor < 0 ? 'products.movements.transferTo' : 'products.movements.transferFrom',
            { account: movement.entry.other_account_name ?? '' });
        }
        return this.kindLabel(movement.entry as ProductEntry);
      case 'withdrawal':
        return this.i18n.t('products.movements.withdrawal');
      default: {
        const row = movement.transaction;
        if (row.transfer_id !== null) {
          return this.i18n.t(row.amount_minor < 0 ? 'products.movements.transferTo' : 'products.movements.transferFrom',
            { account: row.other_account_name ?? '' });
        }
        return row.category_name ?? this.i18n.t('products.movements.noCategory');
      }
    }
  }

  /** The line under a movement: its day, its product, how it was made, its note. */
  movementDetail(line: ProductLine, movement: ProductMovement): string {
    const parts: string[] = [];
    if (this.movementsView() !== 'date') parts.push(this.dayText(movement.on));
    if (movement.type === 'transfer') {
      parts.push(this.i18n.t('products.movements.betweenProducts'));
    } else {
      if (line.products.length > 1) parts.push(this.productLabel(line, movement.productId));
      if (movement.type === 'entry') parts.push(this.i18n.t('products.entry.scope.product'));
      if (movement.type === 'transaction' && movement.cashIn) {
        parts.push(this.i18n.t(movement.amountMinor < 0
          ? 'products.entry.scope.netWorthExpense' : 'products.entry.scope.netWorthIncome'));
      }
    }
    const note = movement.type === 'entry' ? movement.entry.note
      : movement.type === 'withdrawal' ? movement.withdrawal.note
      : movement.transaction.description;
    if (note) parts.push(note);
    return parts.join(' · ');
  }

  movementIcon(movement: ProductMovement): string {
    if (movement.type === 'entry' && movement.entry.transfer_id != null) return 'swap-horizontal-outline';
    if (movement.type === 'entry') {
      // The category it was filed under, which is where an entry has been
      // filed since migration 037. Before that it named one of the kinds the
      // products kept for themselves, and before THAT only a coarse word.
      const category = this.categoriesById().get(movement.entry.category_id ?? -1);
      if (category) return category.custom_icon_id ? 'pricetag-outline' : (category.builtin_icon ?? 'pricetag-outline');

      const kind = this.kindsById().get(movement.entry.product_kind_id ?? -1);
      if (kind?.builtin_icon) return kind.builtin_icon;
      if (kind) return 'pricetag-outline';
      return movement.entry.kind === 'cashback' ? 'pricetag-outline'
        : movement.entry.kind === 'correction' ? 'build-outline' : 'ellipsis-horizontal-circle-outline';
    }
    return movement.type === 'withdrawal' ? 'arrow-forward-outline' : 'swap-horizontal-outline';
  }

  private categoryOf(movement: ProductMovement): [string, string] {
    switch (movement.type) {
      case 'transfer': return ['between', this.i18n.t('products.movements.betweenProducts')];
      case 'entry': return movement.entry.transfer_id != null
        ? [`account:${movement.entry.other_account_name ?? ''}`, movement.entry.other_account_name ?? '']
        : [
        movement.entry.category_id !== null && movement.entry.category_id !== undefined
          ? `category:${movement.entry.category_id}`
          : `kind:${movement.entry.product_kind_id ?? movement.entry.kind}`,
        this.kindLabel(movement.entry as ProductEntry),
      ];
      case 'withdrawal': return ['withdrawal', this.i18n.t('products.movements.withdrawal')];
      default: {
        const row = movement.transaction;
        if (row.transfer_id !== null) return [`account:${row.other_account_id}`, row.other_account_name ?? ''];
        return [`category:${row.category_id ?? 'none'}`, row.category_name ?? this.i18n.t('products.movements.noCategory')];
      }
    }
  }

  productLabel(line: ProductLine, productId: number): string {
    return line.products.find(product => product.id === productId)?.name ?? '';
  }

  /**
   * What an entry is called: the kind it was filed under, by name.
   *
   * An entry written before the kinds were rows of their own has none, and
   * falls back to the coarse word its column has always carried.
   */
  kindLabel(entry: ProductEntry): string {
    const category = this.categoriesById().get(entry.category_id ?? -1);
    if (category) return category.name;

    const kind = this.kindsById().get(entry.product_kind_id ?? -1);
    if (kind) return kind.name;
    if (entry.kind === 'cashback') return this.i18n.t('products.kind.cashback');
    if (entry.kind === 'other') return this.i18n.t('products.kind.other');
    return this.i18n.t('products.kind.correction');
  }

  /** The kinds themselves, for the name and the picture on a row. */
  readonly productKinds = signal<ProductKind[]>([]);
  readonly kindsById = computed(() => new Map(this.productKinds().map(kind => [kind.id, kind])));

  /**
   * The app's own icon for an entry, when its category has no picture.
   *
   * Null rather than a stand-in when there is a picture: `app-icon` draws the
   * picture then, and a name here would be what it fell back to.
   */
  entryIcon(entry: ProductEntry): string | null {
    const category = this.categoriesById().get(entry.category_id ?? -1);
    if (category) return category.custom_icon_id ? null : (category.builtin_icon ?? 'pricetag-outline');

    const kind = this.kindsById().get(entry.product_kind_id ?? -1);
    if (kind) return kind.custom_icon_id ? null : (kind.builtin_icon ?? 'pricetag-outline');

    return entry.kind === 'cashback' ? 'pricetag-outline'
      : entry.kind === 'correction' ? 'build-outline' : 'ellipsis-horizontal-circle-outline';
  }

  /** The image an entry's category wears, when it wears one of the user's own. */
  kindIconId(entry: ProductEntry): number | null {
    return this.categoriesById().get(entry.category_id ?? -1)?.custom_icon_id
      ?? this.kindsById().get(entry.product_kind_id ?? -1)?.custom_icon_id
      ?? null;
  }

  /**
   * Every category, for naming and drawing a product's own entries.
   *
   * Income and expense both: a product has entries of each. `incomeCategories`
   * beside it is a different list for a different job - the one a CDT's
   * payment is filed under.
   */
  readonly allCategories = signal<CategoryRow[]>([]);
  readonly categoriesById = computed(() => new Map(this.allCategories().map(c => [c.id, c])));

  /**
   * Reloads the sheet in place, so a correction is visible immediately.
   *
   * `openLine` holds a snapshot taken when the sheet opened. Reloading the
   * list underneath does not touch it, so going back from the settings still
   * showed the figure from before the edit until the whole screen was left
   * and re-entered.
   */
  private parsed(): number | null {
    const raw = this.amount().trim();
    if (raw.length === 0) return null;
    try {
      // An adjustment may be negative; the other two are checked above.
      const negative = raw.startsWith('-');
      // The tolerant parser, for the same reason the product editor uses it:
      // the figure being typed is usually the one this app just displayed, in
      // Colombian format, and the strict parser rejects its own output.
      const minor = parseTypedAmountToMinor(negative ? raw.slice(1) : raw);
      return negative ? -minor : minor;
    } catch {
      return null;
    }
  }

  // ---------------------------------------------------------------------------
  // Formatting
  //
  // Intl directly rather than Angular's number pipe: the pipe formats in the
  // app's locale, which is en-US, and would print 3,116.47 for a figure a
  // Colombian reads as 3.116,47.
  // ---------------------------------------------------------------------------

  /** Everything the products hold, which is the account plus its yields. */
  totalHeld(line: ProductLine): number {
    return line.products.reduce((sum, product) => sum + this.balanceIn(line, product.id), 0);
  }
  /**
   * The figure typed into the form right now, in minor units.
   *
   * Read from the field rather than from the database so the breakdown
   * below it follows what is being typed: change the balance and the sum
   * re-adds itself, which is how it can be checked against the bank while
   * the correction is still being made.
   */
  statedNow(): number {
    return parseOrNull(this.productAmount()) ?? 0;
  }
  /** What one product holds today. Zero when nothing is known about it. */
  heldIn(line: ProductLine, productId: number): number {
    return line.heldByProduct.get(productId) ?? 0;
  }

  /**
   * How much of the product's balance is yield the bank paid, for the line
   * under it. An income or expense someone enters is not a yield. Never more
   * than the balance: money moved out takes its share with it.
   */
  yieldIn(line: ProductLine, productId: number): number {
    const paid = line.paidYieldByProduct.get(productId) ?? 0;
    return Math.max(0, Math.min(paid, this.balanceIn(line, productId)));
  }

  /**
   * A money field: what was typed, regrouped as it is typed - dots between
   * thousands, a comma before the cents - so six million reads as six million.
   */
  amountTyped(target: unknown, allowNegative = false): string {
    const input = target as { value?: string | number | null } | null;
    const before = String(input?.value ?? '');
    const grouped = groupTypedAmount(before, { allowNegative });
    if (input && before !== grouped) {
      // The cursor stays after the digit just typed, wherever it was.
      const field = input as HTMLInputElement;
      const caret = caretAfterRegroup(before, field.selectionStart ?? before.length, grouped);
      field.value = grouped;
      try { field.setSelectionRange?.(caret, caret); } catch { /* not focused */ }
    }
    return grouped;
  }

  /** What was typed, minus signs taken out: a rate or a balance is never negative. */
  unsigned(target: unknown): string {
    const input = target as { value?: string | number | null } | null;
    const clean = String(input?.value ?? '').replace(/-/g, '');
    if (input && String(input.value ?? '') !== clean) input.value = clean;
    return clean;
  }

  /** The product's balance as its bank shows it: what it holds plus the yields paid into it. */
  balanceIn(line: ProductLine, productId: number): number {
    return this.heldIn(line, productId) + (line.landedByProduct.get(productId) ?? 0);
  }
  /** The size of a difference, without its direction. */
  abs(value: number): number {
    return Math.abs(value);
  }

  money(minor: number, currency = 'COP'): string {
    if (amountsHidden()) return currency === 'COP' ? HIDDEN_AMOUNT : `${HIDDEN_AMOUNT} ${currency}`;
    const formatted = new Intl.NumberFormat('es-CO', {
      minimumFractionDigits: 2, maximumFractionDigits: 2,
    }).format(minor / 100);
    return currency === 'COP' ? formatted : `${formatted} ${currency}`;
  }

  /** `90000` -> `9,00 %`. */
  rateText(scaled: number | null | undefined): string {
    if (scaled === null || scaled === undefined) return '—';
    return `${new Intl.NumberFormat('es-CO', {
      minimumFractionDigits: 2, maximumFractionDigits: 4,
    }).format((scaled / EA_SCALE) * 100)} % E.A.`;
  }

  /** One end of a range, as it reads on its button. */
  dayShown(iso: string | null): string {
    return iso ? this.longDayText(iso.slice(0, 10) as IsoDate) : '—';
  }

  dayText(iso: IsoDate): string {
    const [year, month, day] = iso.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString(
      this.i18n.language() === 'en' ? 'en-GB' : 'es-CO',
      { day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(' de ', ' ').replace('.', '');
  }

  longDayText(iso: IsoDate): string {
    const [year, month, day] = iso.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString(
      this.i18n.language() === 'en' ? 'en-GB' : 'es-CO',
      { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  }

  netOf(day: YieldDay | null): number {
    return netOf(day);
  }

  /** The image an account wears, when it wears one rather than an icon. */
  imageOf(account: AccountRow): string | undefined {
    return this.customIcons.urlFor(account.custom_icon_id);
  }

  iconOf(account: AccountRow): string {
    return outlined(account.builtin_icon);
  }

  /**
   * Where a rate stands today: running, not started, or over.
   *
   * The screen used to say "no longer applies" for anything with a rate
   * dated after it, which is wrong whenever that next rate starts in the
   * future: 6.5% from September with 5% announced for November is the rate
   * in force, not an expired one. Three states, told apart by today.
   */
  rateStatus(rate: YieldRate): 'future' | 'current' | 'ended' {
    const now = today();
    if (rate.valid_from > now) return 'future';
    if (rate.valid_to !== null && rate.valid_to < now) return 'ended';

    const replaced = this.endedOn(rate);
    return replaced !== null && replaced < now ? 'ended' : 'current';
  }

  /** The day a rate stops, whether it was given an end or superseded. */
  rateEndsOn(rate: YieldRate): IsoDate | null {
    const superseded = this.endedOn(rate);
    if (rate.valid_to === null) return superseded;
    if (superseded === null) return rate.valid_to;
    return rate.valid_to < superseded ? rate.valid_to : superseded;
  }

  /**
   * When a rate stopped applying, or null while it still does.
   *
   * There is no end date stored, and deliberately: the next rate for the
   * same component ends the previous one, so the history can never
   * contradict itself. But a screen that does not say so leaves someone
   * looking at a 7.5% that stopped yesterday wondering whether it still
   * counts - which is exactly what happened with Lulo.
   */
  endedOn(rate: YieldRate): IsoDate | null {
    const next = this.rates()
      .filter(other => other.component === rate.component
        // Same product, or both belonging to the account. A rate of the
        // account does not end a rate of a product: they are different
        // scopes, and the engine already keeps them apart — a product with
        // rates of its own uses only those. Without this the 6.5% set on
        // Plata's savings product read as "from 8 Sept to 8 Sept", ended by
        // an account-wide rate that never applied to it.
        && (other.product_id ?? null) === (rate.product_id ?? null)
        && other.min_balance_minor === rate.min_balance_minor
        && other.valid_from > rate.valid_from)
      .sort((a, b) => a.valid_from.localeCompare(b.valid_from))[0];

    return next ? addDays(next.valid_from, -1) : null;
  }

}

/** An amount as typed, or null when it is not one. An empty field is zero. */
/**
   * An amount typed on this screen, or null when it is not one.
   *
   * Empty used to come back as zero, so a field left blank - or one whose
   * contents had failed to load - saved a balance of nothing at all without a
   * word. That is the worst possible default here: a product silently set to
   * zero stops earning and takes its history with it.
   *
   * And the parsing is the tolerant one. The strict parser takes a plain
   * decimal and nothing else, which meant the figure this app had just
   * displayed - 4.917.434,98 - was rejected when typed back into its own form.
   */
/** A percentage as typed, scaled; null while it is empty or not a number. */
function percentOrNull(raw: string): number | null {
  if (raw.trim().length === 0) return null;
  try {
    return parsePercentToScaled(raw);
  } catch {
    return null;
  }
}

function parseOrNull(raw: string): number | null {
  if (raw.trim().length === 0) return null;
  try {
    return parseTypedAmountToMinor(raw);
  } catch {
    return null;
  }
}

/** What a day actually added: the correction if there is one. */
function netOf(day: YieldDay | null): number {
  if (!day) return 0;
  return day.actual_net_minor ?? day.net_minor;
}

/** A stored amount as a money field shows it: "6.000.000,50", not "6000000.50". */
function decimalOf(minor: number): string {
  return typedAmountOf(minor);
}

/** Today where the user is, never the UTC day. See `todayIso`. */
function today(): IsoDate {
  return todayIso();
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const MOVEMENTS_ORDER_KEY = 'finance.products.movementsOrder';

function readMovementsOrder(): MovementOrder {
  try {
    const kept = localStorage.getItem(MOVEMENTS_ORDER_KEY);
    if (kept === 'newest' || kept === 'oldest' || kept === 'largest' || kept === 'smallest') return kept;
  } catch { /* no storage: the default */ }
  return 'newest';
}
