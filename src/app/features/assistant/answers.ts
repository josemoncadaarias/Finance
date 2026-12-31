/**
 * The assistant's answers about the whole picture (Jose, 2026-10-19, mockups
 * `40b`-`40j`): how a period goes, where the money went, what is owed, which
 * debt to pay first, what paying more would do, what is due, what one has,
 * how the caps and goals go.
 *
 * Each answer is a sentence and a card made of plain pieces - a heading, a
 * line with its figure, a numbered step, a row with its icon, a note, buttons
 * that go somewhere - so it can be kept in the conversation's history as it
 * is. Every figure comes from `AssistantService`, which reads what the rest
 * of the app already works out.
 *
 * Every word is said whole and plainly (Jose, 2026-10-19: "siempre hay que
 * ser muy claros"): what a figure is stands beside it, a comparison names
 * what it compares, and no step leaves its "before what?" unsaid.
 */

import type { TranslationKey } from '../../core/i18n/translations';
import type { Period } from '../../core/filters/period';
import type { Slice } from '../../features/movements/group-movements';
import type { AccountRow } from '../../core/database/types';
import type { LimitView } from '../../core/limits/limits.service';
import type { GoalView } from '../../core/goals/goals.service';
import type { DebtView, PeriodPicture, Picture, RecurringPicture, YieldsPicture } from '../../core/assistant/assistant.service';
import { advise, interestThisMonth, monthAfter, payMore, type DebtIn } from '../../core/assistant/debts-advice';
import { perDay } from '../../core/assistant/free-money';
import { perDayOf, type SpendRoom } from '../../core/assistant/spend-room';
import { CUSHION_MONTHS, weighBig, type BigRoom } from '../../core/assistant/big-purchase';
import { EA_SCALE } from '../../core/loans/schedule';
import type { Movement } from '../../features/movements/group-movements';
import { everyMonths, monthsBetween, nextInMonths, type NoteMatches, type NoteRow } from '../../core/assistant/note-search';
import { fold } from '../../core/assistant/read-phrase';
import { stillToPay, type FixedPayment } from '../../core/assistant/recurring';
import { GUIDE_TOPICS, type GuideTopic } from '../../core/assistant/guide';
import type { Totals, Valued } from '../../core/stocks/positions';

export type Tone = 'ok' | 'warn' | 'bad' | 'plain';

/** One piece of an answer's card. Text may carry "**" around what is said in bold. */
export interface RichBlock {
  lab?: string;
  line?: { k: string; v: string; cls?: string };
  step?: { n: number; color: string; title: string; lines: string[] };
  row?: { icon: string; color: string; round: boolean; title: string; value: string; lines: string[];
    /** The category's or account's own picture, and the seed of its colour (Jose, 2026-11-11: rows showed a generic icon). */
    customId?: number | null; seed?: number | null };
  ranked?: { icon: string | null; customId: number | null; color: string | null; seed: number | null; name: string; amount: string; pct: number; change: string; cls: string };
  note?: string;
  /** A movement: the whole row opens it in the one movement form (41b-41g). */
  mov?: MovBlock;
  /** A section that opens: its title says what and how many; nothing is left out of the answer. */
  fold?: { title: string; blocks: RichBlock[]; open?: boolean };
  /** The row is a category: tapping it lists that category's movements on Inicio. */
  open?: OpenCategory;
  /** A fixed payment still to pay: tapping the row opens the one movement form filled in, as the "+" does. */
  fixed?: FixedPayment;
}

/** A category's movements over a period, every account: what a category row opens. */
export interface OpenCategory {
  category: string;
  period: Period;
}

/** The whole months looked at up to today, for a row read over several months. */
function monthsUpToToday(today: string, months: number): Period {
  const [y, m] = today.split('-').map(Number);
  const start = new Date(Date.UTC(y, m - 1 - months, 1));
  return { kind: 'range', from: start.toISOString().slice(0, 10), to: today };
}

/** A movement inside an answer, as plain data so it survives in the history. */
export interface MovBlock {
  /** The transaction it opens. */
  id: number;
  icon: string | null;
  customId: number | null;
  color: string | null;
  seed: number | null;
  title: string;
  sub: string;
  amount: string;
  cls: string;
  /** The note shown whole, with the words that matched marked. */
  note?: { text: string; hit: boolean }[];
}

/** Where a button goes. Plain data, so it survives in the history. */
export interface RichButton {
  label: string;
  ghost: boolean;
  route?: string[];
  query?: Record<string, string>;
  /** Opens the transfer form into this account, with this amount. */
  transferTo?: { accountId: number; amountMinor: number };
  /** Opens the report on this period, every account. */
  report?: Period;
  /** Opens this category's movements on Inicio. */
  category?: OpenCategory;
  /** Opens the movement form of that kind, the statement reader, or the "+" sheet. */
  compose?: 'expense' | 'income' | 'transfer' | 'statement' | 'plus';
}

export interface RichCard {
  kind: 'rich';
  tone: Tone;
  band: string | null;
  blocks: RichBlock[];
  buttons: RichButton[];
}

export interface Said {
  key: TranslationKey;
  values: Record<string, string | number>;
  /** Several phrases said as one, already in words: used instead of the key. */
  text?: string;
}

/** "a, b y c", each name once. */
export function names(s: Speech, list: readonly string[]): string {
  const once = [...new Set(list)];
  if (once.length <= 1) return once.join('');
  return `${once.slice(0, -1).join(', ')}${s.t('ai.due.and')}${once[once.length - 1]}`;
}

/** What an answer needs from the page: words and figures, in the app's language. */
export interface Speech {
  t: (key: TranslationKey, values?: Record<string, string | number>) => string;
  pesos: (minor: number) => string;
  /** "25 de octubre". */
  date: (iso: string) => string;
  /** "enero de 2027" from "2027-01". */
  month: (yyyyMm: string) => string;
  today: string;
}

export interface Answer {
  said: Said;
  card: RichCard | null;
  /** Chips to offer, as sentences the person could say next. */
  next: TranslationKey[];
  /** More to offer, already in words: "¿Cuánto me ha costado la moto?". */
  ask?: string[];
}

const COLORS = { yel: '#f5b544', pur: '#a07cff', org: '#ff8a4c', cya: '#38bdf8', blu: '#6378ff', grn: '#34c98b', red: '#ff6b6b' };
const STEP_COLORS = [COLORS.yel, COLORS.pur, COLORS.org, COLORS.cya, COLORS.blu];

const rate = (scaled: number) => `${new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 }).format(scaled * 100 / EA_SCALE)} %`;
const card = (blocks: RichBlock[], buttons: RichButton[] = [], tone: Tone = 'plain', band: string | null = null): RichCard =>
  ({ kind: 'rich', tone, band, blocks, buttons });

// ---------------------------------------------------------------------------
// "¿Cómo voy este mes?" (40b)
// ---------------------------------------------------------------------------

export function howAmI(s: Speech, pic: PeriodPicture, picture: Picture | null, limits: readonly LimitView[]): Answer {
  const saved = pic.inMinor - pic.outMinor;
  const blocks: RichBlock[] = [
    { lab: s.t('ai.period.span', { label: pic.label, from: s.date(pic.from), to: s.date(pic.to) }) },
    { line: { k: s.t('ai.period.in'), v: `+${s.pesos(pic.inMinor)}`, cls: 'ui-g' } },
    { line: { k: s.t('ai.period.out'), v: `−${s.pesos(pic.outMinor)}`, cls: 'ui-r' } },
    { line: { k: s.t(saved >= 0 ? 'ai.period.leftUp' : 'ai.period.leftDown'), v: s.pesos(Math.abs(saved)), cls: saved >= 0 ? 'ui-g' : 'ui-r' } },
  ];
  let said: Said = saved >= 0
    ? { key: 'ai.period.answerUp', values: { label: pic.label, in: s.pesos(pic.inMinor), out: s.pesos(pic.outMinor), saved: s.pesos(saved) } }
    : { key: 'ai.period.answerDown', values: { label: pic.label, in: s.pesos(pic.inMinor), out: s.pesos(pic.outMinor), short: s.pesos(-saved) } };

  if (pic.before && pic.before.outMinor > 0) {
    const b = pic.before;
    const change = Math.round((pic.outMinor - b.outMinor) * 100 / b.outMinor);
    blocks.push({ lab: s.t(pic.partial ? 'ai.period.vsSameDays' : 'ai.period.vs', { label: b.label }) });
    blocks.push({ line: { k: s.t('ai.period.spentIn', { label: b.label }), v: s.pesos(b.outMinor) } });
    blocks.push({ line: { k: s.t('ai.period.spentIn', { label: pic.label }), v: s.pesos(pic.outMinor) } });
    blocks.push({ line: { k: s.t('ai.period.difference'),
      v: change === 0 ? s.t('ai.period.same') : s.t(change < 0 ? 'ai.period.less' : 'ai.period.more', { pct: Math.abs(change) }),
      cls: change < 0 ? 'ui-g' : change > 0 ? 'ui-y' : '' } });
    const moves = categoryChanges(pic.slices, b.slices);
    if (moves.up) blocks.push({ line: { k: s.t('ai.period.up'), v: `${moves.up.label} · +${s.pesos(moves.up.by)}`, cls: 'ui-y' } });
    if (moves.down) blocks.push({ line: { k: s.t('ai.period.down'), v: `${moves.down.label} · −${s.pesos(moves.down.by)}`, cls: 'ui-g' } });
    said = { key: saved >= 0 ? 'ai.period.answerUpVs' : 'ai.period.answerDownVs',
      values: { ...said.values, pct: Math.abs(change), than: b.label,
        how: s.t(change <= 0 ? 'ai.period.howLess' : 'ai.period.howMore', { pct: Math.abs(change), than: b.label }) } };
  }

  // The caps and what is left: only about the month running now.
  const current = pic.partial && pic.period.kind === 'month';
  if (current && limits.length > 0) {
    blocks.push({ lab: s.t('ai.period.caps') });
    const tight = limits.filter(l => l.status.state === 'close' || l.status.state === 'passed' || l.status.state === 'fast');
    for (const l of tight) {
      blocks.push({ line: { k: l.name, v: s.t('ai.period.capUsed', { pct: l.status.percent }), cls: l.status.state === 'passed' ? 'ui-r' : 'ui-y' } });
    }
    blocks.push({ line: { k: s.t(tight.length > 0 ? 'ai.period.capsOthers' : 'ai.period.capsAll'), v: s.t('ai.period.capsFine'), cls: 'ui-g' } });
  }
  if (current && picture) {
    const f = picture.free;
    // Where the free money comes from, line by line (Jose, 2026-10-20: 239
    // million said alone read as a mistake).
    const minus = (minor: number) => minor > 0 ? `−${s.pesos(minor)}` : s.pesos(0);
    blocks.push({ lab: s.t('ai.period.rest', { end: s.date(f.monthEnd) }) });
    blocks.push({ line: { k: s.t('ai.money.accounts'), v: s.pesos(f.inAccountsMinor) } });
    if (f.inGoalsMinor > 0) blocks.push({ line: { k: s.t('ai.money.inGoals'), v: minus(f.inGoalsMinor) } });
    blocks.push({ line: { k: s.t('ai.money.payments'), v: minus(f.paymentsMinor) } });
    blocks.push({ line: { k: s.t('ai.money.goals'), v: minus(f.goalsMonthMinor) } });
    blocks.push({ line: { k: s.t('ai.money.free'), v: s.pesos(Math.max(0, f.freeMinor)), cls: f.freeMinor > 0 ? 'ui-g' : 'ui-r' } });
    blocks.push({ line: { k: s.t(f.daysLeft === 1 ? 'ai.period.perDay.one' : 'ai.period.perDay', { count: f.daysLeft }), v: s.pesos(perDay(f.freeMinor, f.daysLeft)) } });
    blocks.push({ note: s.t('ai.money.left') });
  }
  return {
    said,
    card: card(blocks, [{ label: s.t('ai.period.report'), ghost: true, report: pic.period }]),
    next: ['ai.next.top', 'ai.next.lastMonth', 'ai.next.year'],
  };
}

/** The category that grew most and the one that fell most, against the period before. */
function categoryChanges(now: readonly Slice[], before: readonly Slice[]): { up: { label: string; by: number } | null; down: { label: string; by: number } | null } {
  const was = new Map(before.map(sl => [sl.label, sl.amountMinor]));
  const is = new Map(now.map(sl => [sl.label, sl.amountMinor]));
  let up: { label: string; by: number } | null = null;
  let down: { label: string; by: number } | null = null;
  for (const label of new Set([...was.keys(), ...is.keys()])) {
    const by = (is.get(label) ?? 0) - (was.get(label) ?? 0);
    if (by > 0 && (!up || by > up.by)) up = { label, by };
    if (by < 0 && (!down || -by > down.by)) down = { label, by: -by };
  }
  return { up, down };
}

