/**
 * The income-tax simulator.
 *
 * One screen, laid out like the form it simulates: boxes you type into, and
 * boxes that fill themselves in as you do. Jose asked for exactly that rather
 * than a sequence of steps, and it is the right call - a return is not a
 * wizard, it is a page where changing one figure moves twenty others, and
 * seeing them move is how a person understands what a figure does.
 *
 * Nothing waits for a Save button. Every change is written a moment after the
 * typing stops, per tax year, because this is a form filled in over months and
 * a figure lost to a forgotten tap is a figure typed twice.
 *
 * Words come from `core/tax/tax-words.ts`, in the language the app is read
 * in: Spanish from `tax-form.ts`, English laid over it from `tax-form.en.ts`,
 * with the DIAN's own terms kept in Spanish so they still match the form.
 */

import { AskButtonComponent } from '../../shared/ui/ask-button.component';
import { Component, ElementRef, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { Location } from '@angular/common';
import { IonContent, IonHeader, IonIcon, IonSpinner, IonModal } from '@ionic/angular';

import { DatabaseService } from '../../core/database/database.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import type { TranslationKey } from '../../core/i18n/translations';
import { formatMoney, parseTypedAmountToMinor, withAmountsShown } from '../../core/database/money';
import { groupTypedAmount } from '../../core/database/typed-amount';
import { parsePercentToScaled } from '../../core/yields/yield-math';
import { CategoriesRepository } from '../../core/database/repositories/categories.repository';
import { TransactionsRepository } from '../../core/database/repositories/transactions.repository';
import { YieldsRepository } from '../../core/database/repositories/yields.repository';
import { gmfPaidInYear } from '../../core/gmf/gmf-data';
import { YieldsReportService } from '../../core/report/yields-report.service';
import { TaxSimulationsRepository } from '../../core/database/repositories/tax-simulations.repository';
import {
  BENEFIT_KEYS, EMPLOYMENT_DEFAULTS, benefitsOf, freeOfMonth, monthOfPay, monthsOfPay, payslipOf, previousEmploymentOf, previousSalaryOf,
  simulate, usualPayslipOf, withholdingOf, type MonthOfPay, type PayslipMonth,
} from '../../core/tax/cedula-general';
import { REFORM_FROM_YEAR, rateBandsOf, underReform, withReform } from '../../core/tax/law';
import {
  borrowedFromLater, defaultInputs, fillGaps, parametersFor, useThisYearsParameters, type Sourced,
} from '../../core/tax/defaults';
import {
  TAX_FORM, rowApplies,
  type FieldFormat, type FormRow, type InputKey, type ResultKey,
  healthHint, inHandHint,
} from '../../core/tax/tax-form';
import { formWithCaps, sourceIn, taxWords } from '../../core/tax/tax-words';
import type { EmploymentKind, TaxInputs } from '../../core/tax/types';
import { taxWorkbook, XLSX_MIME } from '../../core/tax/tax-workbook';
import { saveFile } from '../../core/files/save-file';
import { InflationService } from '../../core/inflation/inflation.service';
import type { DepositWeek, InflationMonth } from '../../core/inflation/inflation';
import { BusyOverlayComponent } from '../../shared/busy-overlay.component';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { JumpComponent } from '../../shared/ui/jump.component';

/** A category the salary could be recorded under, with what it holds this year. */
interface SalaryOption {
  id: number;
  name: string;
  totalMinor: number;
  count: number;
  icon: string | null;
  customIconId: number | null;
  color: string | undefined;
}

/** What a closed section says of itself, and whether it is a warning. */
interface SectionKey {
  text: string;
  warn?: boolean;
}

/** Each section's icon and colour (mockups 9a, 9b). */
const SECTION_FACE: Record<string, { icon: string; color: string }> = {
  situation: { icon: 'person', color: '#6378ff' },
  parameters: { icon: 'options', color: '#8a94ad' },
  labour: { icon: 'briefcase', color: '#6378ff' },
  fees: { icon: 'laptop', color: '#38a8e8' },
  capital: { icon: 'trending-up', color: '#34c98b' },
  other: { icon: 'cash', color: '#8bc34a' },
  general: { icon: 'layers', color: '#9b7bff' },
  capped: { icon: 'shield-checkmark', color: '#7c6cf0' },
  uncapped: { icon: 'people', color: '#e86a9a' },
  tax: { icon: 'calculator', color: '#f0883a' },
  withholding: { icon: 'receipt', color: '#2ec4b6' },
  settle: { icon: 'flag', color: '#f0566a' },
  planning: { icon: 'wallet', color: '#f5b83d' },
  voluntary: { icon: 'leaf', color: '#34c98b' },
  notes: { icon: 'document-text', color: '#8a94ad' },
};

@Component({
  selector: 'app-tax',
  templateUrl: './tax.page.html',
  styleUrls: ['./tax.page.scss'],
  imports: [AskButtonComponent, 
    TranslatePipe, BusyOverlayComponent, BadgeComponent, JumpComponent,
    IonContent, IonHeader, IonIcon, IonSpinner, IonModal,
  ],
})
export class TaxPage {
  readonly database = inject(DatabaseService);
  readonly status = this.database.status;

  private readonly i18n = inject(I18nService);
  private readonly location = inject(Location);
  private readonly yieldsReport = inject(YieldsReportService);
  private readonly inflation = inject(InflationService);
  /** The DANE's months the app holds: the inflationary estimate reads its newest one. */
  private readonly ipcMonths = signal<readonly InflationMonth[]>([]);
  private readonly dtfWeeks = signal<readonly DepositWeek[]>([]);

  /**
   * The words of the screen, in the language it is being read in.
   *
   * Getters over the language signal rather than fields, so switching
   * language redraws the form in place - and a computed that reads one of
   * them follows the language too.
   */
  private get words() { return taxWords(this.i18n.language()); }
  get text() { return this.words.text; }
  get sources() { return this.words.sources; }
  get sections() { return this.form(); }
  get months() { return this.words.months; }
  get employmentText() { return this.words.employment; }

  /** The table of art. 241 the year is worked out with (the 2027 reform's, or today's). */
  readonly bandsOf = computed(() => rateBandsOf(this.inputs()));
  /** Whether the year can carry the 2027 reform, and whether it does. */
  readonly reformYear = computed(() => this.inputs().year >= REFORM_FROM_YEAR);
  readonly reformOn = computed(() => underReform(this.inputs()));
  readonly employmentKinds: EmploymentKind[] = ['ordinary', 'integral', 'independent'];
  readonly previousKinds: (EmploymentKind | 'none')[] = ['ordinary', 'integral', 'independent', 'none'];

  readonly year = signal(new Date().getFullYear());
  readonly inputs = signal<TaxInputs>(defaultInputs(new Date().getFullYear()));
  /** The caps the form's words name, so a label says the UVT really used. */
  private readonly capsShown = computed(() => `${this.inputs().globalCapUvt}|${this.inputs().labourExemptCapUvt}`);
  /** What "Lo que te llega al mes" holds, said for this kind of salary. */
  private readonly inHandShown = computed(() =>
    inHandHint(this.inputs(), taxWords(this.i18n.language()).text));
  /** The health rate's hint: the flat rule, or the 2027 reform's steps. */
  private readonly healthRuleShown = computed(() =>
    healthHint(this.inputs(), taxWords(this.i18n.language()).text));
  /** The form in the screen's language, with those caps written in. */
  readonly form = computed(() => {
    const [globalCapUvt, labourExemptCapUvt] = this.capsShown().split('|').map(Number);
    return formWithCaps(taxWords(this.i18n.language()).form, { globalCapUvt, labourExemptCapUvt },
      this.inHandShown(), this.healthRuleShown());
  });

  /** The year's UVT, minimum wage and inflationary component, with their standing. */
  readonly parameters = computed(() => parametersFor(this.year(), new Date(), this.ipcMonths(), this.dtfWeeks()));

  /** The same three, ready to print: what each is, its figure, and where it came from. */
  readonly references = computed(() => {
    const p = this.parameters();
    return [
      { label: this.text.refUvt, shown: '$ ' + this.format(p.uvt.value, 'money'), sourced: p.uvt },
      { label: this.text.refMinimumWage, shown: '$ ' + this.format(p.minimumWage.value, 'money'), sourced: p.minimumWage },
      { label: this.text.refInflationary, shown: this.percent(p.inflationary.value), sourced: p.inflationary },
    ];
  });

  /** The whole form, worked out again on every keystroke. It is cheap. */
  readonly result = computed(() => simulate(this.inputs()));

  readonly owes = computed(() => this.result().toPayMinor > 0);
  readonly refund = computed(() => this.result().inFavourMinor > 0);

  /** Which band of art. 241 the taxable income falls in, for the table. */
  readonly activeBand = computed(() => {
    const uvt = this.result().taxableUvt;
    let at = 0;
    this.bandsOf().forEach((band, index) => { if (uvt > band.fromUvt) at = index; });
    return at;
  });

  readonly saveState = signal<'idle' | 'saving' | 'saved'>('idle');
  readonly salarySheet = signal(false);
  readonly employmentSheet = signal(false);
  /** "Tu salario del año anterior", which decides the cesantías. */
  readonly previousSheet = signal(false);
  /** The (i) bubble on show, if any. */
  readonly info = signal<string | null>(null);
  /** A short notice that goes by itself: the spreadsheet saved. */
  readonly toast = signal<string | null>(null);
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  readonly salaryOptions = signal<SalaryOption[]>([]);
  readonly salaryNotice = signal('');
  readonly yieldsNotice = signal('');
  /** What "Traer el 4x1000" brought in, said under its button. */
  readonly gmfNotice = signal('');

  /**
   * What the boxes the yields button writes held before it was first
   * pressed, so 'Deshacer' puts them back (Jose, 2026-09-25). Kept from the
   * FIRST press: pressing it twice and undoing returns to what the person
   * had, not to the first bring-in. Forgotten when the year changes.
   */
  readonly beforeYields = signal<Pick<TaxInputs,
    'capitalIncomeMinor' | 'financialYieldMinor' | 'extraWithholdingMinor' | 'extraWithholdingLabels'> | null>(null);
  readonly excelNotice = signal('');

  /** Set while the spreadsheet is being written, which holds the screen. */
  readonly busyLabel = signal('');

  /**
   * What is being typed into a field, while it is being typed.
   *
   * Without it every keystroke would be parsed and written back formatted,
   * and "22.7" would become "22,70" under the cursor. The figure behind it
   * still updates as the typing goes on, so the rest of the form follows.
   */
  private readonly drafts = signal<ReadonlyMap<string, string>>(new Map());

  /** Every section closed on opening (mockup 9a): the whole return reads closed. */
  private readonly closed = signal<ReadonlySet<string>>(new Set(TAX_FORM.map(section => section.id)));

  private pending: { year: number; inputs: TaxInputs } | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    effect(() => {
      const ready = this.database.status() === 'ready';
      const year = this.year();
      untracked(() => { if (ready) void this.load(year); });
    });
  }

  // ---------------------------------------------------------------------------
  // Loading and saving
  // ---------------------------------------------------------------------------

  private simulations(): TaxSimulationsRepository {
    return new TaxSimulationsRepository(this.database.driver);
  }

  /**
   * Opens a year, filling its empty boxes the first time it is opened.
   *
   * Never zero where a reasonable figure exists - Jose's rule for this module.
   * The year's parameters go into any that are empty: official where
   * published, borrowed from last year or estimated where not. And for 2026,
   * on his own database only, the figures of the spreadsheet he has been
   * keeping.
   *
   * Only boxes still at zero are touched, and only once per year, so nothing
   * typed is ever replaced and a zero set on purpose afterwards stays zero.
   */
  private async load(year: number): Promise<void> {
    const repo = this.simulations();
    const { months, weeks } = await this.readMarket();
    let inputs = (await repo.get(year)) ?? defaultInputs(year);

    if (!(await repo.gapsFilled(year))) {
      const p = parametersFor(year, new Date(), months, weeks);
      const references: Partial<TaxInputs> = {
        uvtMinor: p.uvt.value,
        minimumWageMinor: p.minimumWage.value,
        inflationaryScaled: p.inflationary.value,
      };

      inputs = fillGaps(inputs, references);
      if (inputs.inflationaryScaled === p.inflationary.value) inputs = { ...inputs, inflationaryGiven: p.inflationary.value };
      await repo.save(year, inputs);
      await repo.markGapsFilled(year);
    }

    // A year opened before the module knew one year from another was filled
    // with the current year's UVT and minimum wage. Its own go back in.
    // And the inflationary component the app gave follows the newest month.
    const corrected = useThisYearsParameters(inputs, new Date(), months, weeks);
    if (corrected !== inputs
        && (corrected.uvtMinor !== inputs.uvtMinor
            || corrected.minimumWageMinor !== inputs.minimumWageMinor
            || corrected.inflationaryScaled !== inputs.inflationaryScaled
            || corrected.inflationaryGiven !== inputs.inflationaryGiven)) {
      inputs = corrected;
      await repo.save(year, inputs);
    }

    this.inputs.set(inputs);
    this.drafts.set(new Map());
    this.salaryNotice.set('');
    this.yieldsNotice.set('');
    this.gmfNotice.set('');
    this.beforeYields.set(null);
    this.saveState.set('idle');
    this.remeasure();
  }

  /**
   * The DANE's months and the DTF's weeks on record. Newer ones are asked for
   * on the side (on the phone, at most once a day) without waiting; when one
   * arrives, the parameters follow at once, and so does the box while it
   * holds the app's own figure.
   */
  private async readMarket(): Promise<{ months: readonly InflationMonth[]; weeks: readonly DepositWeek[] }> {
    try {
      const months = await this.inflation.months();
      const weeks = await this.inflation.dtfWeeks();
      this.ipcMonths.set(months);
      this.dtfWeeks.set(weeks);
      void this.inflation.refreshIfDue(months)
        .then(() => this.marketArrived(months, weeks))
        .catch(() => undefined);
      return { months, weeks };
    } catch {
      return { months: this.ipcMonths(), weeks: this.dtfWeeks() };
    }
  }

  private async marketArrived(
    before: readonly InflationMonth[], beforeWeeks: readonly DepositWeek[],
  ): Promise<void> {
    const months = await this.inflation.months();
    const weeks = await this.inflation.dtfWeeks();
    if (months.at(-1)?.month === before.at(-1)?.month && weeks.at(-1)?.date === beforeWeeks.at(-1)?.date) return;
    this.ipcMonths.set(months);
    this.dtfWeeks.set(weeks);
    const inputs = this.inputs();
    const corrected = useThisYearsParameters(inputs, new Date(), months, weeks);
    if (corrected.inflationaryScaled !== inputs.inflationaryScaled
        || corrected.inflationaryGiven !== inputs.inflationaryGiven) {
      this.inputs.set(corrected);
      await this.simulations().save(corrected.year, corrected);
    }
  }

  /** Written a moment after the typing stops, for the year it was typed in. */
  private schedule(): void {
    this.pending = { year: this.year(), inputs: this.inputs() };
    this.saveState.set('saving');
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), 700);
  }

  private async flush(): Promise<void> {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    const pending = this.pending;
    if (!pending) return;
    this.pending = null;
    await this.simulations().save(pending.year, pending.inputs);
    this.saveState.set('saved');
  }

  async stepYear(by: number): Promise<void> {
    await this.flush();
    this.year.update(year => year + by);
  }

  // ---------------------------------------------------------------------------
  // Sections
  // ---------------------------------------------------------------------------

  isOpen(id: string): boolean {
    return !this.closed().has(id);
  }

  toggle(id: string): void {
    this.closed.update(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    this.remeasure();
  }

  readonly allCollapsed = computed(() => this.closed().size === TAX_FORM.length);

  /** Folds every section, or opens every one when they are all folded already. */
  toggleAll(): void {
    this.closed.set(this.allCollapsed()
      ? new Set()
      : new Set(TAX_FORM.map(section => section.id)));
    this.remeasure();
  }

  // ---------------------------------------------------------------------------
  // Moving through a long form
  // ---------------------------------------------------------------------------

  /**
   * The two arrows are the shared `app-jump`, side by side above the bar so
   * they leave the value column alone (mockup 9e). What is measured here is
   * only whether the big verdict has scrolled away, so its one-line copy can
   * take its place under the year.
   */
  private readonly content = viewChild<IonContent>('form');
  private readonly hero = viewChild<ElementRef<HTMLElement>>('hero');
  readonly scrolled = signal(false);

  private async measure(): Promise<void> {
    const content = this.content();
    const hero = this.hero()?.nativeElement;
    if (!content) return;
    const element = await content.getScrollElement();
    const past = hero ? element.scrollTop > hero.offsetTop + hero.offsetHeight - 8 : element.scrollTop > 200;
    if (past !== this.scrolled()) this.scrolled.set(past);
  }

  /** Folding changes how tall the form is, and no scroll event says so. */
  private remeasure(): void {
    setTimeout(() => void this.measure(), 0);
  }

  onScroll(): void {
    void this.measure();
  }

  back(): void {
    this.location.back();
  }

  /** "A pagar", "A favor" or "En paz", for the verdict and its pinned line. */
  readonly verdictTag = computed((): TranslationKey =>
    this.owes() ? 'ui.tax.toPay' : this.refund() ? 'ui.tax.inFavour' : 'ui.tax.settled');

  /** A year without UVT: open Parámetros del año and scroll to it. */
  async goToParameters(): Promise<void> {
    await this.goToSection('parameters');
  }

  /** Opens a section and brings it into view. */
  async goToSection(id: string): Promise<void> {
    if (!this.isOpen(id)) this.toggle(id);
    await new Promise(resolve => setTimeout(resolve, 30));
    const target = document.getElementById('tax-' + id);
    const content = this.content();
    if (target && content) await content.scrollToPoint(0, target.offsetTop - 8, 300);
  }

  iconOf(id: string): string {
    return SECTION_FACE[id]?.icon ?? 'document-text';
  }

  colorOf(id: string): string {
    return SECTION_FACE[id]?.color ?? '#8a94ad';
  }

  readonly employmentIcon: Record<EmploymentKind, string> = {
    ordinary: 'briefcase', integral: 'ribbon', independent: 'laptop',
  };

  /** The unit printed inside a box that counts. */
  countUnit(key: string): TranslationKey {
    return key === 'monthsWorked' ? 'ui.tax.months' : 'ui.tax.persons';
  }

  /**
   * What a closed section says of itself (mockups 9a, 9b): the casilla that
   * sums it up, or the one thing worth knowing about it, so the whole return
   * reads with every section closed.
   */
  keyOf(id: string): SectionKey | null {
    const t = (key: string, values?: Record<string, string | number>) => this.i18n.t(key as TranslationKey, values);
    const result = this.result();
    const inputs = this.inputs();

    if (id === 'situation') {
      const dependents = inputs.dependents ?? 0;
      const who = dependents === 0 ? t('ui.tax.noDependents')
        : dependents === 1 ? t('ui.tax.dependentsOne') : t('ui.tax.dependents', { count: dependents });
      return { text: `${this.employmentText[inputs.employment].title} · ${who}` };
    }
    if (id === 'parameters') {
      if (inputs.uvtMinor === 0) return { text: t('ui.tax.noUvt', { year: this.year() }), warn: true };
      const p = this.parameters();
      const all = [p.uvt, p.minimumWage, p.inflationary];
      const borrowed = all.filter(one => one.standing === 'reference');
      const estimated = all.filter(one => one.standing === 'estimate').length;
      const pending = all.filter(one => one.standing === 'pending').length;
      const uvt = t('ui.tax.uvt', { uvt: this.format(inputs.uvtMinor, 'money') });
      const parts = [uvt];
      if (borrowed.length > 0) {
        const from = borrowed[0].fromYear;
        parts.push(borrowed.length === 1 ? t('ui.tax.refOne', { year: from })
          : t('ui.tax.refMany', { count: borrowed.length, year: from }));
      }
      if (pending > 0) parts.push(pending === 1 ? t('ui.tax.pendingOne') : t('ui.tax.pendingMany', { count: pending }));
      if (estimated > 0) parts.push(estimated === 1 ? t('ui.tax.estOne') : t('ui.tax.estMany', { count: estimated }));
      if (parts.length === 1) parts.push(t('ui.tax.allOfficial'));
      return { text: parts.join(' · '), warn: this.anyFromLater() };
    }
    if (id === 'settle') {
      if (this.owes()) return { text: `${this.text.box} 134 · ${t('ui.tax.keyToPay', { amount: this.plain(result.toPayMinor) })}` };
      return { text: `${this.text.box} 137 · ${t('ui.tax.keyInFavour', { amount: this.plain(result.inFavourMinor) })}` };
    }
    if (id === 'planning') return { text: t('ui.tax.keyLeft', { amount: this.plain(result.leftPerMonthMinor) }), warn: result.leftPerMonthMinor < 0 };
    if (id === 'voluntary') return { text: t('ui.tax.keyRecommended', { amount: this.plain(result.voluntaryOptimalMinor) }) };
    if (id === 'notes') {
      const section = this.sections.find(one => one.id === 'notes');
      const notes = section?.rows.filter(row => row.kind === 'note').length ?? 0;
      return { text: t('ui.tax.keyNotes', { notes, sources: this.sources.length }) };
    }

    // Everything else: the last total carrying a casilla.
    const section = this.sections.find(one => one.id === id);
    const total = [...(section?.rows ?? [])].reverse()
      .find(row => row.kind === 'computed' && row.total && row.box);
    if (!total || total.kind !== 'computed') return section?.subtitle ? { text: section.subtitle } : null;
    const value = (result as unknown as Record<ResultKey, number>)[total.key];
    return { text: `${this.text.box} ${total.box} · ${this.format(value, total.format)}` };
  }

  /** The spreadsheet's name, said in the (i) beside its button. */
  excelFileName(): string {
    return fill(this.text.excelFile, { year: this.year() });
  }

  // ---------------------------------------------------------------------------
  // Typed fields
  // ---------------------------------------------------------------------------

  /**
   * The value behind an input row.
   *
   * Three of them - what is contributed on, and at which rates - are
   * overrides: while nobody has typed one, the figure comes from the kind of
   * work, and changing the kind of work changes it.
   */
  private valueOf(key: InputKey): number {
    const inputs = this.inputs();
    const stored = (inputs as unknown as Record<string, number | undefined>)[key];
    if (stored !== undefined) return stored;

    const rules = EMPLOYMENT_DEFAULTS[inputs.employment];
    // Under the 2027 reform health goes by steps of the IBC: the usual
    // month's step is the one shown.
    if (key === 'healthScaled') return monthOfPay(inputs, inputs.monthlySalaryMinor).healthRateScaled;
    if (key === 'pensionScaled') return rules.pensionScaled;
    if (key === 'baseShareScaled') return rules.baseShareScaled;
    if (key === 'servicePrimaMinor') return this.benefits().primaMinor;
    if (key === 'severanceMinor') return this.benefits().severanceMinor;
    if (key === 'severanceInterestMinor') return this.benefits().severanceInterestMinor;
    if (key === 'severanceAverageSalaryMinor') return this.benefits().averageSalaryMinor;
    if (key === 'previousMonthlySalaryMinor') return previousSalaryOf(inputs);
    return 0;
  }

  /** The prima, the cesantías and their interest, typed or worked out. */
  readonly benefits = computed(() => benefitsOf(this.inputs()));

  /** A box the app fills by itself while nobody has typed it. */
  isAuto(row: FormRow): boolean {
    return row.kind === 'input' && (BENEFIT_KEYS as readonly string[]).includes(row.key);
  }

  /** Whether such a box still holds the app's own figure. */
  worksItself(row: FormRow): boolean {
    if (row.kind !== 'input') return false;
    return (this.inputs() as unknown as Record<string, unknown>)[row.key] === undefined;
  }

  /** Back to the app's own figure. */
  workOut(row: FormRow): void {
    if (row.kind !== 'input') return;
    this.endDraft(row.key);
    this.inputs.update(inputs => {
      const next = { ...inputs } as Record<string, unknown>;
      delete next[row.key];
      return next as unknown as TaxInputs;
    });
    this.schedule();
  }

  fieldText(row: FormRow): string {
    if (row.kind !== 'input') return '';
    return this.drafts().get(row.key) ?? this.format(this.valueOf(row.key), row.format);
  }

  onField(row: FormRow, raw: string): void {
    if (row.kind !== 'input') return;
    this.draft(row.key, raw);

    // A box the app fills by itself, emptied, goes back to the app's figure.
    if (raw.trim() === '' && this.isAuto(row)) {
      this.inputs.update(inputs => {
        const next = { ...inputs } as Record<string, unknown>;
        delete next[row.key];
        return next as unknown as TaxInputs;
      });
      this.schedule();
      return;
    }

    const parsed = this.parse(raw, row.format);
    if (parsed === null) return;

    this.inputs.update(inputs => ({ ...inputs, [row.key]: parsed }));
    this.schedule();
  }

  endDraft(key: string): void {
    this.drafts.update(current => {
      const next = new Map(current);
      next.delete(key);
      return next;
    });
  }

  private draft(key: string, raw: string): void {
    this.drafts.update(current => new Map(current).set(key, raw));
  }

  computedText(row: FormRow): string {
    if (row.kind !== 'computed') return '';
    const value = (this.result() as unknown as Record<ResultKey, number>)[row.key];
    return this.format(value, row.format, true);
  }

  // ---------------------------------------------------------------------------
  // Employment
  // ---------------------------------------------------------------------------

  /**
   * Switches the kind of work, and drops any rate typed for the previous one.
   *
   * A 12.5% health rate typed for a contract has no business surviving a
   * switch to a salary, where the person pays 4%: the rates follow the kind of
   * work unless someone types them again.
   */
  /**
   * Which way casilla 59 is answered: worked out from the yields, or typed.
   *
   * The rows of the other way leave the form rather than being greyed out, and
   * whatever was typed into them stays where it is - switching back finds it
   * as it was left.
   */
  setInflationaryTyped(typed: boolean): void {
    this.inputs.update(inputs => ({ ...inputs, capitalNonTaxableTyped: typed }));
    this.schedule();
  }

  /** Whether a row belongs on the form as it is being filled in. */
  shows(row: FormRow): boolean {
    return rowApplies(row.when, this.inputs());
  }

  /** Last year's kind of work: as chosen, else this year's. */
  readonly previousKind = computed(() => previousEmploymentOf(this.inputs()));

  previousTitleOf(kind: EmploymentKind | 'none'): string {
    return kind === 'none' ? this.text.previousNone : this.employmentText[kind].title;
  }

  setPrevious(kind: EmploymentKind | 'none'): void {
    this.inputs.update(inputs => ({ ...inputs, previousEmployment: kind }));
    this.schedule();
  }

  setEmployment(kind: EmploymentKind): void {
    this.inputs.update(inputs => ({
      ...inputs,
      employment: kind,
      baseShareScaled: undefined,
      healthScaled: undefined,
      pensionScaled: undefined,
    }));
    for (const key of ['baseShareScaled', 'healthScaled', 'pensionScaled']) this.endDraft(key);
    this.schedule();
  }

  // ---------------------------------------------------------------------------
  // The salary of each month
  // ---------------------------------------------------------------------------

  /** "Salario de cada mes", folded until tapped. */
  readonly payOpen = signal(false);

  /** Each month's pay and contributions, as the engine counts them. */
  readonly payMonths = computed(() => monthsOfPay(this.inputs()));

  /** The folded line: every month the usual one, or how many differ. */
  readonly payLine = computed(() => {
    const changed = this.payMonths().filter(month => month.overridden).length;
    if (changed === 0) return this.text.paySame;
    return changed === 1 ? this.text.payOneChanged : fill(this.text.payManyChanged, { count: changed });
  });

  /** A month typed apart shows its figure; the usual one shows nothing typed, only its hint. */
  payText(index: number): string {
    const draft = this.drafts().get(`pay${index}`);
    if (draft !== undefined) return draft;
    const month = this.payMonths()[index];
    return month?.overridden ? this.format(month.payMinor, 'money') : '';
  }

  /** What the usual month is paid, written where nothing is typed. */
  payPlaceholder(index: number): string {
    const month = this.payMonths()[index];
    return month && month.payMinor > 0 ? this.format(month.payMinor, 'money') : this.text.payNotWorked;
  }

  /** Typing a figure makes the month different; emptying the box makes it usual again. */
  onPay(index: number, raw: string): void {
    this.draft(`pay${index}`, raw);
    const parsed = raw.trim() === '' ? null : this.parse(raw, 'money');
    if (parsed === null && raw.trim() !== '') return;
    this.setPay(index, parsed);
  }

  resetPay(index: number): void {
    this.endDraft(`pay${index}`);
    for (const part of this.rateParts) this.endDraft(`${part.key}${index}`);
    this.inputs.update(inputs => {
      const cleared = (list?: readonly (number | null)[]) => {
        const months = Array.from({ length: 12 }, (_, at) => list?.[at] ?? null);
        months[index] = null;
        return months;
      };
      return {
        ...inputs,
        monthlySalaryOverridesMinor: cleared(inputs.monthlySalaryOverridesMinor),
        monthlyHealthOverridesScaled: cleared(inputs.monthlyHealthOverridesScaled),
        monthlyPensionOverridesScaled: cleared(inputs.monthlyPensionOverridesScaled),
        monthlySolidarityOverridesScaled: cleared(inputs.monthlySolidarityOverridesScaled),
      };
    });
    this.schedule();
  }

  /** The three rates of a month's card, each typed apart or left as the law gives it. */
  readonly rateParts = [
    { key: 'health', label: 'payHealth', list: 'monthlyHealthOverridesScaled' },
    { key: 'pension', label: 'payPension', list: 'monthlyPensionOverridesScaled' },
    { key: 'solidarity', label: 'paySolidarity', list: 'monthlySolidarityOverridesScaled' },
  ] as const;

  monthChanged(month: MonthOfPay): boolean {
    return month.overridden || month.healthTyped || month.pensionTyped || month.solidarityTyped;
  }

  rateTyped(month: MonthOfPay, key: RatePart): boolean {
    return key === 'health' ? month.healthTyped : key === 'pension' ? month.pensionTyped : month.solidarityTyped;
  }

  private rateOf(month: MonthOfPay, key: RatePart): number {
    return key === 'health' ? month.healthRateScaled
      : key === 'pension' ? month.pensionRateScaled : month.solidarityRateScaled;
  }

  partMinor(month: MonthOfPay, key: RatePart): number {
    return key === 'health' ? month.healthMinor : key === 'pension' ? month.pensionMinor : month.solidarityMinor;
  }

  /** A rate typed for the month shows its figure; the usual one shows only as the hint. */
  rateText(key: RatePart, index: number): string {
    const draft = this.drafts().get(`${key}${index}`);
    if (draft !== undefined) return draft;
    const month = this.payMonths()[index];
    return month && this.rateTyped(month, key) ? this.format(this.rateOf(month, key), 'percent') : '';
  }

  /** The rate the law and the kind of work give that month. */
  ratePlaceholder(key: RatePart, index: number): string {
    const month = this.payMonths()[index];
    return month ? this.format(this.rateOf(month, key), 'percent') : '';
  }

  /** Turns the 2027 reform on or off; a cap still at one law's figure moves to the other's. */
  toggleReform(): void {
    this.inputs.update(inputs => withReform(inputs, !underReform(inputs)));
    this.schedule();
  }

  /** Typing a rate makes it that month's own; emptying the box gives back the law's. */
  onRate(key: RatePart, index: number, raw: string): void {
    this.draft(`${key}${index}`, raw);
    const parsed = raw.trim() === '' ? null : this.parse(raw, 'percent');
    if (parsed === null && raw.trim() !== '') return;
    const list = this.rateParts.find(part => part.key === key)!.list;
    this.inputs.update(inputs => {
      const months = Array.from({ length: 12 }, (_, at) => inputs[list]?.[at] ?? null);
      months[index] = parsed;
      return { ...inputs, [list]: months };
    });
    this.schedule();
  }

  private setPay(index: number, value: number | null): void {
    this.inputs.update(inputs => {
      const months = Array.from({ length: 12 }, (_, at) => inputs.monthlySalaryOverridesMinor?.[at] ?? null);
      months[index] = value;
      return { ...inputs, monthlySalaryOverridesMinor: months };
    });
    this.schedule();
  }

  // ---------------------------------------------------------------------------
  // Monthly and extra withholding
  // ---------------------------------------------------------------------------

  /** Each month's withholding as procedimiento 1 works it out. */
  readonly withholding = computed(() => withholdingOf(this.inputs()));

  // ---------------------------------------------------------------------------
  // The payslip, month by month (Jose, 2026-12-24)
  // ---------------------------------------------------------------------------

  /** Each month's payslip as it reaches the account; empty for an independent. */
  readonly payslip = computed(() => payslipOf(this.inputs()));
  /** The net most months share: what the card under the verdict shows first. */
  readonly usualPayslip = computed(() => usualPayslipOf(this.payslip()));
  /** The month of the payslip list that is open, one at a time. */
  readonly payslipOpen = signal<number | null>(null);

  /** What is left free each month once the person's own payments come off its payslip. */
  readonly payslipFree = computed(() => {
    const result = this.result();
    return this.payslip().map(slip => freeOfMonth(slip, result));
  });

  /** The usual month's free figure: the same month the card shows first. */
  readonly usualFree = computed(() => {
    const usual = this.usualPayslip();
    return usual ? this.payslipFree()[usual.month]?.freeMinor ?? null : null;
  });

  /** The months that differ because of the prima or the cesantías' interest, said under the usual one. */
  readonly payslipExtras = computed(() => {
    const months = this.payslip();
    const free = this.payslipFree();
    const lines: { label: string; netMinor: number; freeMinor: number }[] = [];
    const interest = months[0];
    if (interest && interest.interestMinor > 0) {
      lines.push({ label: this.text.payslipInterest, netMinor: interest.netMinor, freeMinor: free[0].freeMinor });
    }
    const june = months[5];
    const december = months[11];
    const withPrima = (month?: PayslipMonth): month is PayslipMonth => !!month && month.primaMinor > 0;
    if (withPrima(june) && withPrima(december) && june.netMinor === december.netMinor) {
      lines.push({ label: this.text.payslipPrimaBoth, netMinor: june.netMinor, freeMinor: free[5].freeMinor });
    } else {
      if (withPrima(june)) lines.push({ label: this.text.payslipJune, netMinor: june.netMinor, freeMinor: free[5].freeMinor });
      if (withPrima(december)) {
        lines.push({ label: this.text.payslipDecember, netMinor: december.netMinor, freeMinor: free[11].freeMinor });
      }
    }
    return lines;
  });

  payslipCountLine(count: number): string {
    return count === 1 ? this.text.payslipCountOne : fill(this.text.payslipCount, { count });
  }

  togglePayslip(index: number): void {
    this.payslipOpen.set(this.payslipOpen() === index ? null : index);
  }

  monthTyped(index: number): boolean {
    const typed = this.inputs().monthlyWithholdingMinor[index];
    return typed !== null && typed !== undefined;
  }

  /** Every month shows its figure: the one typed, else the app's own, ready to be typed over. */
  monthText(index: number): string {
    const draft = this.drafts().get(`month${index}`);
    if (draft !== undefined) return draft;
    return this.format(this.withholding()[index]?.withheldMinor ?? 0, 'money');
  }

  /** Typing a figure makes the month the payslip's; emptying the box gives it back to the app. */
  onMonth(index: number, raw: string): void {
    this.draft(`month${index}`, raw);
    const parsed = raw.trim() === '' ? null : this.parse(raw, 'money');
    if (parsed === null && raw.trim() !== '') return;
    this.setMonth(index, parsed);
  }

  resetMonth(index: number): void {
    this.endDraft(`month${index}`);
    this.setMonth(index, null);
  }

  private setMonth(index: number, value: number | null): void {
    this.inputs.update(inputs => {
      const months = Array.from({ length: 12 }, (_, at) => inputs.monthlyWithholdingMinor[at] ?? null);
      months[index] = value;
      return { ...inputs, monthlyWithholdingMinor: months };
    });
    this.schedule();
  }

  extraText(index: number): string {
    return this.drafts().get(`extra${index}`)
      ?? this.format(this.inputs().extraWithholdingMinor[index] ?? 0, 'money');
  }

  extraLabel(index: number): string {
    return this.inputs().extraWithholdingLabels?.[index] ?? '';
  }

  onExtra(index: number, raw: string): void {
    this.draft(`extra${index}`, raw);
    const parsed = this.parse(raw, 'money');
    if (parsed === null) return;

    this.inputs.update(inputs => {
      const extra = [...inputs.extraWithholdingMinor];
      extra[index] = parsed;
      return { ...inputs, extraWithholdingMinor: extra };
    });
    this.schedule();
  }

  onExtraLabel(index: number, label: string): void {
    this.inputs.update(inputs => {
      const labels = [...(inputs.extraWithholdingLabels ?? ['', '', '', ''])];
      labels[index] = label;
      return { ...inputs, extraWithholdingLabels: labels };
    });
    this.schedule();
  }

  // ---------------------------------------------------------------------------
  // Brought in from the app, as a starting point
  // ---------------------------------------------------------------------------

  /**
   * The income categories with anything recorded in the year, largest first.
   *
   * The person says which one is their salary rather than the app guessing
   * from a name - the same lesson as the default product, which was matched by
   * name for one commit and should never have been.
   */
  async openSalary(): Promise<void> {
    const year = this.year();
    const driver = this.database.driver;

    const [categories, totals] = await Promise.all([
      new CategoriesRepository(driver).list({ kind: 'income' }),
      new TransactionsRepository(driver).totalsByCategory({
        from: `${year}-01-01`, to: `${year}-12-31`,
      }),
    ]);

    const byId = new Map(totals.map(row => [row.category_id, row]));
    this.salaryOptions.set(categories
      .map(category => ({
        id: category.id,
        name: category.name,
        totalMinor: byId.get(category.id)?.total_base_minor ?? 0,
        count: byId.get(category.id)?.count ?? 0,
        icon: category.builtin_icon ?? null,
        customIconId: category.custom_icon_id ?? null,
        color: category.color,
      }))
      .filter(option => option.totalMinor > 0)
      .sort((a, b) => b.totalMinor - a.totalMinor));

    this.salarySheet.set(true);
  }

  /**
   * Spreads what was recorded across the months worked.
   *
   * It is the net, and the form wants the gross, so the notice says so in as
   * many words. What this saves is the typing, not the thinking.
   */
  useSalary(option: SalaryOption): void {
    const months = Math.max(1, this.inputs().monthsWorked || 12);
    const monthly = Math.round(option.totalMinor / months);

    this.inputs.update(inputs => ({ ...inputs, monthlySalaryMinor: monthly }));
    this.endDraft('monthlySalaryMinor');
    this.salaryNotice.set(fill(this.text.salaryUsed, {
      total: this.plain(option.totalMinor), category: option.name, months,
    }));
    this.salarySheet.set(false);
    this.schedule();
  }

  /**
   * The yields this app worked out for the year, and the cashback recorded in
   * it, into rentas de capital (casilla 58). Only the yields count as
   * financial yields, which is what the componente inflacionario of casilla 59
   * is applied to: cashback carries none.
   *
   * Capital, not ganancias ocasionales: interest and financial yields are
   * rentas de capital for a natural person, and a ganancia ocasional is a
   * different kind of event. The withholding goes into the first free extra
   * line, labelled, so it is visibly the app's figure and not the bank's.
   *
   * Approximate twice over, and the notice says so: these are yields as
   * accrued day by day, where the return counts what the bank actually paid;
   * and the bank's own certificate is the figure that goes on the form.
   *
   * The yields are the yields summary's own for the whole year (Jose,
   * 2026-09-25): what the engine worked out, plus the estimate for the months
   * before it began, in pesos at the rate of each day - and nothing from an
   * account of type Inversión, whose return is taxed only when the fund
   * certifies it as realized. That figure is typed into casilla 58 by hand,
   * which is why the notice names those accounts. A month typed from a bank's
   * statement counts as it is, gross and withholding, and an account marked
   * as not the person's own is left out (`yieldsOfTaxYear`).
   */
  async useYields(): Promise<void> {
    const year = await this.yieldsReport.forTaxYear(this.year());
    const cashback = await new YieldsRepository(this.database.driver).yearTotals(this.year());
    const totals = {
      grossMinor: year.workedMinor + year.estimatedMinor + year.fromBankMinor,
      withheldMinor: year.withheldMinor,
      cashbackMinor: cashback.cashbackMinor,
    };
    if (year.workedDays + year.estimatedDays + year.bankMonths === 0 && totals.cashbackMinor === 0) {
      this.yieldsNotice.set(fill(this.text.yieldsNone, { year: this.year() }));
      return;
    }

    if (this.beforeYields() === null) {
      const now = this.inputs();
      this.beforeYields.set({
        capitalIncomeMinor: now.capitalIncomeMinor,
        financialYieldMinor: now.financialYieldMinor,
        extraWithholdingMinor: [...now.extraWithholdingMinor],
        extraWithholdingLabels: now.extraWithholdingLabels ? [...now.extraWithholdingLabels] : now.extraWithholdingLabels,
      });
    }

    const label = this.text.yieldsWithholdingLabel;
    // The line may have been written while the app was in the other language,
    // and bringing the yields in again must land on it rather than on a
    // second line that counts the same withholding twice.
    const ours = new Set([taxWords('es').text.yieldsWithholdingLabel, taxWords('en').text.yieldsWithholdingLabel]);
    this.inputs.update(inputs => {
      const extra = [...inputs.extraWithholdingMinor];
      const labels = [...(inputs.extraWithholdingLabels ?? ['', '', '', ''])];

      let slot = labels.findIndex(one => ours.has(one));
      if (slot < 0) slot = extra.findIndex((value, at) => value === 0 && !labels[at]);
      if (slot >= 0 && totals.withheldMinor > 0) {
        extra[slot] = totals.withheldMinor;
        labels[slot] = label;
      }

      return {
        ...inputs,
        capitalIncomeMinor: totals.grossMinor + totals.cashbackMinor,
        financialYieldMinor: totals.grossMinor,
        extraWithholdingMinor: extra,
        extraWithholdingLabels: labels,
      };
    });

    for (const key of ['capitalIncomeMinor', 'financialYieldMinor']) this.endDraft(key);
    for (let at = 0; at < 4; at++) this.endDraft(`extra${at}`);

    const said = [fill(this.text.yieldsUsed, {
      gross: this.plain(year.workedMinor),
      days: year.workedDays,
      estimated: this.plain(year.estimatedMinor),
      cashback: this.plain(totals.cashbackMinor),
      withheld: this.plain(totals.withheldMinor),
    })];
    // The months typed from the banks' statements are real figures, said apart
    // so the person knows how much of the total is the bank's own (Jose, 2026-12-30).
    if (year.bankMonths > 0) {
      said.push(fill(this.text[year.bankMonths === 1 ? 'yieldsFromBankOne' : 'yieldsFromBank'], {
        amount: this.plain(year.fromBankMinor),
        months: year.bankMonths,
      }));
    }
    // Always said, and without names: every investment account is left out,
    // not only the few that happen to have a product here (Jose, 2026-09-25).
    said.push(this.text.yieldsInvestments);
    this.yieldsNotice.set(said.join(' '));
    this.schedule();
  }

  /**
   * The 4x1000 paid in the year, from the app's own movements (Jose,
   * 2026-12-30): written into its box, which stays typeable, and said under
   * the button so the person can hold it beside the banks' certificates.
   */
  async useGmf(): Promise<void> {
    const paid = await gmfPaidInYear(this.database.driver, this.year());
    if (paid.totalMinor <= 0) {
      this.gmfNotice.set(fill(this.text.gmfNone, { year: this.year() }));
      return;
    }
    this.inputs.update(inputs => ({ ...inputs, gmfPaidMinor: paid.totalMinor }));
    this.endDraft('gmfPaidMinor');
    this.gmfNotice.set(fill(this.text.gmfUsed, { amount: this.plain(paid.totalMinor), accounts: paid.accounts }));
    this.schedule();
  }

  /** Every box the yields button wrote goes back to what it held before. */
  undoYields(): void {
    const before = this.beforeYields();
    if (before === null) return;
    this.inputs.update(inputs => ({ ...inputs, ...before }));
    for (const key of ['capitalIncomeMinor', 'financialYieldMinor']) this.endDraft(key);
    for (let at = 0; at < 4; at++) this.endDraft(`extra${at}`);
    this.beforeYields.set(null);
    this.yieldsNotice.set('');
    this.schedule();
  }

  // ---------------------------------------------------------------------------
  // Formatting
  // ---------------------------------------------------------------------------

  /**
   * The simulation as a spreadsheet shaped like the one it replaced.
   *
   * Formulas, not only figures: a yellow box changed in Excel moves everything
   * that depends on it, which is what made the original worth keeping.
   */
  async downloadExcel(): Promise<void> {
    const name = fill(this.text.excelFile, { year: this.year() });
    // Every box of the form becomes a live formula, which is a second or two
    // of a screen that would otherwise look stuck.
    this.busyLabel.set(this.text.excelWriting);
    await new Promise(resolve => setTimeout(resolve));
    try {
      const book = await withAmountsShown(() => taxWorkbook(this.inputs(), new Date(), this.i18n.language()));
      const saved = await saveFile(new Blob([book], { type: XLSX_MIME }), name);
      if (saved) {
        this.excelNotice.set(fill(this.text.excelSaved, { file: name }));
        this.say(this.i18n.t('ui.tax.saved', { file: name }));
      }
    } catch (error) {
      this.excelNotice.set(error instanceof Error ? error.message : String(error));
      this.info.set(this.excelNotice());
    } finally {
      this.busyLabel.set('');
    }
  }

  /** The verdict's figure: "$ 4.812.000". */
  money(minor: number): string {
    return '$ ' + this.format(minor, 'money');
  }

  /** A figure inside a sentence: whole pesos, no symbol ("401.000"). */
  plain(minor: number): string {
    return this.format(minor, 'money');
  }

  private say(text: string): void {
    this.toast.set(text);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(null), 2600);
  }

  /**
   * A box that reads zero is an empty box: typing replaces it.
   *
   * Every box of the form starts at 0, which is the truth about it and is
   * also what the DIAN form prints. But an input holding "0" treats the next
   * keystroke as a digit after it, so typing 9.000.000 into an untouched box
   * produced 90.000.000 - a mistake worth a fortune on a tax return, and one
   * nobody would look twice at. Selecting what is there means the first
   * keystroke replaces it, and a box someone genuinely wants to keep is left
   * alone by not typing.
   *
   * Whatever the box holds is selected, not only a zero: a figure already
   * entered is replaced in one go too, which is what a spreadsheet does and
   * what the hand expects. Tapping again puts the caret where it was tapped,
   * so editing one digit of a long figure is still there when it is wanted.
   */
  takeOver(target: unknown): void {
    const input = target as { select?: () => void } | null;
    input?.select?.();
  }

  /** A reference percentage, to two decimals: "62,09%", the way it is published. */
  percent(scaled: number): string {
    return `${(scaled / 10_000).toFixed(2).replace('.', ',')}%`;
  }

  /** "Oficial", "Referencia 2025" or "Estimado", for the badge beside a parameter. */
  standingLabel(sourced: Sourced): string {
    if (sourced.standing === 'official') return this.text.standingOfficial;
    if (sourced.standing === 'estimate') return this.text.standingEstimate;
    if (sourced.standing === 'pending') return this.text.standingPending;
    if (borrowedFromLater(sourced, this.year())) {
      return fill(this.text.standingLater, { year: sourced.fromYear });
    }
    return fill(this.text.standingReference, { year: sourced.fromYear });
  }

  /** Where a parameter came from, in the language the screen is read in. */
  sourceOf(sourced: Sourced): string {
    return sourceIn(sourced, this.i18n.language());
  }

  /** True when a figure from a later year is standing in for this one. */
  fromLater(sourced: Sourced): boolean {
    return borrowedFromLater(sourced, this.year());
  }

  /**
   * The warning above the list, naming the figures it is actually about.
   *
   * It used to name the UVT and the minimum wage whichever figure was
   * borrowed. On 2024 both of those are official - the screen says so, in
   * green - and the borrowed one is the inflationary component, so the
   * warning was telling Jose to correct by hand two boxes that were right.
   */
  readonly laterWarning = computed(() => {
    const p = this.parameters();
    const names = [
      [p.uvt, this.text.refUvt],
      [p.minimumWage, this.text.refMinimumWage],
      [p.inflationary, this.text.refInflationary],
    ] as const;

    const missing = names
      .filter(([sourced]) => borrowedFromLater(sourced, this.year()))
      .map(([, name]) => this.inSentence(name));

    if (missing.length === 0) return '';

    const what = missing.length === 1
      ? missing[0]
      : missing.slice(0, -1).join(', ') + ` ${this.text.and} ` + missing[missing.length - 1];
    return fill(this.text.laterWarning, { what });
  });
  /**
   * A name as it reads inside a sentence.
   *
   * Spanish lowercases it whole, as it always has. English lowercases only the
   * first letter and leaves an acronym alone: "UVT" stays "UVT".
   */
  private inSentence(name: string): string {
    if (this.i18n.language() === 'es') return name.toLocaleLowerCase('es');
    return name === name.toUpperCase() ? name : name.charAt(0).toLowerCase() + name.slice(1);
  }

  /** The same question about the whole year, for the warning above the list. */
  readonly anyFromLater = computed(() => {
    const p = this.parameters();
    return [p.uvt, p.minimumWage, p.inflationary].some(one => borrowedFromLater(one, this.year()));
  });

  fill(template: string, values: Record<string, string | number>): string {
    return fill(template, values);
  }

  /**
   * A figure for a box.
   *
   * Money typed in is shown without a symbol and, when it is whole pesos,
   * without decimals - "22.761.765" is what a payslip says. Computed money
   * keeps the symbol, since it is a result to read rather than a field to
   * edit.
   */
  /**
   * A money field regroups by thousands as it is typed, as the figures around
   * it are shown; any other field is left as typed.
   */
  typed(target: EventTarget | null, format: FieldFormat): string {
    const input = target as HTMLInputElement;
    if (format !== 'money') return input.value;
    const grouped = groupTypedAmount(input.value);
    if (grouped !== input.value) input.value = grouped;
    return grouped;
  }

  private format(value: number, format: FieldFormat, computedValue = false): string {
    if (format === 'money') {
      // The simulator stands apart: its boxes are typed in, never hidden.
      if (value % 100 === 0) return formatMoney(value / 100, 'COP', { minorUnits: 0, withSymbol: false, shown: true });
      return formatMoney(value, 'COP', { withSymbol: false, shown: true });
    }
    if (format === 'percent') {
      const percent = value / 10_000;
      return `${Number(percent.toFixed(4)).toString().replace('.', ',')}${computedValue ? '%' : ''}`;
    }
    if (format === 'uvt') {
      return value.toLocaleString('es-CO', { maximumFractionDigits: computedValue ? 2 : 0 });
    }
    return String(value);
  }

  /** What was typed, or null while it is not a figure yet. */
  private parse(raw: string, format: FieldFormat): number | null {
    const text = raw.trim();
    if (text === '') return 0;

    try {
      if (format === 'money') return parseTypedAmountToMinor(text);
      if (format === 'percent') return parsePercentToScaled(text);
    } catch {
      return null;
    }

    const digits = text.replace(/[.\s]/g, '');
    if (!/^\d+$/.test(digits)) return null;
    const whole = Number(digits);
    return format === 'count' && whole > 99 ? 99 : whole;
  }
}

type RatePart = 'health' | 'pension' | 'solidarity';

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in values ? String(values[name]) : whole);
}
