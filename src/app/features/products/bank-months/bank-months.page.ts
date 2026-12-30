/**
 * Rendimientos según el extracto del banco (Jose, 2026-12-30).
 *
 * For each account that earns, the months of a year already over, and what
 * the person typed from the bank's statement for each: the gross yield and
 * the withholding. A month with a figure replaces whatever the app worked out
 * or estimated for it, in the yields summary and in the income-tax form
 * (`core/yields/bank-months.ts`). Deleting the figure brings the app's back.
 */
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Location } from '@angular/common';
import { IonContent, IonIcon, IonModal } from '@ionic/angular';

import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { DatabaseService } from '../../../core/database/database.service';
import { AccountsRepository } from '../../../core/database/repositories/accounts.repository';
import { YieldsRepository } from '../../../core/database/repositories/yields.repository';
import type { AccountRow } from '../../../core/database/types';
import { formatMoney } from '../../../core/database/money';
import { isoDay } from '../../../core/filters/period';
import { bankMonths, clearBankMonth, monthIsOver, setBankMonth, type BankMonth } from '../../../core/yields/bank-months';
import { AmountBuffer } from '../../entry/amount-buffer';
import { AmountInputDirective } from '../../../shared/ui/amount-input.directive';
import { BadgeComponent } from '../../../shared/ui/badge.component';
import { ToastService } from '../../../shared/ui/toast.service';

interface MonthLine {
  month: string;
  figure: BankMonth | null;
}

interface AccountBlock {
  account: AccountRow;
  months: MonthLine[];
}

/** An amount as typed, from a figure in minor units. */
function bufferOf(minor: number, currency: string): AmountBuffer {
  const buffer = new AmountBuffer();
  for (const character of formatMoney(minor, currency, { withSymbol: false })) {
    if (/[0-9]/.test(character)) buffer.push(character);
    else if (character === ',') buffer.separator();
  }
  return buffer;
}

@Component({
  selector: 'app-bank-months',
  templateUrl: './bank-months.page.html',
  styleUrls: ['./bank-months.page.scss'],
  imports: [TranslatePipe, IonContent, IonIcon, IonModal, BadgeComponent, AmountInputDirective],
})
export class BankMonthsPage {
  private readonly database = inject(DatabaseService);
  readonly i18n = inject(I18nService);
  private readonly location = inject(Location);
  private readonly toast = inject(ToastService);

  private readonly today = isoDay(new Date());
  readonly year = signal(Number(this.today.slice(0, 4)) - (this.today.slice(5, 7) === '01' ? 1 : 0));
  private readonly accounts = signal<AccountRow[]>([]);
  private readonly figures = signal<BankMonth[]>([]);

  /** Every account that earns, with each month of the year that is over and was open. */
  readonly blocks = computed<AccountBlock[]>(() => {
    const year = this.year();
    const figures = this.figures();
    return this.accounts().map(account => {
      const months: MonthLine[] = [];
      for (let number = 12; number >= 1; number -= 1) {
        const month = `${year}-${String(number).padStart(2, '0')}`;
        if (!monthIsOver(month, this.today)) continue;
        if (account.opened_on && month < account.opened_on.slice(0, 7)) continue;
        months.push({ month, figure: figures.find(one => one.account_id === account.id && one.month === month) ?? null });
      }
      return { account, months };
    }).filter(block => block.months.length > 0);
  });

  readonly typedCount = computed(() => {
    const year = String(this.year());
    return this.figures().filter(one => one.month.startsWith(year)).length;
  });

  /** The month being typed, and its two amounts. */
  readonly editing = signal<{ account: AccountRow; month: string; had: boolean } | null>(null);
  readonly gross = signal(new AmountBuffer());
  readonly withheld = signal(new AmountBuffer());
  readonly tooMuch = computed(() => this.withheld().minor > this.gross().minor);

  constructor() {
    effect(() => {
      this.database.dataVersion();
      if (this.database.status() !== 'ready') return;
      void untracked(() => this.load());
    });
  }

  private async load(): Promise<void> {
    const db = this.database.driver;
    const enrolled = new Set((await new YieldsRepository(db).accounts()).map(entry => entry.account_id));
    const accounts = (await new AccountsRepository(db).list({ includeArchived: true }))
      .filter(account => enrolled.has(account.id))
      .sort((a, b) => a.name.localeCompare(b.name, this.i18n.dateLocale()));
    this.accounts.set(accounts);
    this.figures.set(await bankMonths(db, accounts.map(one => one.id)));
  }

  back(): void {
    this.location.back();
  }

  step(by: number): void {
    const next = this.year() + by;
    if (next > Number(this.today.slice(0, 4))) return;
    this.year.set(next);
  }

  readonly canGoNext = computed(() => this.year() < Number(this.today.slice(0, 4)));

  monthLabel(month: string): string {
    const [year, number] = month.split('-').map(Number);
    const name = new Date(year, number - 1, 15).toLocaleDateString(this.i18n.dateLocale(), { month: 'long' });
    return name.charAt(0).toUpperCase() + name.slice(1);
  }

  money(minor: number, currency: string): string {
    return formatMoney(minor, currency);
  }

  open(account: AccountRow, line: MonthLine): void {
    this.gross.set(line.figure ? bufferOf(line.figure.gross_minor, account.currency_code) : new AmountBuffer());
    this.withheld.set(line.figure && line.figure.withholding_minor > 0
      ? bufferOf(line.figure.withholding_minor, account.currency_code) : new AmountBuffer());
    this.editing.set({ account, month: line.month, had: line.figure !== null });
  }

  async save(): Promise<void> {
    const open = this.editing();
    if (!open || this.gross().isEmpty || this.tooMuch()) return;
    await setBankMonth(this.database.driver, {
      account_id: open.account.id, month: open.month,
      gross_minor: this.gross().minor, withholding_minor: this.withheld().isEmpty ? 0 : this.withheld().minor,
    }, this.today);
    this.editing.set(null);
    this.toast.say(this.i18n.t('bankMonths.saved', { account: open.account.name, month: this.monthLabel(open.month) }));
    this.database.dataChanged();
  }

  async clear(): Promise<void> {
    const open = this.editing();
    if (!open) return;
    await clearBankMonth(this.database.driver, open.account.id, open.month);
    this.editing.set(null);
    this.toast.say(this.i18n.t('bankMonths.cleared', { account: open.account.name, month: this.monthLabel(open.month) }));
    this.database.dataChanged();
  }
}