// ---------------------------------------------------------------------------
// "¿En qué gasté más?" (40c)
// ---------------------------------------------------------------------------

export function topSpending(s: Speech, pic: PeriodPicture): Answer {
  if (pic.slices.length === 0) return { said: { key: 'ai.top.none', values: { label: pic.label } }, card: null, next: ['ai.next.howAmI'] };
  const top = pic.slices.slice(0, 5);
  const was = new Map((pic.before?.slices ?? []).map(sl => [sl.label, sl.amountMinor]));
  const first = top[0].amountMinor;
  const blocks: RichBlock[] = [{ lab: s.t('ai.top.span', { label: pic.label, total: s.pesos(pic.outMinor) }) }];
  for (const sl of top) {
    const before = was.get(sl.label);
    const change = before === undefined || before <= 0 ? null : Math.round((sl.amountMinor - before) * 100 / before);
    blocks.push({ ranked: {
      icon: sl.icon, customId: sl.customIconId, color: sl.color ?? null, seed: sl.seed ?? null, name: sl.label,
      amount: s.pesos(sl.amountMinor), pct: Math.max(4, Math.round(sl.amountMinor * 100 / first)),
      change: change === null ? (pic.before ? s.t('ai.top.new') : '') : change === 0 ? s.t('ai.top.same') : `${change > 0 ? '+' : '−'}${Math.abs(change)} %`,
      cls: change === null ? 'mu' : change > 0 ? 'ui-r' : change < 0 ? 'ui-g' : 'mu',
    }, open: { category: sl.label, period: pic.period } });
  }
  const rest = pic.slices.slice(5);
  if (rest.length > 0) blocks.push({ note: s.t('ai.top.more', { count: rest.length, amount: s.pesos(rest.reduce((sum, sl) => sum + sl.amountMinor, 0)) }) });
  if (pic.before) blocks.push({ note: s.t(pic.partial ? 'ai.top.vsSameDays' : 'ai.top.vs', { label: pic.before.label }) });
  blocks.push({ note: s.t('ai.open.hint') });
  const moves = pic.before ? categoryChanges(pic.slices, pic.before.slices) : { up: null };
  return {
    said: moves.up
      ? { key: 'ai.top.answerGrew', values: { label: pic.label, name: top[0].label, amount: s.pesos(first), grew: moves.up.label, than: pic.before!.label } }
      : { key: 'ai.top.answer', values: { label: pic.label, name: top[0].label, amount: s.pesos(first) } },
    card: card(blocks, [{ label: s.t('ai.top.all'), ghost: true, report: pic.period }]),
    next: ['ai.next.howAmI', 'ai.next.lastMonth'],
  };
}

// ---------------------------------------------------------------------------
// "¿Cuánto debo?" (40d)
// ---------------------------------------------------------------------------

function rateLine(s: Speech, d: DebtView): string {
  if (d.rateScaled === null) return s.t('ai.debts.noRate');
  if (d.rateFrom === 'reference') return s.t('ai.debts.rateReference', { rate: rate(d.rateScaled), month: s.month(d.referenceMonth ?? '') });
  return s.t('ai.debts.rate', { rate: rate(d.rateScaled) });
}

function debtRow(s: Speech, d: DebtView): RichBlock {
  const lines: string[] = [];
  if (d.kind === 'card') {
    if (d.statementLeftMinor > 0 && d.dueOn) {
      lines.push(s.t(d.dueOn < s.today ? 'ai.debts.statementLate' : 'ai.debts.statement', { amount: s.pesos(d.statementLeftMinor), date: s.date(d.dueOn) }));
    }
    const charged = interestThisMonth(d);
    lines.push(`${rateLine(s, d)} · ${charged === 0 && d.dueOn && d.dueOn >= s.today
      ? s.t('ai.debts.noInterestIfPaid', { date: s.date(d.dueOn) })
      : charged === 0 ? s.t('ai.debts.noInterest')
      : s.t('ai.debts.monthInterest', { amount: s.pesos(charged) })}`);
  } else {
    lines.push(`${rateLine(s, d)} · ${s.t('ai.debts.installments', { count: d.installmentsLeft, amount: s.pesos(d.nextMinor) })}`);
    if (d.interestLeftMinor > 0) lines.push(s.t('ai.debts.interestLeft', { amount: s.pesos(d.interestLeftMinor) }));
  }
  return { row: { icon: d.account.builtin_icon ?? (d.kind === 'card' ? 'card-outline' : 'cash-outline'), color: d.account.color ?? COLORS.yel,
      customId: d.account.custom_icon_id ?? null, seed: d.account.id,
    round: d.kind === 'card', title: d.name, value: s.pesos(d.balanceMinor), lines } };
}

export function debts(s: Speech, list: readonly DebtView[]): Answer {
  if (list.length === 0) return { said: { key: 'ai.debts.none', values: {} }, card: null, next: ['ai.next.howAmI'] };
  const total = list.reduce((sum, d) => sum + d.balanceMinor, 0);
  const cards = list.filter(d => d.kind === 'card');
  const loans = list.filter(d => d.kind === 'loan');
  const interest = list.map(d => ({ d, i: interestThisMonth(d) }));
  const interestTotal = interest.reduce((sum, x) => sum + x.i, 0);
  const most = [...interest].sort((a, b) => b.i - a.i)[0];
  const blocks: RichBlock[] = [];
  if (cards.length > 0) blocks.push({ line: { k: s.t('ai.debts.cards', { count: cards.length }), v: s.pesos(cards.reduce((sum, d) => sum + d.balanceMinor, 0)) } });
  if (loans.length > 0) blocks.push({ line: { k: s.t('ai.debts.loans', { count: loans.length }), v: s.pesos(loans.reduce((sum, d) => sum + d.balanceMinor, 0)) } });
  blocks.push({ line: { k: s.t('ai.debts.interestMonth'), v: s.pesos(interestTotal), cls: 'ui-r' } });
  for (const d of [...list].sort((a, b) => a.balanceMinor - b.balanceMinor)) blocks.push(debtRow(s, d));
  const ref = list.find(d => d.rateFrom === 'reference');
  if (ref) blocks.push({ note: s.t('ai.debts.referenceNote', { month: s.month(ref.referenceMonth ?? '') }) });
  const mostly = interestTotal > 0 && most.i * 100 / interestTotal >= 60 && list.length > 1;
  return {
    said: { key: interestTotal === 0 ? (list.length === 1 ? 'ai.debts.answerOneNoInterest' : 'ai.debts.answerNoInterest')
      : mostly ? 'ai.debts.answerMostly' : list.length === 1 ? 'ai.debts.answerOne' : 'ai.debts.answer',
      values: { total: s.pesos(total), count: list.length, interest: s.pesos(interestTotal), name: most?.d.name ?? '' } },
    card: card(blocks, [{ label: s.t('ai.debts.see'), ghost: true, route: ['/debts'] }]),
    next: ['ai.next.payFirst', 'ai.next.due'],
  };
}

// ---------------------------------------------------------------------------
// "¿Qué deuda pago primero?" (40e)
// ---------------------------------------------------------------------------

export function payFirst(s: Speech, list: readonly DebtView[], freeMinor: number, leftOverMinor: number): Answer {
  if (list.length === 0) return { said: { key: 'ai.debts.none', values: {} }, card: null, next: ['ai.next.howAmI'] };
  const free = Math.max(0, freeMinor);
  const advice = advise(list, leftOverMinor, free);
  // A card whose statement is first is said once: paying its statement is its step.
  const a = { ...advice, order: advice.order.filter(o => !advice.statements.includes(o.debt)) };
  const view = (d: DebtIn) => list.find(x => x.kind === d.kind && x.id === d.id)!;
  const blocks: RichBlock[] = [{ lab: s.t('ai.first.order') }];
  let n = 1;
  for (const st of a.statements) {
    const d = view(st);
    blocks.push({ step: { n, color: STEP_COLORS[(n - 1) % STEP_COLORS.length],
      title: s.t('ai.first.statementTitle', { name: d.name, amount: s.pesos(d.statementLeftMinor) }),
      lines: [s.t(d.dueOn && d.dueOn < s.today ? 'ai.first.statementLate' : 'ai.first.statementBy', { date: s.date(d.dueOn ?? s.today) }),
        s.t('ai.first.statementWhy', { rate: rate(d.rateScaled ?? 0) })] } });
    n++;
  }
  a.order.forEach((o, i) => {
    const d = view(o.debt);
    const lines = [s.t(i === 0 ? 'ai.first.highest' : 'ai.first.rate', { rate: rate(d.rateScaled!) }),
      o.months === 0 ? s.t('ai.first.finishNow')
        : s.t('ai.first.finishIn', { count: o.months, save: s.pesos(leftOverMinor) })];
    if (o.savingTodayMinor > 0) lines.push(s.t('ai.first.saveToday', { amount: s.pesos(o.savingTodayMinor) }));
    if (d.kind === 'loan') lines.push(s.t('ai.first.askTerm'));
    blocks.push({ step: { n, color: STEP_COLORS[(n - 1) % STEP_COLORS.length], title: `${d.name} · ${s.pesos(d.balanceMinor)}`, lines } });
    n++;
  });
  if (a.apart.length > 0) {
    blocks.push({ lab: s.t('ai.first.apart') });
    for (const x of a.apart) {
      const d = view(x.debt);
      blocks.push({ row: { icon: d.account.builtin_icon ?? 'cash-outline', color: d.account.color ?? COLORS.cya,
      customId: d.account.custom_icon_id ?? null, seed: d.account.id, round: d.kind === 'card',
        title: `${d.name} · ${s.pesos(d.balanceMinor)}`, value: '',
        lines: [leftOverMinor > 0 ? s.t('ai.first.tooBig', { save: s.pesos(leftOverMinor) }) : s.t('ai.first.nothingLeft'), s.t('ai.first.keepPaying', { rate: rate(d.rateScaled!) })] } });
    }
  }
  // The other way people pay debts: the smallest first (Jose, 2026-10-22).
  const snow = advise(list, leftOverMinor, free, 'balance');
  const snowOrder = snow.order.filter(o => !snow.statements.includes(o.debt));
  const sameOrder = snowOrder.map(o => o.debt.id).join() === a.order.map(o => o.debt.id).join();
  if (snowOrder.length > 1 && !sameOrder) {
    blocks.push({ lab: s.t('ai.first.snowball') });
    snowOrder.forEach((o, i) => blocks.push({ line: { k: `${i + 1}. ${view(o.debt).name}`,
      v: o.months === 0 ? s.t('ai.first.snowballNow') : s.t(o.months === 1 ? 'ai.first.snowballMonth' : 'ai.first.snowballMonths', { count: o.months }) } }));
    blocks.push({ note: s.t('ai.first.snowballNote') });
  }
  const referenced = list.filter(x => x.rateFrom === 'reference');
  if (referenced.length > 0) {
    blocks.push({ note: s.t(referenced.length === 1 ? 'ai.first.reference' : 'ai.first.referenceMany', {
      name: referenced[0].name, names: names(s, referenced.map(d => d.name)),
      month: s.month(referenced[0].referenceMonth ?? ''), rate: rate(referenced[0].rateScaled!) }) });
  }
  blocks.push({ note: s.t('ai.first.disclaimer') });

  const buttons: RichButton[] = [];
  const st = a.statements[0];
  if (st) buttons.push({ label: s.t('ai.first.payStatement'), ghost: false, route: ['/debts', String(st.id)], query: { pay: '1' } });
  const top = a.order[0]?.debt;
  if (top) buttons.push({ label: s.t('ai.first.payTo', { name: top.name }), ghost: buttons.length > 0,
    route: top.kind === 'loan' ? ['/debts', 'loan', String(top.id)] : ['/debts', String(top.id)] });
  // The whole plan, with the extra chosen and both orders (48l).
  if (list.length > 1) buttons.push({ label: s.t('ai.first.plan'), ghost: buttons.length > 0, route: ['/debts', 'plan'] });

  let said: Said;
  const firstOrder = a.order[0];
  if (st && firstOrder) said = { key: 'ai.first.answerBoth', values: { card: st.name, name: firstOrder.debt.name } };
  else if (st) said = { key: 'ai.first.answerStatement', values: { card: st.name } };
  else if (firstOrder) said = { key: 'ai.first.answerDebt', values: { name: firstOrder.debt.name } };
  else {
    const highest = [...list].filter(d => d.rateScaled !== null).sort((x, y) => y.rateScaled! - x.rateScaled!)[0];
    said = { key: 'ai.first.answerNone', values: { name: highest?.name ?? list[0].name } };
  }
  return { said, card: card(blocks, buttons), next: ['ai.next.payMore', 'ai.next.debts'] };
}

// ---------------------------------------------------------------------------
// "¿Y si abono X al mes?" (40f)
// ---------------------------------------------------------------------------

export function payMoreAnswer(s: Speech, list: readonly DebtView[], extraMinor: number, leftOverMinor: number): Answer {
  const loans = list.filter(d => d.kind === 'loan' && d.rateScaled !== null && d.installmentMinor > 0);
  if (loans.length === 0) return { said: { key: 'ai.more.noLoans', values: {} }, card: null, next: ['ai.next.payFirst'] };
  const a = advise(loans, leftOverMinor + extraMinor);
  let order: DebtIn[] = a.order.map(o => o.debt);
  if (order.length === 0) order = [...loans].sort((x, y) => y.rateScaled! - x.rateScaled!);
  const plan = payMore(order, extraMinor);
  const blocks: RichBlock[] = [{ lab: s.t('ai.more.how') }];
  plan.results.forEach((r, i) => {
    const lines = i === 0
      ? [s.t('ai.more.firstGoes', { amount: s.pesos(extraMinor), name: r.debt.name })]
      : [s.t('ai.more.thenGoes', { prev: plan.results[i - 1].debt.name, amount: s.pesos(extraMinor), name: r.debt.name })];
    lines.push(r.endless
      ? s.t('ai.more.endsNow', { month: s.month(monthAfter(s.today, r.monthsAfter)) })
      : s.t('ai.more.ends', { month: s.month(monthAfter(s.today, r.monthsAfter)), before: s.month(monthAfter(s.today, r.monthsBefore)) }));
    blocks.push({ step: { n: i + 1, color: STEP_COLORS[i % STEP_COLORS.length],
      title: s.t(i === 0 ? 'ai.more.first' : 'ai.more.then', { name: r.debt.name }), lines } });
  });
  const others = loans.filter(d => !plan.results.some(r => r.debt.id === d.id));
  if (others.length > 0) {
    blocks.push({ step: { n: plan.results.length + 1, color: COLORS.cya, title: s.t('ai.more.othersTitle'),
      lines: [s.t('ai.more.others', { names: names(s, others.map(d => d.name)) })] } });
  }
  blocks.push({ lab: s.t('ai.more.saved') });
  for (const r of plan.results) blocks.push({ line: { k: s.t('ai.more.in', { name: r.debt.name }), v: s.pesos(Math.max(0, r.interestBeforeMinor - r.interestAfterMinor)), cls: 'ui-g' } });
  blocks.push({ line: { k: s.t('ai.more.total'), v: s.pesos(plan.savedMinor), cls: 'ui-g' } });
  blocks.push({ note: s.t(leftOverMinor >= extraMinor ? 'ai.more.canPay' : 'ai.more.cannotPay', { save: s.pesos(leftOverMinor), amount: s.pesos(extraMinor) }) });
  return {
    said: { key: 'ai.more.answer', values: { amount: s.pesos(extraMinor), saved: s.pesos(plan.savedMinor) } },
    card: card(blocks),
    next: ['ai.next.payFirst', 'ai.next.debts'],
  };
}

// ---------------------------------------------------------------------------
// "¿Qué pagos tengo este mes?" (40h)
// ---------------------------------------------------------------------------

export interface DueIn {
  name: string;
  kind: 'card' | 'loan';
  id: number;
  amountMinor: number;
  dueOn: string;
  from: AccountRow | null;
  icon: string | null;
  color: string | null;
  customId?: number | null;
  seed?: number | null;
}

export function due(s: Speech, payments: readonly DueIn[], holds: ReadonlyMap<number, number>, monthEnd: string): Answer {
  if (payments.length === 0) return { said: { key: 'ai.due.none', values: { end: s.date(monthEnd) } }, card: null, next: ['ai.next.howAmI'] };
  const total = payments.reduce((sum, p) => sum + p.amountMinor, 0);
  const late = payments.filter(p => p.dueOn < s.today);
  const blocks: RichBlock[] = [];
  for (const p of payments) {
    const when = s.t(p.dueOn < s.today ? 'ai.due.late' : 'ai.due.on', { date: s.date(p.dueOn) });
    blocks.push({ row: { icon: p.icon ?? (p.kind === 'card' ? 'card-outline' : 'cash-outline'), color: p.color ?? COLORS.yel, round: p.kind === 'card',
      customId: p.customId ?? null, seed: p.seed ?? null,
      title: p.name, value: s.pesos(p.amountMinor),
      lines: [p.from ? s.t('ai.due.from', { when, account: p.from.name }) : when] } });
  }
  // Each account the payments leave from: does it hold enough?
  const byAccount = new Map<number, { account: AccountRow; outMinor: number; names: string[]; firstOn: string }>();
  for (const p of payments) {
    if (!p.from) continue;
    const at = byAccount.get(p.from.id) ?? { account: p.from, outMinor: 0, names: [], firstOn: p.dueOn };
    at.outMinor += p.amountMinor;
    at.names.push(p.name);
    if (p.dueOn < at.firstOn) at.firstOn = p.dueOn;
    byAccount.set(p.from.id, at);
  }
  let short: { account: AccountRow; minor: number; firstOn: string } | null = null;
  if (byAccount.size > 0) {
    blocks.push({ lab: s.t('ai.due.enough') });
    for (const at of byAccount.values()) {
      const has = holds.get(at.account.id) ?? 0;
      const lacks = at.outMinor - has;
      const lines = [s.t(at.names.length > 1 ? 'ai.due.leaves' : 'ai.due.leavesOne',
        { has: s.pesos(Math.max(0, has)), out: s.pesos(at.outMinor), names: names(s, at.names) })];
      lines.push(lacks > 0 ? s.t('ai.due.lacks', { amount: s.pesos(lacks), date: s.date(at.firstOn < s.today ? s.today : at.firstOn) }) : s.t('ai.due.reaches'));
      blocks.push({ row: { icon: at.account.builtin_icon ?? 'wallet-outline', color: at.account.color ?? COLORS.blu,
      customId: at.account.custom_icon_id ?? null, seed: at.account.id, round: true, title: at.account.name, value: '', lines } });
      if (lacks > 0 && (!short || lacks > short.minor)) short = { account: at.account, minor: lacks, firstOn: at.firstOn };
    }
  }
  const text = [
    s.t('ai.due.answer', { count: payments.length, end: s.date(monthEnd), total: s.pesos(total) }),
    late.length > 0 ? s.t('ai.due.latePart', { count: late.length }) : '',
    short ? s.t('ai.due.shortPart', { account: short.account.name }) : '',
  ].filter(Boolean).join(' ');
  const buttons: RichButton[] = short
    ? [{ label: s.t('ai.due.move', { account: short.account.name }), ghost: false, transferTo: { accountId: short.account.id, amountMinor: short.minor } }]
    : [{ label: s.t('ai.debts.see'), ghost: true, route: ['/debts'] }];
  return {
    said: { key: 'ai.due.answer', values: {}, text },
    card: card(blocks, buttons, short ? 'warn' : 'plain', short ? s.t('ai.due.band', { account: short.account.name, amount: s.pesos(short.minor) }) : null),
    next: ['ai.next.payFirst', 'ai.next.free'],
  };
}

// ---------------------------------------------------------------------------
// "¿Cuánto tengo?" (40i)
// ---------------------------------------------------------------------------

export function have(s: Speech, h: { haveMinor: number; oweMinor: number; haveCount: number; oweCount: number; worthMinor: number }): Answer {
  const blocks: RichBlock[] = [
    { line: { k: s.t('ai.have.have', { count: h.haveCount }), v: s.pesos(h.haveMinor), cls: 'ui-g' } },
    { line: { k: s.t('ai.have.owe', { count: h.oweCount }), v: h.oweMinor > 0 ? `−${s.pesos(h.oweMinor)}` : s.pesos(0), cls: h.oweMinor > 0 ? 'ui-r' : '' } },
    { line: { k: s.t('ai.have.worth'), v: s.pesos(h.worthMinor), cls: h.worthMinor < 0 ? 'ui-r' : '' } },
  ];
  if (h.worthMinor < 0) blocks.push({ note: s.t('ai.have.negative') });
  blocks.push({ note: s.t('ai.have.leftOut') });
  return {
    said: { key: h.oweMinor > 0 ? 'ai.have.answer' : 'ai.have.answerNoDebt',
      values: { have: s.pesos(h.haveMinor), owe: s.pesos(h.oweMinor), worth: s.pesos(h.worthMinor) } },
    card: card(blocks, [{ label: s.t('ai.have.see'), ghost: true, route: ['/accounts'] }]),
    next: ['ai.next.debts', 'ai.next.howAmI'],
  };
}

export function accountHas(s: Speech, account: AccountRow, holdsMinor: number, dues: readonly DueIn[]): Answer {
  const mine = dues.filter(d => d.from?.id === account.id);
  if (mine.length === 0) return { said: { key: 'ai.have.account', values: { account: account.name, amount: s.pesos(holdsMinor) } }, card: null, next: ['ai.next.have'] };
  const d = mine[0];
  return {
    said: { key: d.dueOn < s.today ? 'ai.have.accountLate' : 'ai.have.accountDue',
      values: { account: account.name, amount: s.pesos(holdsMinor), date: s.date(d.dueOn), name: d.name, due: s.pesos(d.amountMinor) } },
    card: null,
    next: ['ai.next.due'],
  };
}

// ---------------------------------------------------------------------------
// "¿Cómo van mis topes y mis metas?" (40j)
// ---------------------------------------------------------------------------

export function plans(s: Speech, limits: readonly LimitView[], goals: readonly GoalView[]): Answer {
  if (limits.length === 0 && goals.length === 0) {
    return { said: { key: 'ai.plans.none', values: {} }, card: null, next: ['ai.next.howAmI'] };
  }
  const blocks: RichBlock[] = [];
  if (limits.length > 0) {
    blocks.push({ lab: s.t('ai.plans.caps') });
    for (const l of limits) {
      blocks.push({ line: { k: l.name, v: s.t('ai.plans.of', { done: s.pesos(l.status.spentMinor), amount: s.pesos(l.status.amountMinor) }),
        cls: l.status.state === 'passed' ? 'ui-r' : l.status.state === 'good' ? 'ui-g' : 'ui-y' } });
    }
  }
  const late = goals.filter(g => g.status.state === 'late');
  if (goals.length > 0) {
    blocks.push({ lab: s.t('ai.plans.goals') });
    for (const g of goals) {
      const reached = g.status.state === 'reached';
      blocks.push({ line: { k: g.terms.name, v: reached ? s.t('ai.plans.reached') : s.t('ai.plans.of', { done: s.pesos(g.status.savedMinor), amount: s.pesos(g.terms.amountMinor) }),
        cls: reached ? 'ui-g' : g.status.state === 'late' ? 'ui-y' : '' } });
      if (g.status.state === 'late' && g.status.neededPerMonthMinor !== null && g.terms.dueMonth) {
        blocks.push({ note: s.t(g.status.arrivalMonth ? 'ai.plans.lateArrives' : 'ai.plans.late', {
          name: g.terms.name, need: s.pesos(g.status.neededPerMonthMinor), date: s.month(g.terms.dueMonth),
          arrives: g.status.arrivalMonth ? s.month(g.status.arrivalMonth) : '' }) });
      }
    }
  }
  const tight = limits.filter(l => l.status.state !== 'good');
  const capsSaid = limits.length === 0 ? '' : tight.length === 0
    ? s.t('ai.plans.capsFine', { count: limits.length })
    : s.t('ai.plans.capsTight', { total: limits.length, count: tight.length, names: names(s, tight.map(l => l.name)) });
  const goalsSaid = goals.length === 0 ? '' : late.length === 0
    ? s.t('ai.plans.goalsFine', { count: goals.length })
    : s.t('ai.plans.goalsLate', { total: goals.length, count: late.length, names: names(s, late.map(g => g.terms.name)) });
  return {
    said: { key: goalsSaid && capsSaid ? 'ai.plans.answerBoth' : capsSaid ? 'ai.plans.answerCaps' : 'ai.plans.answerGoals', values: { caps: capsSaid, goals: goalsSaid } },
    card: card(blocks, [{ label: s.t('ai.plans.see'), ghost: true, route: ['/plans'] }]),
    next: ['ai.next.howGoals', 'ai.next.howAmI'],
  };
}

// ---------------------------------------------------------------------------
// One cap or one goal, by its name (Jose, 2026-10-22)
// ---------------------------------------------------------------------------

export function oneCap(s: Speech, l: LimitView): Answer {
  const st = l.status;
  const passed = st.state === 'passed';
  const blocks: RichBlock[] = [
    { line: { k: s.t('ai.oneCap.spent'), v: s.pesos(st.spentMinor), cls: passed ? 'ui-r' : '' } },
    { line: { k: s.t('ai.oneCap.amount'), v: s.pesos(st.amountMinor) } },
    passed
      ? { line: { k: s.t('ai.oneCap.over'), v: s.pesos(st.overMinor), cls: 'ui-r' } }
      : { line: { k: s.t('ai.oneCap.left'), v: s.pesos(st.remainingMinor), cls: 'ui-g' } },
  ];
  if (!passed && st.daysLeft > 0) {
    blocks.push({ line: { k: s.t(st.daysLeft === 1 ? 'ai.oneCap.perDay.one' : 'ai.oneCap.perDay', { count: st.daysLeft }), v: s.pesos(st.perDayMinor) } });
  }
  if (st.lastMonthSoFarMinor > 0) blocks.push({ line: { k: s.t('ai.oneCap.lastMonth'), v: s.pesos(st.lastMonthSoFarMinor) } });
  const key: TranslationKey = passed ? 'ai.oneCap.answerPassed' : st.state === 'close' ? 'ai.oneCap.answerClose'
    : st.state === 'fast' ? 'ai.oneCap.answerFast' : 'ai.oneCap.answerGood';
  return {
    said: { key, values: { name: l.name, pct: st.percent, spent: s.pesos(st.spentMinor), amount: s.pesos(st.amountMinor),
      left: s.pesos(st.remainingMinor), over: s.pesos(st.overMinor), day: s.pesos(st.perDayMinor) } },
    card: card(blocks, [{ label: s.t('ai.oneCap.see'), ghost: true, route: ['/plans', String(l.terms.id)] }],
      passed ? 'bad' : st.state === 'good' ? 'plain' : 'warn'),
    next: ['ai.next.plans', 'ai.next.howAmI'],
  };
}

export function oneGoal(s: Speech, g: GoalView): Answer {
  const st = g.status;
  const blocks: RichBlock[] = [
    { line: { k: s.t('ai.goal.saved'), v: s.pesos(st.savedMinor), cls: 'ui-g' } },
    { line: { k: s.t('ai.goal.amount'), v: s.pesos(g.terms.amountMinor) } },
  ];
  let key: TranslationKey;
  if (st.state === 'reached') key = 'ai.goal.answerReached';
  else {
    blocks.push({ line: { k: s.t('ai.goal.left'), v: s.pesos(st.remainingMinor) } });
    if (st.neededPerMonthMinor !== null && g.terms.dueMonth) {
      blocks.push({ line: { k: s.t('ai.goal.need', { month: s.month(g.terms.dueMonth) }), v: s.pesos(st.neededPerMonthMinor) } });
    }
    blocks.push({ line: { k: s.t('ai.goal.pace'), v: s.pesos(st.paceMinor) } });
    if (st.arrivalMonth) blocks.push({ line: { k: s.t('ai.goal.arrives'), v: s.month(st.arrivalMonth), cls: st.state === 'late' ? 'ui-y' : 'ui-g' } });
    else if (st.paceMinor > 0) blocks.push({ note: s.t('ai.goal.tooSlow') });
    else blocks.push({ note: s.t('ai.goal.noPace') });
    key = st.state === 'late' ? 'ai.goal.answerLate' : st.state === 'onTime' ? 'ai.goal.answerOnTime' : 'ai.goal.answerNoDate';
  }
  return {
    said: { key, values: { name: g.terms.name, pct: st.percent, saved: s.pesos(st.savedMinor), amount: s.pesos(g.terms.amountMinor),
      left: s.pesos(st.remainingMinor), need: st.neededPerMonthMinor !== null ? s.pesos(st.neededPerMonthMinor) : '',
      date: g.terms.dueMonth ? s.month(g.terms.dueMonth) : '', arrives: st.arrivalMonth ? s.month(st.arrivalMonth) : '' } },
    card: card(blocks, [{ label: s.t('ai.goal.see'), ghost: true, route: ['/plans', 'goal', String(g.terms.id)] }],
      st.state === 'late' ? 'warn' : 'plain'),
    next: ['ai.next.plans', 'ai.next.howGoals'],
  };
}

// ---------------------------------------------------------------------------
// "¿Qué pago cada mes?" (Jose, 2026-10-22)
// ---------------------------------------------------------------------------

/** How many of each list are on view before the rest open in a section. */
const SHOWN = 6;

export function recurring(s: Speech, r: RecurringPicture): Answer {
  if (r.looked < 3) return { said: { key: 'ai.recurring.tooSoon', values: { count: r.looked } }, card: null, next: ['ai.next.top'] };
  if (r.fixed.length === 0 && r.everyMonth.length === 0 && r.frequent.length === 0) {
    return { said: { key: 'ai.recurring.none', values: { count: r.looked } }, card: null, next: ['ai.next.top'] };
  }
  const face = (label: string) => r.faces.get(label);
  const looked = monthsUpToToday(s.today, r.looked);
  const blocks: RichBlock[] = [];
  const fixedRow = (f: RecurringPicture['fixed'][number]): RichBlock => ({ row: {
    icon: face(f.category)?.icon ?? 'repeat-outline', color: face(f.category)?.color ?? COLORS.blu, round: false,
    customId: face(f.category)?.customIconId ?? null, seed: face(f.category)?.seed ?? null,
    title: f.name, value: s.pesos(f.averageMinor),
    lines: [`${f.category} · ${s.t('ai.recurring.months', { seen: f.monthsSeen, of: r.looked })}`,
      s.t(f.thisMonthMinor > 0 ? 'ai.recurring.paid' : 'ai.recurring.notYet')] }, open: { category: f.category, period: looked } });
  const categoryRow = (e: RecurringPicture['everyMonth'][number], when = false): RichBlock => ({ row: {
    icon: face(e.category)?.icon ?? 'pricetag-outline', color: face(e.category)?.color ?? COLORS.org, round: false,
    customId: face(e.category)?.customIconId ?? null, seed: face(e.category)?.seed ?? null,
    title: e.category, value: s.t('ai.recurring.about', { amount: s.pesos(e.averageMinor) }),
    // Often but not every month: the average counts the months without it, so
    // the range is said as "when it turns up".
    lines: [s.t(when ? 'ai.recurring.rangeWhen' : 'ai.recurring.range', { low: s.pesos(e.lowMinor), high: s.pesos(e.highMinor), seen: e.monthsSeen, of: r.looked }),
      e.thisMonthMinor > 0 ? s.t('ai.recurring.soFar', { amount: s.pesos(e.thisMonthMinor) }) : s.t('ai.recurring.notYet')] },
    open: { category: e.category, period: looked } });
  /** The first few on view; the rest in a section that opens, never left out. */
  const listed = <T>(list: readonly T[], row: (x: T) => RichBlock, one: TranslationKey, many: TranslationKey) => {
    for (const x of list.slice(0, SHOWN)) blocks.push(row(x));
    if (list.length > SHOWN) {
      blocks.push({ fold: { title: s.t(list.length - SHOWN === 1 ? one : many, { count: list.length - SHOWN }),
        blocks: list.slice(SHOWN).map(row) } });
    }
  };
  if (r.fixed.length > 0) {
    blocks.push({ lab: s.t('ai.recurring.fixedTitle') });
    listed(r.fixed, fixedRow, 'ai.recurring.moreFixedOne', 'ai.recurring.moreFixed');
  }
  if (r.everyMonth.length > 0) {
    blocks.push({ lab: s.t('ai.recurring.everyMonthTitle') });
    listed(r.everyMonth, e => categoryRow(e), 'ai.recurring.moreEveryOne', 'ai.recurring.moreEvery');
  }
  const total = r.fixedMinor + r.everyMonthMinor;
  const share = r.spendMinor > 0 ? Math.round(total * 100 / r.spendMinor) : 0;
  blocks.push({ lab: s.t('ai.recurring.sumTitle') });
  if (r.fixed.length > 0) blocks.push({ line: { k: s.t('ai.recurring.fixedSum'), v: s.pesos(r.fixedMinor) } });
  if (r.everyMonth.length > 0) blocks.push({ line: { k: s.t('ai.recurring.everyMonthSum'), v: s.pesos(r.everyMonthMinor) } });
  blocks.push({ line: { k: s.t('ai.recurring.total'), v: s.pesos(total), cls: 'ui-y' } });
  if (share > 0) blocks.push({ line: { k: s.t('ai.recurring.share'), v: `${Math.min(100, share)}\u00a0%` } });
  // Spent on often, not every month (Jose, 2026-10-22: never left out).
  if (r.frequent.length > 0) {
    const sum = r.frequent.reduce((t, e) => t + e.averageMinor, 0);
    blocks.push({ fold: { title: s.t(r.frequent.length === 1 ? 'ai.recurring.frequentOne' : 'ai.recurring.frequent', { count: r.frequent.length }), blocks: [
      { note: s.t('ai.recurring.frequentNote', { needed: r.needed, every: r.neededEvery, count: r.looked }) },
      ...r.frequent.map(e => categoryRow(e, true)),
      { line: { k: s.t('ai.recurring.frequentSum'), v: s.pesos(sum) } },
    ] } });
  }
  blocks.push({ note: s.t('ai.recurring.how', { needed: r.needed, every: r.neededEvery, count: r.looked }) });
  blocks.push({ note: s.t('ai.open.hint') });
  const left = stillToPay(r.fixed).length;
  return {
    said: { key: 'ai.recurring.saidTotal', values: {}, text: [
      r.fixed.length > 0 ? s.t(r.fixed.length === 1 ? 'ai.recurring.saidFixedOne' : 'ai.recurring.saidFixed', { count: r.fixed.length, amount: s.pesos(r.fixedMinor) }) : '',
      r.everyMonth.length > 0 ? s.t(r.everyMonth.length === 1 ? 'ai.recurring.saidEveryOne' : 'ai.recurring.saidEvery', { count: r.everyMonth.length, amount: s.pesos(r.everyMonthMinor) }) : '',
      s.t('ai.recurring.saidTotal', { total: s.pesos(total), share: Math.min(100, share) }),
      // This answer lists every one, paid or not; what is still to pay is its own question.
      r.fixed.length > 0 ? s.t(left === 0 ? 'ai.recurring.saidNoneLeft' : left === 1 ? 'ai.recurring.saidLeftOne' : 'ai.recurring.saidLeft', { count: left }) : '',
    ].filter(Boolean).join(' ') },
    card: card(blocks, r.fixed.length > 0 ? [{ label: s.t('ai.recurring.remind'), ghost: true, route: ['/reminders'] }] : []),
    next: left > 0 ? ['ai.next.fixedLeft', 'ai.next.top'] : ['ai.next.top', 'ai.next.howAmI'],
  };
}

// ---------------------------------------------------------------------------
// "¿Qué pagos fijos me faltan este mes?" (Jose, 2026-11-06)
// ---------------------------------------------------------------------------

/**
 * Only the fixed payments not seen yet this month - the same list, by the same
 * rule (`stillToPay`), as "Pagos de este mes" in the "+". A row opens the form
 * filled in; nothing is saved by itself.
 */
export function fixedLeft(s: Speech, r: RecurringPicture, accountName: (id: number) => string): Answer {
  if (r.looked < 3) return { said: { key: 'ai.recurring.tooSoon', values: { count: r.looked } }, card: null, next: ['ai.next.due'] };
  if (r.fixed.length === 0) return { said: { key: 'ai.fixedLeft.noFixed', values: {} }, card: null, next: ['ai.next.recurring', 'ai.next.due'] };
  const left = stillToPay(r.fixed);
  if (left.length === 0) {
    return { said: { key: 'ai.fixedLeft.allPaid', values: { count: r.fixed.length } }, card: null, next: ['ai.next.due', 'ai.next.recurring'] };
  }
  const sum = left.reduce((t, f) => t + f.averageMinor, 0);
  const face = (label: string) => r.faces.get(label);
  const blocks: RichBlock[] = [{ lab: s.t('ai.fixedLeft.title') }];
  for (const f of left) {
    const when = [f.day ? s.t('plus.due.day', { day: f.day }) : '', f.accountId !== null ? accountName(f.accountId) : ''].filter(Boolean).join(' · ');
    blocks.push({ row: {
      icon: face(f.category)?.icon ?? 'repeat-outline', color: face(f.category)?.color ?? COLORS.blu, round: false,
    customId: face(f.category)?.customIconId ?? null, seed: face(f.category)?.seed ?? null,
      title: f.name, value: s.pesos(f.averageMinor), lines: [when, f.category].filter(Boolean) }, fixed: f });
  }
  blocks.push({ line: { k: s.t('ai.fixedLeft.sum'), v: s.pesos(sum), cls: 'ui-y' } });
  const paid = r.fixed.length - left.length;
  if (paid > 0) blocks.push({ note: s.t(paid === 1 ? 'ai.fixedLeft.paidOne' : 'ai.fixedLeft.paid', { count: paid }) });
  blocks.push({ note: s.t('ai.fixedLeft.tap') });
  return {
    said: { key: left.length === 1 ? 'ai.fixedLeft.saidOne' : 'ai.fixedLeft.said', values: { count: left.length, amount: s.pesos(sum) } },
    card: card(blocks, [{ label: s.t('ai.recurring.remind'), ghost: true, route: ['/reminders'] }]),
    next: ['ai.next.due', 'ai.next.recurring'],
  };
}

// ---------------------------------------------------------------------------
// "¿Cuánto me han dado mis cuentas?" (Jose, 2026-10-22)
// ---------------------------------------------------------------------------

export function yieldsAnswer(s: Speech, y: YieldsPicture | null): Answer {
  if (y === null) return { said: { key: 'ai.yields.none', values: {} }, card: null, next: ['ai.next.have'] };
  const blocks: RichBlock[] = [{ lab: s.t('ai.period.span', { label: y.label, from: s.date(y.from), to: s.date(y.to) }) }];
  for (const a of y.accounts) {
    blocks.push({ row: { icon: a.account.builtin_icon ?? 'wallet-outline', color: a.account.color ?? COLORS.grn,
      customId: a.account.custom_icon_id ?? null, seed: a.account.id, round: true,
      title: a.account.name, value: `+${s.pesos(a.minor)}`, lines: [] } });
  }
  blocks.push({ line: { k: s.t('ai.yields.total'), v: `+${s.pesos(y.totalMinor)}`, cls: 'ui-g' } });
  let change: number | null = null;
  if (y.before && y.before.minor > 0) {
    change = Math.round((y.totalMinor - y.before.minor) * 100 / y.before.minor);
    blocks.push({ line: { k: s.t(y.partial ? 'ai.yields.beforeSameDays' : 'ai.yields.before', { label: y.before.label }), v: s.pesos(y.before.minor) } });
  }
  const waiting = y.waiting.reduce((sum, w) => sum + w.minor, 0);
  if (waiting > 0) {
    blocks.push({ lab: s.t('ai.yields.waitingTitle') });
    for (const w of y.waiting.slice(0, 5)) blocks.push({ line: { k: w.account.name, v: s.pesos(w.minor) } });
    if (y.waiting.length > 5) {
      const rest = y.waiting.slice(5);
      blocks.push({ line: { k: s.t('ai.yields.waitingMore', { count: rest.length }), v: s.pesos(rest.reduce((sum, w) => sum + w.minor, 0)) } });
    }
    blocks.push({ line: { k: s.t('ai.yields.waitingTotal'), v: s.pesos(waiting), cls: 'ui-g' } });
    blocks.push({ note: s.t('ai.yields.waitingNote') });
  }
  if (y.workedUntil) blocks.push({ note: s.t('ai.yields.workedUntil', { date: s.date(y.workedUntil) }) });
  blocks.push({ note: s.t('ai.yields.net') });
  const top = y.accounts[0];
  const said: Said = y.totalMinor <= 0
    ? { key: 'ai.yields.nothing', values: { label: y.label } }
    : { key: change === null ? 'ai.yields.answer' : change >= 0 ? 'ai.yields.answerUp' : 'ai.yields.answerDown',
      values: { label: y.label, total: s.pesos(y.totalMinor), name: top?.account.name ?? '', top: top ? s.pesos(top.minor) : '',
        pct: Math.abs(change ?? 0), than: y.before?.label ?? '' } };
  return {
    said,
    card: card(blocks, [{ label: s.t('ai.yields.see'), ghost: true, route: ['/products'] }]),
    next: ['ai.next.yieldsYear', 'ai.next.have'],
  };
}

// ---------------------------------------------------------------------------
// "¿Por qué gasté más?" (Jose, 2026-10-22)
// ---------------------------------------------------------------------------

export function whyMore(s: Speech, pic: PeriodPicture): Answer {
  const b = pic.before;
  if (!b || b.outMinor <= 0) return { said: { key: 'ai.why.noBefore', values: { label: pic.label } }, card: null, next: ['ai.next.top'] };
  const diff = pic.outMinor - b.outMinor;
  const was = new Map(b.slices.map(sl => [sl.label, sl.amountMinor]));
  const is = new Map(pic.slices.map(sl => [sl.label, sl.amountMinor]));
  const moves = [...new Set([...was.keys(), ...is.keys()])]
    .map(label => ({ label, by: (is.get(label) ?? 0) - (was.get(label) ?? 0), now: is.get(label) ?? 0, before: was.get(label) ?? 0,
      slice: pic.slices.find(sl => sl.label === label) ?? b.slices.find(sl => sl.label === label)! }));
  const up = moves.filter(m => m.by > 0).sort((x, y) => y.by - x.by).slice(0, 4);
  const down = moves.filter(m => m.by < 0).sort((x, y) => x.by - y.by).slice(0, 2);
  const blocks: RichBlock[] = [
    { lab: s.t(pic.partial ? 'ai.period.vsSameDays' : 'ai.period.vs', { label: b.label }) },
    { line: { k: s.t('ai.period.spentIn', { label: b.label }), v: s.pesos(b.outMinor) } },
    { line: { k: s.t('ai.period.spentIn', { label: pic.label }), v: s.pesos(pic.outMinor) } },
    { line: { k: s.t('ai.period.difference'), v: `${diff >= 0 ? '+' : '−'}${s.pesos(Math.abs(diff))}`, cls: diff > 0 ? 'ui-r' : 'ui-g' } },
  ];
  if (up.length > 0) {
    blocks.push({ lab: s.t('ai.why.up') });
    for (const m of up) blocks.push({ row: { icon: m.slice.icon ?? 'pricetag-outline', color: m.slice.color ?? COLORS.org, round: false,
      customId: m.slice.customIconId ?? null, seed: m.slice.seed ?? null,
      title: m.label, value: `+${s.pesos(m.by)}`, lines: [s.t('ai.why.fromTo', { before: s.pesos(m.before), now: s.pesos(m.now) })] },
      open: { category: m.label, period: pic.period } });
  }
  if (down.length > 0) {
    blocks.push({ lab: s.t('ai.why.down') });
    for (const m of down) blocks.push({ line: { k: m.label, v: `−${s.pesos(-m.by)}`, cls: 'ui-g' }, open: { category: m.label, period: pic.period } });
  }
  if (up.length > 0 || down.length > 0) blocks.push({ note: s.t('ai.open.hint') });
  // Said whole: what went up AND what went down, so a jump that another
  // category made up for does not read as the whole story.
  const same = Math.abs(diff) * 100 < b.outMinor * 5;
  const parts = [s.t(same ? 'ai.why.same' : diff > 0 ? 'ai.why.more' : 'ai.why.less',
    { label: pic.label, amount: s.pesos(Math.abs(diff)), than: b.label })];
  if (up[0]) parts.push(s.t('ai.why.upPart', { name: up[0].label, by: s.pesos(up[0].by) }));
  if (down[0]) parts.push(s.t('ai.why.downPart', { name: down[0].label, by: s.pesos(-down[0].by) }));
  const said: Said = { key: 'ai.why.more', values: {}, text: parts.join(' ') };
  return { said, card: card(blocks, [{ label: s.t('ai.period.report'), ghost: true, report: pic.period }]), next: ['ai.next.top', 'ai.next.recurring'] };
}

// ---------------------------------------------------------------------------
// The rate of a card, said in the chat (40g)
// ---------------------------------------------------------------------------

/** "2,1 % mensual", "28 % E.A.", "28,5": a rate as E.A. scaled, and how it was said. */
export function rateSaid(text: string): { eaScaled: number; quoted: 'ea' | 'mv' } | null {
  const folded = text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const m = /(\d+(?:[.,]\d+)?)\s*%?/.exec(folded);
  if (!m) return null;
  const n = Number(m[1].replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0 || n >= 200) return null;
  const monthly = /\b(mensual|mes|m\.?\s?v\.?|monthly|month)\b/.test(folded) || (n < 6 && !/\b(e\.?\s?a\.?|anual|efectiva|annual|year)\b/.test(folded));
  const scaled = Math.round(n * EA_SCALE / 100);
  if (!monthly) return { eaScaled: scaled, quoted: 'ea' };
  return { eaScaled: Math.round((Math.pow(1 + scaled / EA_SCALE, 12) - 1) * EA_SCALE), quoted: 'mv' };
}

export { rate as rateText };

// ---------------------------------------------------------------------------
// Found in the notes (41b-41g)
// ---------------------------------------------------------------------------

type Found = NoteRow & { movement: Movement };

/** "22 de abril", with its year when it is not this one. */
function dayOf(s: Speech, iso: string): string {
  return iso.slice(0, 4) === s.today.slice(0, 4) ? s.date(iso) : s.t('ai.find.dateYear', { date: s.date(iso), year: iso.slice(0, 4) });
}

/** A note in pieces, the words that matched marked. */
function noteParts(note: string, lit: readonly string[]): { text: string; hit: boolean }[] {
  const marked = new Set(lit);
  return note.split(/([\p{L}\p{N}]+)/u).filter(Boolean).map(text => ({ text, hit: marked.has(fold(text)) }));
}

/** One movement as an answer's row: what it is, where and when, its figure. */
export function movBlock(s: Speech, m: Movement, withNote = false, lit: readonly string[] = []): RichBlock {
  const t = m.transaction;
  const note = (t.description ?? '').trim();
  const firstLine = note.split('\n')[0].trim();
  const minor = Math.abs(t.amount_base_minor);
  const sign = m.flow === 'out' ? '−' : m.flow === 'in' || m.flow === 'refund' ? '+' : '';
  return { mov: {
    id: t.id, icon: m.icon, customId: m.customIconId, color: m.color ?? null, seed: m.seed ?? null,
    title: firstLine || m.label, sub: `${firstLine ? `${m.label} · ` : ''}${m.accountName} · ${dayOf(s, t.occurred_on)}`,
    amount: `${sign}${s.pesos(minor)}`, cls: m.flow === 'out' ? 'ui-r' : m.flow === 'in' || m.flow === 'refund' ? 'ui-g' : 'ui-t',
    ...(withNote && (note.includes('\n') || note.length > 40) ? { note: noteParts(note, lit) } : {}),
  } };
}

/** "hace 6 meses", "hace 12 días", "hoy". */
function ago(s: Speech, iso: string): string {
  const months = monthsBetween(iso, s.today);
  if (months >= 1) return s.t(months === 1 ? 'ai.find.agoMonth' : 'ai.find.agoMonths', { count: months });
  const days = Math.round((Date.UTC(+s.today.slice(0, 4), +s.today.slice(5, 7) - 1, +s.today.slice(8, 10))
    - Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10))) / 86_400_000);
  return days <= 0 ? s.t('ai.find.agoToday') : s.t(days === 1 ? 'ai.find.agoDay' : 'ai.find.agoDays', { count: days });
}

/** What was looked for, in quotes: «mantenimiento moto». */
const quoted = (terms: readonly string[]) => `«${terms.join(' ')}»`;

/** The ones that come after the first few, in a section that opens: never left out. */
function more(s: Speech, blocks: RichBlock[], list: readonly Found[], shown: number): void {
  for (const f of list.slice(0, shown)) blocks.push(movBlock(s, f.movement));
  if (list.length > shown) {
    const rest = list.slice(shown);
    blocks.push({ fold: { title: s.t(rest.length === 1 ? 'ai.find.moreOne' : 'ai.find.more', { count: rest.length }), blocks: rest.map(f => movBlock(s, f.movement)) } });
  }
}

/** Nothing has every word: the closest, as "¿Te referías a esto?" (41e). */
function nearOnly(s: Speech, terms: readonly string[], found: NoteMatches<Found>): Answer {
  if (found.some.length === 0) {
    return { said: { key: 'ai.find.none', values: { words: quoted(terms) } }, card: card([{ note: s.t('ai.find.how') }]), next: ['ai.next.top', 'ai.next.howAmI'] };
  }
  const blocks: RichBlock[] = [{ lab: s.t('ai.find.meant') }];
  more(s, blocks, found.some, 5);
  blocks.push({ note: s.t('ai.find.how') });
  return { said: { key: 'ai.find.near', values: { words: quoted(terms) } }, card: card(blocks), next: [] };
}

/** "¿Cuándo fue el último mantenimiento de la moto?" (41b, 41d). */
export function lastTime(s: Speech, terms: readonly string[], found: NoteMatches<Found>): Answer {
  if (terms.length === 0) return { said: { key: 'ai.find.what', values: {} }, card: null, next: [] };
  if (found.all.length === 0) return nearOnly(s, terms, found);
  const list = found.all;
  const last = list[0];
  const minor = Math.abs(last.movement.transaction.amount_base_minor);
  const parts = [s.t(list.length === 1 ? 'ai.find.answerOnce' : 'ai.find.answer', {
    date: dayOf(s, last.onDate), ago: ago(s, last.onDate), amount: s.pesos(minor), category: last.movement.label, count: list.length })];
  // The note says when the next one is: say whether that time has come.
  const next = nextInMonths(last.note);
  if (next !== null) {
    const passed = monthsBetween(last.onDate, s.today);
    parts.push(passed >= next ? s.t('ai.find.dueNow', { count: next }) : s.t(next - passed === 1 ? 'ai.find.dueInOne' : 'ai.find.dueIn', { count: next, left: next - passed }));
  }
  const blocks: RichBlock[] = [{ lab: s.t('ai.find.found') }, movBlock(s, last.movement, true, found.hits.get(last.id) ?? [])];
  if (list.length > 1) {
    blocks.push({ lab: s.t('ai.find.before') });
    more(s, blocks, list.slice(1), 4);
    const total = list.reduce((sum, f) => sum + Math.abs(f.movement.transaction.amount_base_minor), 0);
    const every = everyMonths(list.map(f => f.onDate));
    blocks.push({ note: s.t(every ? (every === 1 ? 'ai.find.summaryMonthly' : 'ai.find.summaryEvery') : 'ai.find.summary',
      { count: list.length, every: every ?? 0, total: s.pesos(total), since: dayOf(s, list[list.length - 1].onDate) }) });
  }
  const words = terms.join(' ');
  return {
    said: { key: 'ai.find.answer', values: {}, text: parts.join(' ') },
    card: card(blocks),
    next: [],
    // The category's own question only when it is one: a transfer's label is an account.
    ask: [s.t('ai.ask.costOf', { words }),
      ...(last.movement.flow === 'out' || last.movement.flow === 'in' ? [s.t('ai.ask.categoryYear', { category: last.movement.label })] : [])],
  };
}

/** "¿Cuánto me ha costado la moto?": what the notes that say it add up to (41b's follow-up). */
export function costOf(s: Speech, terms: readonly string[], found: NoteMatches<Found>, label: string | null): Answer {
  if (terms.length === 0) return { said: { key: 'ai.find.what', values: {} }, card: null, next: [] };
  if (found.all.length === 0) return nearOnly(s, terms, found);
  const list = found.all.filter(f => f.movement.flow === 'out' || f.movement.flow === 'refund');
  if (list.length === 0) return nearOnly(s, terms, { all: [], some: found.all, hits: found.hits });
  const signed = (f: Found) => (f.movement.flow === 'refund' ? -1 : 1) * Math.abs(f.movement.transaction.amount_base_minor);
  const total = list.reduce((sum, f) => sum + signed(f), 0);
  const blocks: RichBlock[] = [];
  // By year, when it reaches over more than one.
  const years = new Map<string, number>();
  for (const f of list) years.set(f.onDate.slice(0, 4), (years.get(f.onDate.slice(0, 4)) ?? 0) + signed(f));
  if (years.size > 1) {
    blocks.push({ lab: s.t('ai.cost.byYear') });
    for (const [year, minor] of [...years].sort((a, b) => b[0].localeCompare(a[0]))) blocks.push({ line: { k: year, v: s.pesos(minor) } });
  }
  blocks.push({ lab: s.t('ai.cost.list', { count: list.length }) });
  more(s, blocks, list, 5);
  blocks.push({ line: { k: s.t('ai.cost.total'), v: s.pesos(total), cls: 'ui-r' } });
  return {
    said: { key: label ? 'ai.cost.answerIn' : 'ai.cost.answer', values: { words: quoted(terms), total: s.pesos(total), count: list.length, label: label ?? '',
      since: dayOf(s, list[list.length - 1].onDate) } },
    card: card(blocks),
    next: ['ai.next.top'],
    ask: [s.t('ai.ask.lastOf', { words: terms.join(' ') })],
  };
}

/** "¿Cuál fue mi gasto más grande?" (41g). */
export function biggest(s: Speech, b: { period: Period; label: string; movements: Movement[]; outMinor: number }): Answer {
  if (b.movements.length === 0) return { said: { key: 'ai.top.none', values: { label: b.label } }, card: null, next: ['ai.next.howAmI'] };
  const top = b.movements.slice(0, 5);
  const first = top[0];
  const sum = top.reduce((t, m) => t + Math.abs(m.transaction.amount_base_minor), 0);
  const blocks: RichBlock[] = [{ lab: s.t(top.length === 1 ? 'ai.biggest.titleOne' : 'ai.biggest.title', { count: top.length, label: b.label }) },
    ...top.map(m => movBlock(s, m))];
  if (b.outMinor > 0 && top.length > 1) blocks.push({ note: s.t('ai.biggest.share', { count: top.length, sum: s.pesos(sum), pct: Math.round(sum * 100 / b.outMinor) }) });
  const second = top[1];
  const name = (m: Movement) => (m.transaction.description ?? '').split('\n')[0].trim() || m.label;
  return {
    said: { key: second ? 'ai.biggest.answer' : 'ai.biggest.answerOne', values: { label: b.label, name: name(first),
      amount: s.pesos(Math.abs(first.transaction.amount_base_minor)), date: s.date(first.transaction.occurred_on), next: second ? name(second) : '' } },
    card: card(blocks, [{ label: s.t('ai.biggest.report'), ghost: true, report: b.period }]),
    next: ['ai.next.top', 'ai.next.lastMonth'],
  };
}

/** How many of a period's movements are shown before "Ver los otros N". */
const PAID_SHOWN = 8;
/** At most this many in the section that opens; the rest are in the report. */
const PAID_FOLDED = 40;

/**
 * "¿Qué pagué este mes?", "mis gastos", "últimos movimientos" (Jose,
 * 2026-11-06): what was spent over a period, every account, newest first -
 * the total and how many, the latest, the rest in a section that opens, and
 * the categories a tap away.
 */
export function paid(s: Speech, b: { period: Period; label: string; movements: Movement[]; outMinor: number }): Answer {
  if (b.movements.length === 0) return { said: { key: 'ai.top.none', values: { label: b.label } }, card: null, next: ['ai.next.howAmI'] };
  const name = (m: Movement) => (m.transaction.description ?? '').split('\n')[0].trim() || m.label;
  const first = b.movements[0];
  const shown = b.movements.slice(0, PAID_SHOWN);
  const rest = b.movements.slice(PAID_SHOWN);
  const blocks: RichBlock[] = [{ lab: s.t('ai.paid.latest', { label: b.label }) }, ...shown.map(m => movBlock(s, m))];
  if (rest.length > 0) {
    const folded = rest.slice(0, PAID_FOLDED);
    blocks.push({ fold: { title: s.t(rest.length === 1 ? 'ai.paid.moreOne' : 'ai.paid.more', { count: rest.length }), blocks: [
      ...folded.map(m => movBlock(s, m)),
      ...(rest.length > folded.length ? [{ note: s.t('ai.paid.inReport', { count: rest.length - folded.length }) }] : []),
    ] } });
  }
  blocks.push({ note: s.t('ai.paid.hint') });
  const count = b.movements.length;
  return {
    said: { key: count === 1 ? 'ai.paid.answerOne' : 'ai.paid.answer', values: {
      label: b.label, amount: s.pesos(b.outMinor), count, name: name(first), date: s.date(first.transaction.occurred_on) } },
    card: card(blocks, [{ label: s.t('ai.biggest.report'), ghost: true, report: b.period }]),
    next: ['ai.next.top', 'ai.next.biggest', 'ai.next.income'],
  };
}

/** "¿Cuánto me entró este mes?", "mis ingresos": what came in, by category, against the period before. */
export function income(s: Speech, pic: PeriodPicture): Answer {
  if (pic.inMinor <= 0 || pic.inSlices.length === 0) {
    return { said: { key: 'ai.income.none', values: { label: pic.label } }, card: null, next: ['ai.next.howAmI', 'ai.next.paid'] };
  }
  const first = pic.inSlices[0].amountMinor;
  const blocks: RichBlock[] = [{ lab: s.t('ai.income.span', { label: pic.label, total: s.pesos(pic.inMinor) }) }];
  for (const sl of pic.inSlices.slice(0, 6)) {
    blocks.push({ ranked: {
      icon: sl.icon, customId: sl.customIconId, color: sl.color ?? null, seed: sl.seed ?? null, name: sl.label,
      amount: s.pesos(sl.amountMinor), pct: Math.max(4, Math.round(sl.amountMinor * 100 / first)), change: '', cls: 'mu',
    }, open: { category: sl.label, period: pic.period } });
  }
  const rest = pic.inSlices.slice(6);
  if (rest.length > 0) blocks.push({ note: s.t('ai.top.more', { count: rest.length, amount: s.pesos(rest.reduce((sum, sl) => sum + sl.amountMinor, 0)) }) });
  const before = pic.before;
  if (before) blocks.push({ line: { k: s.t(pic.partial ? 'ai.income.beforeSameDays' : 'ai.income.before', { label: before.label }), v: s.pesos(before.inMinor) } });
  blocks.push({ note: s.t('ai.income.hint') });
  const diff = before ? pic.inMinor - before.inMinor : 0;
  const key: TranslationKey = !before ? 'ai.income.answer' : diff > 0 ? 'ai.income.more' : diff < 0 ? 'ai.income.less' : 'ai.income.same';
  return {
    said: { key, values: { label: pic.label, amount: s.pesos(pic.inMinor), diff: s.pesos(Math.abs(diff)), before: before?.label ?? '' } },
    card: card(blocks, [{ label: s.t('ai.biggest.report'), ghost: true, report: pic.period }]),
    next: ['ai.next.howAmI', 'ai.next.paid'],
  };
}

/** "¿Qué puedo hacer para ahorrar más?" (41h): only the person's own figures, never invented advice. */
export function saveMore(s: Speech, pic: PeriodPicture, small: { label: string; count: number; totalMinor: number; averageMinor: number; face: Movement }[],
  fixed: RecurringPicture['fixed']): Answer {
  const blocks: RichBlock[] = [];
  let n = 0;
  const b = pic.before;
  const ups: { label: string; by: number; now: number; before: number }[] = [];
  if (b) {
    const was = new Map(b.slices.map(sl => [sl.label, sl.amountMinor]));
    for (const sl of pic.slices) {
      const before = was.get(sl.label) ?? 0;
      if (sl.amountMinor - before > 0 && before > 0) ups.push({ label: sl.label, by: sl.amountMinor - before, now: sl.amountMinor, before });
    }
    ups.sort((x, y) => y.by - x.by);
  }
  const rising = ups.slice(0, 2);
  if (rising.length > 0) {
    blocks.push({ lab: s.t('ai.save.up', { n: ++n }) });
    for (const u of rising) {
      blocks.push({ line: { k: u.label, v: `+${s.pesos(u.by)}`, cls: 'ui-r' } });
      blocks.push({ note: s.t(pic.partial ? 'ai.save.upNoteSameDays' : 'ai.save.upNote', { now: s.pesos(u.now), before: s.pesos(u.before), label: b!.label }) });
    }
  }
  const smallTop = small.slice(0, 3);
  if (smallTop.length > 0) {
    blocks.push({ lab: s.t('ai.save.small', { n: ++n }) });
    for (const x of smallTop) {
      blocks.push({ line: { k: s.t('ai.save.smallLine', { label: x.label, count: x.count }), v: s.pesos(x.totalMinor), cls: 'ui-y' } });
    }
    blocks.push({ note: s.t('ai.save.smallNote', { average: s.pesos(smallTop[0].averageMinor), label: smallTop[0].label }) });
  }
  if (fixed.length > 0) {
    const total = fixed.reduce((t, f) => t + f.averageMinor, 0);
    const dearest = [...fixed].sort((x, y) => y.averageMinor - x.averageMinor)[0];
    blocks.push({ lab: s.t('ai.save.fixed', { n: ++n }) });
    blocks.push({ line: { k: s.t('ai.save.fixedLine', { count: fixed.length }), v: s.t('ai.save.perMonth', { amount: s.pesos(total) }), cls: 'ui-y' } });
    blocks.push({ note: s.t('ai.save.fixedNote', { names: names(s, fixed.slice(0, 4).map(f => f.name)), name: dearest.name, amount: s.pesos(dearest.averageMinor) }) });
  }
  if (blocks.length === 0) return { said: { key: 'ai.save.nothing', values: {} }, card: null, next: ['ai.next.recurring', 'ai.next.top'] };
  const risen = rising.reduce((t, u) => t + u.by, 0);
  blocks.push({ note: s.t('ai.save.disclaimer') });
  const buttons: RichButton[] = rising.length > 0 ? [{ label: s.t('ai.save.cap', { name: rising[0].label }), ghost: true, route: ['/plans'] }] : [];
  return {
    said: risen > 0
      ? { key: 'ai.save.answer', values: { amount: s.pesos(risen), names: names(s, rising.map(u => u.label)), label: b!.label } }
      : { key: 'ai.save.answerCalm', values: {} },
    card: card(blocks, buttons),
    next: ['ai.next.recurring', 'ai.next.top'],
  };
}

// ---------------------------------------------------------------------------
// "Ábreme los productos de Nequi" (Jose, 2026-10-24): a button straight there
// ---------------------------------------------------------------------------

/**
 * `account` is the one said, null when none was; `earning` the accounts that
 * have products, which the answer offers when the one said has none or none
 * was said.
 */
export function openProducts(s: Speech, account: { id: number; name: string } | null, earning: readonly { id: number; name: string }[]): Answer {
  const others = earning.filter(a => a.id !== account?.id).slice(0, 4).map(a => s.t('ai.open.askFor', { name: a.name }));
  if (account && earning.some(a => a.id === account.id)) {
    return {
      said: { key: 'ai.open.products', values: { name: account.name } },
      card: card([], [{ label: s.t('ai.open.go', { name: account.name }), ghost: false, route: ['/products'], query: { account: String(account.id) } }]),
      next: [],
    };
  }
  const yields: RichButton = { label: s.t('ai.open.yields'), ghost: true, route: ['/products'] };
  if (account) {
    return { said: { key: 'ai.open.noProducts', values: { name: account.name } }, card: card([], [yields]), next: [], ask: others };
  }
  if (earning.length === 0) return { said: { key: 'ai.open.none', values: {} }, card: card([], [yields]), next: [] };
  return { said: { key: 'ai.open.which', values: {} }, card: null, next: [], ask: others };
}

/** "Ábreme la categoría Mercado": a button to its movements this month, or the names to choose from. */
export function openCategory(s: Speech, category: { name: string } | null, period: Period, others: readonly string[]): Answer {
  if (category) {
    return {
      said: { key: 'ai.openCat.go', values: { name: category.name } },
      card: card([], [{ label: s.t('ai.openCat.button', { name: category.name }), ghost: false, category: { category: category.name, period } }]),
      next: [],
    };
  }
  return { said: { key: 'ai.openCat.which', values: {} }, card: null, next: [],
    ask: others.slice(0, 4).map(name => s.t('ai.openCat.askFor', { name })) };
}

/** "Llévame a la meta del viaje" / "muéstrame el tope de Mercado": its page, or the ones to choose from. */
export function openPlan(s: Speech, kind: 'goal' | 'cap', found: { id: number; name: string } | null,
                         all: readonly { id: number; name: string }[]): Answer {
  const list: RichButton = { label: s.t('ai.openPlan.list'), ghost: true, route: ['/plans'], query: kind === 'goal' ? { face: 'goals' } : {} };
  if (found) {
    const route = kind === 'goal' ? ['/plans', 'goal', String(found.id)] : ['/plans', String(found.id)];
    return {
      said: { key: kind === 'goal' ? 'ai.openPlan.goal' : 'ai.openPlan.cap', values: { name: found.name } },
      card: card([], [{ label: s.t(kind === 'goal' ? 'ai.openPlan.goalButton' : 'ai.openPlan.capButton', { name: found.name }), ghost: false, route }]),
      next: [],
    };
  }
  if (all.length === 0) {
    return { said: { key: kind === 'goal' ? 'ai.openPlan.noGoals' : 'ai.openPlan.noCaps', values: {} }, card: card([], [list]), next: [] };
  }
  return {
    said: { key: kind === 'goal' ? 'ai.openPlan.whichGoal' : 'ai.openPlan.whichCap', values: {} },
    card: card([], [list]), next: [],
    ask: all.slice(0, 4).map(p => s.t(kind === 'goal' ? 'ai.openPlan.askGoal' : 'ai.openPlan.askCap', { name: p.name })),
  };
}

// ---- "¿Me alcanza?" from the month or for a big purchase (52a-52g) -----------

/** What a cap would say about a spending: its name and how far it would go past. */
export interface CapPass {
  name: string;
  overMinor: number;
}

/** A figure never leaves its "$" alone at the end of a line. */
const whole = (t: string) => t.replace(/\$ /g, '$\u00a0');

/** "Los tenis" from "tenis"; "La compra" with no thing said. */
function thingLabel(s: Speech, thing: string | null): string {
  const t = (thing ?? '').trim();
  return t ? t[0].toUpperCase() + t.slice(1) : s.t('ai.big.thing');
}

function capNote(s: Speech, cap: CapPass | null): RichBlock[] {
  return cap && cap.overMinor > 0 ? [{ note: whole(s.t('ai.big.capOver', { cap: cap.name, over: s.pesos(cap.overMinor) })) }] : [];
}

/** A purchase that fits in what is left this month (52a). */
export function affordMonth(s: Speech, amountMinor: number, thing: string | null, room: SpendRoom, cap: CapPass | null): Answer {
  const left = room.leftMinor - amountMinor;
  const over = cap !== null && cap.overMinor > 0;
  const blocks: RichBlock[] = [
    { note: s.t('ai.big.month.from') },
    { line: { k: s.t('ai.big.month.left'), v: s.pesos(room.leftMinor) } },
    { line: { k: thingLabel(s, thing), v: `−${s.pesos(amountMinor)}`, cls: 'ui-r' } },
    { line: { k: s.t('ai.big.month.after'), v: s.pesos(left), cls: 'ui-g' } },
    { line: { k: s.t(room.daysLeft === 1 ? 'today.perDay.one' : 'today.perDay', { count: room.daysLeft }), v: s.pesos(perDayOf(left, room.daysLeft)) } },
    ...capNote(s, cap),
  ];
  return {
    said: { key: over ? 'ai.big.month.yesButCap' : 'ai.big.month.yes', values: { cap: cap?.name ?? '' } },
    card: card(blocks, [], over ? 'warn' : 'ok', s.t(over ? 'ai.big.band.monthCap' : 'ai.big.band.month', { cap: cap?.name ?? '' })),
    next: ['ai.next.howAmI'],
  };
}

/** A purchase bigger than the month: weighed against part of the savings (52b-52f). */
export function affordBig(s: Speech, amountMinor: number, thing: string | null, big: BigRoom, cap: CapPass | null): Answer {
  const w = weighBig(big.roomMinor, amountMinor);
  const label = thingLabel(s, thing);
  const blocks: RichBlock[] = [{ line: { k: s.t('ai.big.room'), v: s.pesos(big.roomMinor) } }];
  if (w.verdict === 'no') {
    blocks.push({ line: { k: label, v: s.pesos(amountMinor) } });
    blocks.push({ line: { k: s.t('ai.big.short'), v: s.pesos(w.shortMinor), cls: 'ui-r' } });
    blocks.push({ note: s.t('ai.big.goalHint') });
  } else {
    blocks.push({ line: { k: label, v: `−${s.pesos(amountMinor)}`, cls: 'ui-r' } });
    blocks.push({ line: { k: s.t('ai.big.after'), v: s.pesos(w.afterMinor), cls: w.verdict === 'most' ? 'ui-y' : 'ui-g' } });
    blocks.push(...capNote(s, cap));
  }
  const cushionWhy = big.cushionMinor === 0 && big.emergencyMinor > 0
    ? s.t('ai.big.calc.cushion.covered', { months: CUSHION_MONTHS })
    : big.emergencyMinor > 0
      ? s.t('ai.big.calc.cushion.part', { months: CUSHION_MONTHS, need: s.pesos(big.cushionNeedMinor), fund: s.pesos(big.emergencyMinor) })
      : s.t('ai.big.calc.cushion.none', { months: CUSHION_MONTHS, need: s.pesos(big.cushionNeedMinor) });
  const minus = (minor: number) => minor > 0 ? `−${s.pesos(minor)}` : s.pesos(0);
  blocks.push({ fold: { title: s.t('ai.big.how'), open: false, blocks: [
    { line: { k: s.t('ai.big.calc.accounts'), v: s.pesos(big.inAccountsMinor) } },
    { line: { k: s.t('ai.big.calc.goals'), v: minus(big.inGoalsMinor), cls: 'ui-p' } },
    { line: { k: s.t('ai.big.calc.payments'), v: minus(big.paymentsMinor), cls: 'ui-r' } },
    { line: { k: s.t('ai.big.calc.cushion'), v: minus(big.cushionMinor), cls: 'ui-p' } },
    { note: whole(cushionWhy) },
    { line: { k: s.t('ai.big.calc.half'), v: minus(big.forGoalsMinor), cls: 'ui-p' } },
    { note: whole(big.goalsLackMinor > 0 ? s.t('ai.big.calc.half.lack', { lack: s.pesos(big.goalsLackMinor) }) : s.t('ai.big.calc.half.none')) },
    { line: { k: s.t('ai.big.room'), v: s.pesos(big.roomMinor), cls: 'ui-g' } },
    { note: s.t('ai.big.calc.never') },
  ] } });
  const buttons: RichButton[] = w.verdict === 'no'
    ? [{ label: s.t('ai.big.goal', { amount: s.pesos(amountMinor) }), ghost: false, route: ['/plans'],
        query: { face: 'goals', new: 'goal', amount: String(amountMinor), name: thing ? label : '' } }]
    : [];
  const key: TranslationKey = w.verdict === 'no' ? 'ai.big.no' : w.verdict === 'most' ? 'ai.big.most' : 'ai.big.yes';
  const band = whole(w.verdict === 'no' ? s.t('ai.big.band.no', { short: s.pesos(w.shortMinor) })
    : w.verdict === 'most' ? s.t('ai.big.band.most', { pct: w.pct }) : s.t('ai.big.band.yes'));
  return {
    said: { key, values: { room: whole(s.pesos(big.roomMinor)) } },
    card: card(blocks, buttons, w.verdict === 'no' ? 'bad' : w.verdict === 'most' ? 'warn' : 'ok', band),
    next: ['ai.next.howAmI'],
  };
}

// ---------------------------------------------------------------------------
// "¿Cómo registro un préstamo?" (Jose, 2026-11-10): the steps, and a button
// that opens that form at once
// ---------------------------------------------------------------------------

/** What a guide answer needs to know of the person's data and phone. */
export interface GuideFacts {
  cards: readonly { id: number; name: string }[];
  loans: readonly { id: number; name: string }[];
  /** Whether this phone reads photos (receipts, statements) - `DEVICE.readsImages`. */
  photos: boolean;
  /** Whether this phone reads other apps' notifications - `DEVICE.readsNotifications`. */
  notices: boolean;
  /**
   * Whether a bank's messages come through the Shortcuts app instead - an
   * iPhone, `DEVICE.shortcutMessages`: the notices' guide is its own steps.
   */
  shortcuts?: boolean;
}

/** Each topic: how many steps it has, whether a note follows them, and the topics to offer next. */
const GUIDE_SHAPE: Record<GuideTopic, { steps: number; note: boolean; related: GuideTopic[] }> = {
  expense: { steps: 4, note: true, related: ['receipt', 'category', 'statement'] },
  income: { steps: 4, note: true, related: ['expense', 'transfer'] },
  transfer: { steps: 4, note: true, related: ['payCard', 'expense'] },
  account: { steps: 4, note: true, related: ['card', 'loan', 'currency'] },
  card: { steps: 4, note: true, related: ['payCard', 'loan'] },
  loan: { steps: 5, note: true, related: ['payLoan', 'card'] },
  debt: { steps: 4, note: false, related: ['payLoan', 'payCard'] },
  payCard: { steps: 4, note: true, related: ['card', 'payLoan'] },
  payLoan: { steps: 4, note: true, related: ['loan', 'payCard'] },
  category: { steps: 4, note: true, related: ['cap', 'expense'] },
  cap: { steps: 4, note: true, related: ['goal', 'category'] },
  goal: { steps: 4, note: true, related: ['cap', 'product'] },
  reminder: { steps: 4, note: true, related: ['payCard', 'cap'] },
  product: { steps: 4, note: true, related: ['account', 'goal'] },
  currency: { steps: 3, note: true, related: ['account', 'transfer'] },
  statement: { steps: 4, note: false, related: ['receipt', 'notices'] },
  receipt: { steps: 4, note: false, related: ['statement', 'expense'] },
  notices: { steps: 4, note: false, related: ['statement', 'receipt'] },
  backup: { steps: 3, note: true, related: ['account', 'notices'] },
};

/** The question that asks for a topic's guide, in words: the chips. */
export function guideQuestion(s: Speech, topic: GuideTopic): string {
  return s.t(`ai.guide.ask.${topic}` as TranslationKey);
}

export function guide(s: Speech, topic: GuideTopic | 'any', facts: GuideFacts): Answer {
  if (topic === 'any') {
    return { said: { key: 'ai.guide.any.said', values: {} }, card: null, next: [],
      ask: GUIDE_TOPICS.map(t => guideQuestion(s, t)) };
  }
  const shape = GUIDE_SHAPE[topic];
  // On an iPhone a bank's messages come through the Shortcuts app: its own steps.
  const iphone = topic === 'notices' && !facts.notices && !!facts.shortcuts;
  const key = (end: string) => `ai.guide.${iphone ? 'noticesIphone' : topic}.${end}` as TranslationKey;
  const blocks: RichBlock[] = [];
  for (let n = 1; n <= shape.steps; n++) {
    blocks.push({ step: { n, color: STEP_COLORS[(n - 1) % STEP_COLORS.length], title: s.t(key(String(n))), lines: [] } });
  }
  if (shape.note) blocks.push({ note: s.t(key('note')) });
  const phoneOnly = (topic === 'receipt' && !facts.photos) || (topic === 'notices' && !facts.notices && !iphone);
  if (phoneOnly) blocks.push({ note: s.t('ai.guide.androidOnly') });
  return {
    said: { key: key('said'), values: {} },
    card: card(blocks, phoneOnly ? [] : guideButtons(s, topic, facts)),
    next: [],
    ask: shape.related.map(t => guideQuestion(s, t)),
  };
}

function guideButtons(s: Speech, topic: GuideTopic, facts: GuideFacts): RichButton[] {
  const go = (label: string, route: string[], query?: Record<string, string>, ghost = false): RichButton =>
    ({ label, ghost, route, ...(query ? { query } : {}) });
  const label = s.t(`ai.guide.${topic}.go` as TranslationKey);
  switch (topic) {
    case 'expense':
    case 'income':
    case 'transfer':
    case 'statement': return [{ label, ghost: false, compose: topic }];
    case 'receipt': return [{ label, ghost: false, compose: 'plus' }];
    case 'account': return [go(label, ['/accounts'], { new: 'account' })];
    case 'card': return [go(label, ['/debts'], { new: 'card' })];
    case 'loan': return [go(label, ['/debts'], { new: 'loan' })];
    case 'debt': return [go(s.t('ai.guide.loan.go'), ['/debts'], { new: 'loan' }), go(s.t('ai.guide.card.go'), ['/debts'], { new: 'card' }, true)];
    case 'payCard': {
      const only = facts.cards.length === 1 ? facts.cards[0] : null;
      if (only) return [go(s.t('ai.guide.payCard.goOne', { name: only.name }), ['/debts', String(only.id)], { pay: '1' })];
      if (facts.cards.length === 0) return [go(s.t('ai.guide.card.go'), ['/debts'], { new: 'card' })];
      return [go(label, ['/debts'])];
    }
    case 'payLoan': {
      const only = facts.loans.length === 1 ? facts.loans[0] : null;
      if (only) return [go(s.t('ai.guide.payLoan.goOne', { name: only.name }), ['/debts', 'loan', String(only.id)])];
      if (facts.loans.length === 0) return [go(s.t('ai.guide.loan.go'), ['/debts'], { new: 'loan' })];
      return [go(label, ['/debts'])];
    }
    case 'category': return [go(label, ['/categories'], { new: '1' })];
    case 'cap': return [go(label, ['/plans'], { new: 'limit' })];
    case 'goal': return [go(label, ['/plans'], { face: 'goals', new: 'goal' })];
    case 'reminder': return [go(label, ['/reminders'], { new: '1' })];
    case 'product': return [go(label, ['/products'])];
    case 'currency': return [go(label, ['/accounts'], { new: 'account' }), go(s.t('ai.guide.currency.go2'), ['/currencies'], undefined, true)];
    case 'notices': return [go(label, ['/notifications'])];
    case 'backup': return [go(label, ['/export'])];
  }
}

// ---------------------------------------------------------------------------
// The stock market (2026-11-19): the portfolio, one ticker, the dividends.
// Every broker together, whatever is on view in Bolsa de valores. Figures stay
// in each position's own currency: a dollar is never said as pesos here.
// ---------------------------------------------------------------------------

export interface StocksPicture {
  totals: readonly Totals[];
  /** Every position ever held, sold ones included. */
  positions: readonly Valued[];
  names: ReadonlyMap<string, string | null>;
  /** Net dividends of the period asked, by ticker. */
  dividends: readonly { symbol: string; currency: string; netMinor: number }[];
  dividendsLabel: string;
}

/** Money in a position's own currency. */
export type MoneyIn = (minor: number, currency: string) => string;

const stocksButton = (s: Speech, symbol?: string): RichButton => symbol
  ? { label: s.t('ai.stocks.see', { symbol }), ghost: false, route: ['/stocks'], query: { symbol } }
  : { label: s.t('ai.stocks.open'), ghost: false, route: ['/stocks'] };

const pctOf = (value: number) => `${value >= 0 ? '+' : '−'}${new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 }).format(Math.abs(value))} %`;
const signedIn = (money: MoneyIn, minor: number, currency: string) => `${minor >= 0 ? '+' : '−'}${money(Math.abs(minor), currency)}`;

export function stocksOverview(s: Speech, money: MoneyIn, pic: StocksPicture): Answer {
  const held = pic.positions.filter(one => one.position.quantityE8 > 0);
  if (held.length === 0) {
    return { said: { key: 'ai.stocks.none', values: {} }, card: card([], [stocksButton(s)]), next: [] };
  }
  const blocks: RichBlock[] = [];
  for (const total of pic.totals.filter(one => one.held > 0)) {
    const c = total.currency;
    if (pic.totals.length > 1) blocks.push({ lab: s.t('ai.stocks.in', { currency: c }) });
    blocks.push({ line: { k: s.t('ai.stocks.value'), v: money(total.valueMinor, c) } });
    blocks.push({ line: { k: s.t('ai.stocks.paid'), v: money(total.costMinor, c) } });
    if (total.gainMinor !== null) {
      blocks.push({ line: { k: s.t('ai.stocks.gain'), v: `${signedIn(money, total.gainMinor, c)}${total.gainPct !== null ? ` · ${pctOf(total.gainPct)}` : ''}`,
        cls: total.gainMinor >= 0 ? 'ui-g' : 'ui-r' } });
    }
    if (total.dayMinor !== null) blocks.push({ line: { k: s.t('ai.stocks.today'), v: signedIn(money, total.dayMinor, c), cls: total.dayMinor >= 0 ? 'ui-g' : 'ui-r' } });
    if (total.dividendsMinor !== 0) blocks.push({ line: { k: s.t('ai.stocks.dividends'), v: money(total.dividendsMinor, c) } });
    if (total.realizedMinor !== 0) blocks.push({ line: { k: s.t('ai.stocks.realized'), v: signedIn(money, total.realizedMinor, c) } });
    if (total.unquoted > 0) blocks.push({ note: s.t('ai.stocks.unquoted', { count: total.unquoted }) });
  }
  const priced = held.filter(one => one.gainPct !== null).sort((a, b) => b.gainPct! - a.gainPct!);
  const row = (one: Valued): RichBlock => ({ row: {
    icon: (one.gainPct ?? 0) >= 0 ? 'trending-up-outline' : 'trending-down-outline',
    color: (one.gainPct ?? 0) >= 0 ? COLORS.grn : COLORS.red, round: true,
    title: one.position.symbol, value: pctOf(one.gainPct ?? 0),
    lines: [pic.names.get(one.position.symbol) ?? '', money(one.valueMinor, one.position.currency)].filter(Boolean),
  } });
  const up = priced.filter(one => (one.gainPct ?? 0) > 0).slice(0, 3);
  const down = priced.filter(one => (one.gainPct ?? 0) < 0).reverse().slice(0, 2);
  if (up.length > 0) { blocks.push({ lab: s.t('ai.stocks.up') }); up.forEach(one => blocks.push(row(one))); }
  if (down.length > 0) { blocks.push({ lab: s.t('ai.stocks.down') }); down.forEach(one => blocks.push(row(one))); }
  blocks.push({ note: s.t('ai.stocks.info') });

  const main = pic.totals.find(one => one.held > 0)!;
  const said: Said = main.gainMinor === null
    ? { key: 'ai.stocks.answerNoPrice', values: { value: money(main.valueMinor, main.currency), count: held.length } }
    : { key: main.gainMinor >= 0 ? 'ai.stocks.answerUp' : 'ai.stocks.answerDown',
      values: { value: money(main.valueMinor, main.currency), gain: money(Math.abs(main.gainMinor), main.currency),
        pct: pctOf(main.gainPct ?? 0).replace(/^[+−]/, ''), count: held.length } };
  const top = up[0] ?? priced[0] ?? held[0];
  return {
    said, card: card(blocks, [stocksButton(s)]), next: ['ai.next.dividends'],
    ask: top ? [s.t('ai.stocks.askOne', { symbol: top.position.symbol })] : [],
  };
}

export function stockOne(s: Speech, money: MoneyIn, pic: StocksPicture, symbol: string, quantity: (e8: number) => string): Answer {
  const one = pic.positions.find(v => v.position.symbol === symbol);
  if (!one) return { said: { key: 'ai.stocks.unknown', values: { symbol } }, card: card([], [stocksButton(s)]), next: ['ai.next.stocks'] };
  const p = one.position;
  const c = p.currency;
  const name = pic.names.get(symbol);
  const blocks: RichBlock[] = [];
  if (name) blocks.push({ lab: name });
  if (p.quantityE8 === 0) {
    blocks.push({ line: { k: s.t('ai.stocks.sold'), v: money(p.soldMinor, c) } });
    blocks.push({ line: { k: s.t('ai.stocks.realized'), v: signedIn(money, p.realizedMinor, c), cls: p.realizedMinor >= 0 ? 'ui-g' : 'ui-r' } });
    if (p.dividendsMinor + p.taxMinor !== 0) blocks.push({ line: { k: s.t('ai.stocks.dividends'), v: money(p.dividendsMinor + p.taxMinor, c) } });
    return {
      said: { key: 'ai.stocks.one.sold', values: { symbol, result: signedIn(money, p.realizedMinor, c) } },
      card: card(blocks, [stocksButton(s, symbol)]), next: ['ai.next.stocks'],
    };
  }
  blocks.push({ line: { k: s.t('ai.stocks.units'), v: quantity(p.quantityE8) } });
  if (p.averageE6 !== null) blocks.push({ line: { k: s.t('ai.stocks.average'), v: money(Math.round(p.averageE6 / 10_000), c) } });
  if (one.quote) blocks.push({ line: { k: s.t('ai.stocks.price', { date: s.date(one.quote.day) }), v: money(Math.round(one.quote.priceE6 / 10_000), c) } });
  blocks.push({ line: { k: s.t('ai.stocks.paid'), v: money(p.costMinor, c) } });
  blocks.push({ line: { k: s.t('ai.stocks.value'), v: money(one.valueMinor, c) } });
  if (one.gainMinor !== null) {
    blocks.push({ line: { k: s.t('ai.stocks.gain'), v: `${signedIn(money, one.gainMinor, c)}${one.gainPct !== null ? ` · ${pctOf(one.gainPct)}` : ''}`,
      cls: one.gainMinor >= 0 ? 'ui-g' : 'ui-r' } });
  }
  if (one.dayMinor !== null) blocks.push({ line: { k: s.t('ai.stocks.today'), v: signedIn(money, one.dayMinor, c), cls: one.dayMinor >= 0 ? 'ui-g' : 'ui-r' } });
  if (p.dividendsMinor + p.taxMinor !== 0) blocks.push({ line: { k: s.t('ai.stocks.dividends'), v: money(p.dividendsMinor + p.taxMinor, c) } });
  if (!one.quote) blocks.push({ note: s.t('ai.stocks.noPrice') });
  blocks.push({ note: s.t('ai.stocks.info') });
  const said: Said = one.gainMinor === null
    ? { key: 'ai.stocks.one.noPrice', values: { symbol, paid: money(p.costMinor, c) } }
    : { key: one.gainMinor >= 0 ? 'ai.stocks.one.up' : 'ai.stocks.one.down',
      values: { symbol, value: money(one.valueMinor, c), gain: money(Math.abs(one.gainMinor), c), pct: pctOf(one.gainPct ?? 0).replace(/^[+−]/, '') } };
  return { said, card: card(blocks, [stocksButton(s, symbol)]), next: ['ai.next.stocks', 'ai.next.dividends'] };
}

export function stockDividends(s: Speech, money: MoneyIn, pic: StocksPicture): Answer {
  const by = pic.dividends.filter(d => d.netMinor !== 0);
  if (by.length === 0) {
    return { said: { key: 'ai.stocks.div.none', values: { label: pic.dividendsLabel } }, card: card([], [stocksButton(s)]), next: ['ai.next.stocks'] };
  }
  const sums = new Map<string, number>();
  for (const d of by) sums.set(d.currency, (sums.get(d.currency) ?? 0) + d.netMinor);
  const blocks: RichBlock[] = [{ lab: s.t('ai.stocks.div.by', { label: pic.dividendsLabel }) }];
  for (const d of [...by].sort((a, b) => b.netMinor - a.netMinor)) {
    blocks.push({ line: { k: pic.names.get(d.symbol) ? `${d.symbol} · ${pic.names.get(d.symbol)}` : d.symbol, v: money(d.netMinor, d.currency) } });
  }
  for (const [currency, minor] of sums) blocks.push({ line: { k: s.t('ai.stocks.div.total'), v: money(minor, currency), cls: 'ui-g' } });
  blocks.push({ note: s.t('ai.stocks.div.net') });
  const total = [...sums].map(([currency, minor]) => money(minor, currency)).join(' + ');
  return {
    said: { key: 'ai.stocks.div.answer', values: { label: pic.dividendsLabel, total, count: by.length } },
    card: card(blocks, [stocksButton(s)]), next: ['ai.next.stocks'],
  };
}
