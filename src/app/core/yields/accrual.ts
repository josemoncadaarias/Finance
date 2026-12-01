/**
 * The engine: walking an account day by day and writing what it earned.
 *
 * One pass per account, from the day after its opening figure up to the day
 * asked for. Each day needs three things, and each of them is a decision that
 * was made deliberately:
 *
 *   * **The balance it earns on** is the account's ledger balance plus the
 *     earned so far. The bank did pay those yields in even though
 *     The ledger never recorded them, so the money earning interest tomorrow
 *     includes them. Leaving them out would under-pay, more so every year.
 *
 *   * **The rate** is the band in force on that day whose range the balance
 *     falls into. A rate that carries a spend condition (Uala asks for
 *     400,000 spent in the month) applies only in a period that met it: the
 *     month for a rate paid monthly or daily, the N months of a rate paid
 *     every N. The spend of the whole period is what decides, so a period
 *     still running turns the rate on as soon as the threshold is passed and
 *     the earlier days fill in on the next pass. That is why a recompute
 *     restarts at the beginning of the period.
 *
 *   * **The withholding** comes from `tax_parameters`, and is null until every
 *     part of the rule is entered and confirmed. A day it could not decide is
 *     written with the full yield and flagged, never with a silent zero.
 *
 * A day marked `locked` — corrected by hand against a statement — is never
 * rewritten. It still counts towards what has been earned, at the corrected figure.
 *
 * The balances are read once and walked in memory rather than queried per day:
 * five years is under two thousand days, but one query each would be two
 * thousand round trips through the plugin bridge on a phone.
 */

import type { SqlDriver } from '../database/sql-driver';
import type { IsoDate } from '../database/types';
import type {
  ProductEntry, NewYieldDay, ProductBalance, YieldProduct, YieldRate, YieldsRepository,
} from '../database/repositories/yields.repository';
import type { TaxParametersRepository } from '../database/repositories/tax-parameters.repository';
import type { OnProgress } from '../database/export/progress';
import {
  accrueDay, accruePayment, bandFor, rateWhenConditionMissed, ruleForProduct, sharedWithholding,
  type AccruedDay, type RateBand, type WithholdingRule,
} from './yield-math';
import { earliestChange } from './month-marks';
import {
  DEFAULT_METHOD, MethodRunner, learnMethod, paidPeriodsOf, sameMethod, type PayMethod,
} from './pay-method';
import { addDays, addMonthsClamped, daysBetween, eachDay, endOfMonth, monthOf, nextDay, startOfMonth } from './days';

export interface AccrualResult {
  account_id: number;
  /** Null when nothing was done: not enrolled, disabled, or nothing to do. */
  from: IsoDate | null;
  to: IsoDate | null;
  daysWritten: number;
  /** Days left alone because they were corrected by hand. */
  daysLocked: number;
  /** Net added to what has been earned by this pass. */
  netMinor: number;
  withheldMinor: number;
  /** Days whose withholding could not be worked out for lack of parameters. */
  daysWithUnknownWithholding: number;
  /** How many products the account was split into. */
  products: number;
  /** Days that fell back to a lower rate because a monthly condition was missed. */
  daysConditionNotMet: number;
}

/**
 * Which product takes a movement that names none.
 *
 * The usual one, marked by the user - not the first in the list. Sort order
 * records only when each product was created, and Jose created his savings
 * products last, so "the first" is whichever alcancía happened to predate
 * them. Every row seeded into the app names no product, so this is the
 * rule that decides where a re-imported history lands.
 *
 * The first is the fallback for an account where nothing is marked, which the
 * schema makes unlikely: every account had one set when the flag was added.
 */
function absorbsUnassigned(products: readonly YieldProduct[]): number | null {
  const usual = products.find(product => product.is_default === 1);
  return (usual ?? products[0])?.id ?? null;
}

/** Past any date a person will type. Used where an answer has no upper bound. */
const FAR_FUTURE = '9999-12-31';

export class AccrualEngine {
  private readonly db: SqlDriver;
  private readonly yields: YieldsRepository;
  private readonly tax: TaxParametersRepository;

  /**
   * The withholding rule per month, for as long as this engine lives. The
   * figures are dated configuration and do not change while a screen is being
   * drawn, and every account was asking for the same months over again.
   */
  private readonly rules = new Map<string, WithholdingRule | null>();

  /** True while a whole pass is running, so the months are asked for once for all of it. */
  private sharingRules = false;

  constructor(db: SqlDriver, yields: YieldsRepository, tax: TaxParametersRepository) {
    this.db = db;
    this.yields = yields;
    this.tax = tax;
  }

  /**
   * Every enrolled account, up to the same day - or only the ones in `only`,
   * which is how the yields screen works out just the accounts that changed.
   */
  async accrueAll(upTo: IsoDate, onProgress?: OnProgress, only?: readonly number[]): Promise<AccrualResult[]> {
    // Asked once for the whole pass rather than once per account. Cleared
    // first: a parameter confirmed since the last pass has to be seen.
    this.rules.clear();
    this.sharingRules = true;
    try {
      return await this.accrueEach(upTo, onProgress, only);
    } finally {
      this.sharingRules = false;
    }
  }

  private async accrueEach(upTo: IsoDate, onProgress?: OnProgress, only?: readonly number[]): Promise<AccrualResult[]> {
    const accounts = (await this.yields.accounts())
      .filter(account => only === undefined || only.includes(account.account_id));
    const out: AccrualResult[] = [];
    for (const account of accounts) {
      out.push(await this.accrue(account.account_id, upTo));
      await onProgress?.({ done: out.length, total: accounts.length });
    }
    return out;
  }

  /**
   * What each product holds today.
   *
   * The figure someone checks against the bank, product by product, and the
   * one thing this module was missing: an account's own balance is a summary
   * of everything inside it and says nothing about how the parts are doing.
   *
   * It is the stated figure plus what has moved through THAT product since -
   * the same rule the accrual earns on, so the two can never disagree about
   * what a product holds.
   *
   * It can come out negative, and that is worth seeing rather than hiding. A
   * product goes negative when money was taken out of the account against it
   * and never moved in from the product that really had it: the savings
   * account was at zero, a transfer left from it, and the move from the
   * alcancia beside it was forgotten. The negative is the reminder. Earning
   * still floors at zero — a product in the red earns nothing, it does not
   * charge interest.
   */
  async heldByProduct(accountId: number, on: IsoDate, known?: readonly YieldProduct[]): Promise<Map<number, number>> {
    // The caller usually has the products in hand already; asking for them
    // again is a call a phone pays for.
    const products = known ?? await this.yields.products(accountId);
    return (await this.heldByProducts(on, new Map([[accountId, products]]))).get(accountId)!;
  }

  /**
   * The same, for several accounts in five questions however many there are.
   * The yields screen draws every account, and five questions per account is
   * what it used to spend its time on.
   */
  async heldByProducts(
    on: IsoDate, productsOf: ReadonlyMap<number, readonly YieldProduct[]>,
  ): Promise<Map<number, Map<number, number>>> {
    const out = new Map<number, Map<number, number>>();
    for (const accountId of productsOf.keys()) out.set(accountId, new Map());
    const ids = [...productsOf].filter(([, products]) => products.length > 0).map(([id]) => id);
    if (ids.length === 0) return out;
    const list = `(${ids.map(() => '?').join(', ')})`;

    const openings = new Map((await this.db.query<{ account_id: number; opening_on: IsoDate }>(
      `SELECT account_id, opening_on FROM yield_accounts WHERE account_id IN ${list}`, ids))
      .map(row => [row.account_id, row.opening_on]));

    // What the whole account holds at the end of `on`: its opening balance
    // and every movement up to that day. The balance a product that follows
    // the account shows.
    const accountOn = new Map((await this.db.query<{ id: number; balance_minor: number }>(
      `SELECT a.id, a.opening_balance_minor + COALESCE((
                SELECT SUM(t.amount_minor) FROM transactions t
                WHERE t.account_id = a.id AND t.occurred_on <= ?), 0) AS balance_minor
       FROM accounts a WHERE a.id IN ${list}`, [on, ...ids]))
      .map(row => [row.id, row.balance_minor]));

    // Every product's stated balances, and what has moved through each of
    // them, in one question each rather than two per product.
    const histories = await this.yields.productBalancesOf(ids);
    const asked = new Map<number, { since: Map<number, IsoDate>; absorbs: number | null; typedAt: Map<number, string | null> }>();
    for (const accountId of ids) {
      const products = productsOf.get(accountId)!;
      const opening = openings.get(accountId) ?? on;
      const since = new Map<number, IsoDate>();
      const typedAt = new Map<number, string | null>();
      for (const product of products) {
        if (product.source !== 'manual') continue;
        // No balance at all means no start date has been chosen, so counting
        // starts where this module started: the day the account was enrolled.
        const figure = (histories.get(product.id) ?? []).at(-1);
        since.set(product.id, figure?.valid_from ?? opening);
        // On the figure's own day, only what was recorded after it was typed.
        typedAt.set(product.id, figure?.created_at ?? null);
      }
      asked.set(accountId, { since, absorbs: absorbsUnassigned(products), typedAt });
    }
    const moved = await this.yields.movedInProductsOf(asked);

    for (const accountId of ids) {
      heldIn(productsOf.get(accountId)!, out.get(accountId)!, accountOn.get(accountId) ?? 0, histories, moved);
    }
    return out;
  }

  async accrue(accountId: number, upTo: IsoDate): Promise<AccrualResult> {
    // On its own, the rule is read again: a tax parameter may have been
    // confirmed since the last time this engine was asked. Inside a whole
    // pass it is read once, in accrueAll.
    if (!this.sharingRules) this.rules.clear();
    const nothing: AccrualResult = {
      account_id: accountId, from: null, to: null, daysWritten: 0, daysLocked: 0,
      netMinor: 0, withheldMinor: 0, daysWithUnknownWithholding: 0,
      daysConditionNotMet: 0, products: 0,
    };

    const enrolled = await this.yields.account(accountId);
    if (!enrolled || enrolled.enabled === 0) return nothing;

    // Before anything else, and outside the decision about where to resume:
    // a day after today is wrong whatever the rest of this concludes, and the
    // early return below is exactly the path that used to leave one behind.
    await this.yields.clearFutureDays(accountId, upTo);

    // Where to resume. A period already partly accrued is redone from its first
    // day, because a spend condition can only be judged on the whole period:
    // the month, or the N months of a bonus paid every N.
    const last = await this.yields.lastWorkedOutDay(accountId);
    const rates = await this.yields.rateHistory(accountId);
    // The day the bank actually paid, where the person corrected it.
    const corrections = await this.yields.paymentDates(accountId);
    const paidInstead = new Map(corrections
      .map(row => [`${row.product_id}|${row.component}|${row.due_on}`, row.paid_on]));
    // A payday the person corrected is a day the money really landed, so it
    // behaves like a deposit that day: in the balance the day closes with,
    // and so in the base of the day after (Jose, 2026-10-05: Ualá's bonus
    // landed on the 3rd and the 3rd's yield, worked out on the 2nd's close,
    // had moved). The payday the app works out by itself keeps its rule.
    const handedOver = new Set(corrections.map(row => `${row.product_id}|${row.paid_on}`));

    // An account always has at least one product. Without one there is
    // nothing to accrue on, and saying so beats writing zeroes.
    const products = await this.yields.products(accountId);
    if (products.length === 0) return nothing;

    // Where the walk starts.
    //
    // Each product says the day it starts earning and the day before it is
    // where its own record ends, so the first day the app can work out for it
    // is the day after. The account walks from the earliest of them and each
    // product sits out the days before its own - which is what lets one
    // product of an account begin months after another, as Pibank's CDTs do.
    //
    // It was one date per account until 2026-09-22, overruling what each
    // product said about itself. Migration 041 gave every product the day its
    // account was already starting it from, so moving it here moved nothing.
    const earliest = startsOn(products, enrolled.opening_on)
      .reduce((first, day) => day < first ? day : first);
    const firstEver = nextDay(earliest);

    let resume = last === null ? firstEver : startOfMonth(last);
    if (last !== null) {
      for (const rate of rates) {
        if (rate.requires_monthly_spend_minor === null || rate.valid_from > last) continue;
        const period = spendPeriodFor(rate.payout, rate.payout_months ?? 1, rate.valid_from, last);
        if (period.from < resume) resume = period.from;
      }
    }

    // What was spent, read once: it decides the periods behind `resume` as
    // well as the ones about to be worked out.
    const spentBetween = await this.spendCounter(accountId, upTo);

    // A spending bonus already judged is only final while what was spent in
    // its period is unchanged - and the ordinary way to change it is to type
    // a purchase in late, or import last month's statement. Resuming from the
    // top of the last month worked out never looked back: a September
    // purchase entered in October, lifting September over the threshold, left
    // September's bonus at nothing for good. Jose asked on 2026-09-24 whether
    // the bonus was really being judged right; this is what it was not doing.
    const rejudge = last === null ? null
      : await this.periodJudgedWrongly(accountId, rates, resume, spentBetween);
    if (rejudge !== null && rejudge < resume) resume = rejudge;

    // A movement, an entry, a typed balance or a rate dated in a month
    // already worked out changes that month and every day after it - and
    // resuming from the top of the last month never looked back, so a
    // deposit dated 20 September and typed in October left September's
    // yields on the old balance for good (measured 2026-09-24; the only cure
    // was "Recalcular"). Each pass keeps, per account, a mark of what each
    // month holds; the earliest month that differs now is where to resume.
    //
    // The first pass after this arrives has no marks to compare with, and
    // goes back nowhere: it only writes them, so nothing already worked out
    // is touched by the update itself. Locked days are kept whatever is
    // redone, as with "Recalcular".
    const marks = await this.yields.monthMarks(accountId);
    const before = last === null ? null : await this.yields.storedMonthMarks(accountId);
    const changed = before === null ? null : earliestChange(before, marks);
    if (changed !== null && changed < resume) resume = changed;

    // Days missing between two days already worked out are worked out again
    // from the top of their month (Dale, 2026-10-28: 25-30 September lost).
    const missing = last === null ? null : await this.yields.firstMissingDay(accountId);
    if (missing !== null && startOfMonth(missing) < resume) resume = startOfMonth(missing);

    // How each monthly product's bank works its yield out, learned from the
    // payments corrected by hand (2026-12-01). When that changes - or the
    // first time an account is looked at since it was built - the month
    // before this one is worked out again, the payment the person checks on
    // the 1st; older months stay as they were.
    const { methods, changed: methodsChanged } = await this.learnPayMethods(accountId, products, rates, corrections);
    if (methodsChanged && last !== null) {
      const previous = startOfMonth(addDays(startOfMonth(upTo), -1));
      if (previous < resume) resume = previous;
    }

    const from = resume < firstEver ? firstEver : resume;
    if (from > upTo) {
      await this.yields.rememberMonthMarks(accountId, marks);
      return nothing;
    }

    return this.db.transaction(async () => {
      await this.yields.clearDays(accountId, from);

      const balances = await this.dailyBalances(accountId, upTo);

      const entries: ProductEntry[] = await this.yields.adjustments(accountId);
      const takenOut = await this.yields.withdrawals(accountId);

      // What each product's own movements add up to, day by day. A movement
      // that names no product is the first product's, which is the rule that
      // held for every account before one could be named at all.
      const movedInto = new Map<number, DayBalance[]>();
      const takesUnassigned = absorbsUnassigned(products);
      for (const product of products) {
        movedInto.set(product.id, await this.dailyBalances(
          accountId, upTo, product.id, product.id === takesUnassigned));
      }

      const balancesOf = new Map<number, ProductBalance[]>();
      for (const product of products) {
        balancesOf.set(product.id, await this.yields.productBalances(product.id));
      }
      // What moved through a typed product on the very day its figure is
      // dated, but after the figure was typed: it is not inside the figure.
      // A product created with 0 and given 200,000 the same day earned
      // nothing at all, because the day's movements were all taken as
      // already counted (Jose, Pibank, 2026-10-01). The same rule an entry on
      // a product already follows.
      const sameDayAfter = new Map<string, number>();
      for (const product of products) {
        if (product.source !== 'manual') continue;
        const typed = (balancesOf.get(product.id) ?? []).filter(entry => entry.created_at);
        if (typed.length === 0) continue;
        const days = [...new Set(typed.map(entry => entry.valid_from))];
        const scope = product.id === takesUnassigned ? '(product_id IS NULL OR product_id = ?)' : 'product_id = ?';
        const moves = await this.db.query<{ on_date: IsoDate; amount_minor: number; created_at: string }>(
          `SELECT occurred_on AS on_date, amount_minor, created_at FROM transactions
           WHERE account_id = ? AND ${scope} AND occurred_on IN (${days.map(() => '?').join(', ')})`,
          [accountId, product.id, ...days]);
        for (const move of moves) {
          // The figure of that day, the last one typed if there were several.
          const figure = typed.filter(entry => entry.valid_from === move.on_date).at(-1)!;
          if (move.created_at < figure.created_at!) continue;
          const key = `${product.id}|${move.on_date}`;
          sameDayAfter.set(key, (sameDayAfter.get(key) ?? 0) + move.amount_minor);
        }
      }
      // Anything that lands on a product inside the range being worked
      // out has to be part of it from that day on. The starting figure
      // above only covers what happened BEFORE the range, so without this
      // an entry dated on the Wednesday left Thursday onwards still
      // earning on the old balance: the total came out right and every
      // day after it was quietly too small.
      const arriving = new Map<string, number>();
      const land = (day: IsoDate, productId: number, amount: number) => {
        const key = `${productId}|${day}`;
        arriving.set(key, (arriving.get(key) ?? 0) + amount);
      };
      const locked = new Map(
        (await this.yields.days(accountId, from, upTo))
          .filter(day => day.locked === 1)
          .map(day => [`${day.product_id}|${day.component}|${day.on_date}`, day]));

      // Locked days that no rate in force reaches on its own still count, and
      // still land: a closed CDT's payment, kept on the product it matured
      // into under a name of its own.
      const usedLocked = new Set<string>();

      // The rule can change from one day to the next, and asking the database
      // for it on every one of two thousand days would be the slow part. Kept
      // on the engine rather than on the walk: every account asks the same
      // question of the same months, and thirteen accounts asked it again each.
      const ruleFor = async (day: IsoDate): Promise<WithholdingRule | null> => {
        const key = monthOf(day);
        if (!this.rules.has(key)) this.rules.set(key, await this.tax.withholdingRule(day));
        return this.rules.get(key) ?? null;
      };

      // Every day the walk works out, written in one go at the end of it. One
      // call per day is what made opening the screen slow on the phone.
      const written: NewYieldDay[] = [];

      // A monthly component worked out its bank's way, one runner per payment:
      // interest on interest and the rounding of the period's total carry
      // from one day of the payment to the next.
      const runners = new Map<string, MethodRunner>();
      const runnerOf = (key: string, method: PayMethod) => {
        let runner = runners.get(key);
        if (!runner) { runner = new MethodRunner(method); runners.set(key, runner); }
        return runner;
      };

      const result: AccrualResult = { ...nothing, from, to: upTo, products: products.length };

      // What was already earned is a RECORD, not money to add to the balance.
      //
      // This took four attempts to get right, so it is worth stating plainly:
      // the figure Jose entered per account is what that account had already
      // earned historically, and that money is already sitting inside the
      // balance. Adding it to the base counts it twice - it is what made
      // Rappi cuenta earn on 72.8 million when the account holds 67.9, and
      // what pushed one of Dale's alcancias over the withholding threshold.
      //
      // So every product starts at zero here. What grows during the walk is
      // only what THIS app worked out, which the balance genuinely does not
      // know about yet, and which therefore genuinely does compound.
      const earnedOf = new Map<number, number>(products.map(product => [product.id, 0]));
      const ledgerProduct = products.find(product => product.source === 'ledger');

      // An entry says which product it landed in when the user knows. When
      // it does not, it goes to the product that follows the account
      // balance, and failing that to the first one - the same order the
      // what has been earned follows.
      const fallbackProduct = ledgerProduct?.id ?? products[0].id;

      // A component paid monthly works its yield out every day and hands it
      // over at the end of the month. Until then the money is not in the
      // account and is not earning: it waits here, keyed by product and
      // component, and joins the base on the day it is actually paid.
      //
      // Keyed by product and payday, so a component paid every six months and
      // one paid every month can wait side by side.
      const waiting = new Map<string, number>();

      const creditTo = (productId: number, payout: 'daily' | 'monthly', paidOn: IsoDate, net: number) => {
        if (payout === 'daily') {
          earnedOf.set(productId, (earnedOf.get(productId) ?? 0) + net);
          return;
        }
        const key = `${productId}|${paidOn}`;
        waiting.set(key, (waiting.get(key) ?? 0) + net);
      };

      // A payment can span more than the stretch this walk redoes: a rate paid
      // every three months, worked out again from the first of its second
      // month, still owes what its first month earned. Those days sit before
      // `from` and are not redone, so what they are owed is carried in here to
      // land on the payday it belongs to.
      for (const earlier of await this.yields.days(accountId, undefined, addDays(from, -1))) {
        if (earlier.payout !== 'monthly' || earlier.paid_on === null || earlier.paid_on < from) continue;
        const key = `${earlier.product_id}|${earlier.paid_on}`;
        waiting.set(key, (waiting.get(key) ?? 0) + (earlier.actual_net_minor ?? earlier.net_minor));
      }
      const productOf = (id: number | null) =>
        products.some(product => product.id === id) ? (id as number) : fallbackProduct;

      /*
       * A balance typed in is the whole truth on its day - and that includes
       * everything the bank had handed over by then.
       *
       * The engine added what it had worked out on top of the newest figure
       * without asking WHEN each piece was paid, so a yield paid on the very
       * day the balance was read was counted twice: once inside the figure and
       * once on top of it. The yields screen never did - "a day paid on the day
       * the balance was read is already in that figure" - so the two disagreed
       * by one day's yield, and every day after was worked out on that much too
       * much. Found by Jose on Dale, 2026-09-24: both alcancías earn from the
       * 9th, so the walk starts on the 10th, the day their balance was read,
       * and each day came out 0.76 above what the bank paid. Worked out the way
       * below, the three days he had corrected against his statements come out
       * to the centavo.
       *
       * So, for a product whose balance is typed in: only what lands AFTER the
       * figure's day counts on top of it, plus anything written on that same
       * day after the figure was - the screen's rule, word for word.
       */
      const anchorOf = (productId: number, day: IsoDate): ProductBalance | null => {
        const product = products.find(one => one.id === productId);
        if (!product || product.source !== 'manual') return null;
        let found: ProductBalance | null = null;
        for (const entry of balancesOf.get(productId) ?? []) {
          if (entry.valid_from > day) break;
          found = entry;
        }
        return found;
      };
      /** Whether something dated `on`, written at `writtenAt`, is outside the figure. */
      const afterFigure = (productId: number, on: IsoDate, upTo: IsoDate, writtenAt?: string | null) => {
        const anchor = anchorOf(productId, upTo);
        if (anchor === null) return true;
        if (on > anchor.valid_from) return true;
        // Exactly the screen's test: no time on the figure counts it in, and
        // one written at the same moment or later is after it.
        if (on !== anchor.valid_from) return false;
        return !anchor.created_at || (!!writtenAt && writtenAt >= anchor.created_at);
      };

      /** On the day a figure was read, only what was written after it is outside it. */
      const afterOnFigureDay = (productId: number, day: IsoDate) => {
        let after = 0;
        for (const entry of entries) {
          if (entry.on_date === day && productOf(entry.product_id) === productId
              && afterFigure(productId, day, day, entry.created_at)) after += entry.amount_minor;
        }
        for (const taken of takenOut) {
          if (taken.on_date === day && productOf(taken.product_id ?? null) === productId
              && afterFigure(productId, day, day, taken.created_at)) after -= taken.amount_minor;
        }
        return after;
      };

      // What landed before this stretch still earns in it. Every product used
      // to start the walk at zero, which was right only while the stretch began
      // on the first day ever: from the second month on, the yield already paid
      // and every entry made before the 1st fell out of the base, and the month
      // was worked out on less than the product held. An entry made on the day
      // the account started lands that night, so it earns from the first day.
      const before = from > firstEver ? await this.yields.days(accountId, firstEver, addDays(from, -1)) : [];
      for (const earlier of before) {
        const paid = earlier.paid_on ?? (earlier.payout === 'monthly' ? endOfMonth(earlier.on_date) : earlier.on_date);
        // Still owed on `from`: carried into `waiting` above instead.
        if (paid >= from) continue;
        if (!afterFigure(earlier.product_id, paid, addDays(from, -1))) continue;
        earnedOf.set(earlier.product_id,
          (earnedOf.get(earlier.product_id) ?? 0) + (earlier.actual_net_minor ?? earlier.net_minor));
      }
      // The opening figure summarises everything before its date, so an entry
      // back there would be counted twice.
      for (const entry of entries) {
        if (entry.on_date < enrolled.opening_on || entry.on_date >= from) continue;
        const id = productOf(entry.product_id);
        if (!afterFigure(id, entry.on_date, addDays(from, -1), entry.created_at)) continue;
        earnedOf.set(id, (earnedOf.get(id) ?? 0) + entry.amount_minor);
      }
      for (const taken of takenOut) {
        if (taken.on_date < enrolled.opening_on || taken.on_date >= from) continue;
        const id = productOf(taken.product_id ?? null);
        if (!afterFigure(id, taken.on_date, addDays(from, -1), taken.created_at)) continue;
        earnedOf.set(id, (earnedOf.get(id) ?? 0) - taken.amount_minor);
      }

      for (const entry of entries) {
        if (entry.on_date < from || entry.on_date > upTo) continue;
        land(entry.on_date, productOf(entry.product_id), entry.amount_minor);
      }
      for (const taken of takenOut) {
        if (taken.on_date < from || taken.on_date > upTo) continue;
        // From the product it left, when it says - a CDT's yield paid into the
        // product it matured into - and otherwise where unassigned money goes.
        land(taken.on_date, productOf(taken.product_id ?? null), -taken.amount_minor);
      }

      for (const day of eachDay(from, upTo)) {
        const rule = await ruleFor(day);

        // A figure dated today holds everything up to today: nothing worked
        // out before it goes on top.
        for (const product of products) {
          if (anchorOf(product.id, day)?.valid_from === day) earnedOf.set(product.id, 0);
        }

        // Payday: a payment lands at the start of the day it is made, and
        // earns from that day on - like money deposited that day. Paid on the
        // 1st, it is the month's whole yield, last day included, and the new
        // month earns on it from its first day. A figure typed on or after the
        // payday already holds it.
        for (const [key, owed] of waiting) {
          const [product, paidOn] = key.split('|');
          if ((handedOver.has(key) ? addDays(paidOn, 1) : paidOn) > day) continue;
          waiting.delete(key);
          const anchor = anchorOf(Number(product), day);
          if (anchor && paidOn <= anchor.valid_from) continue;
          earnedOf.set(Number(product), (earnedOf.get(Number(product)) ?? 0) + owed);
        }

        // What one day of one product pays, written and credited.
        const record = (productId: number, component: string, payout: 'daily' | 'monthly', paidOn: IsoDate, accrued: AccruedDay,
            open: number | null = null, close: number | null = null) => {
          written.push({
            open_minor: open,
            close_minor: close,
            product_id: productId,
            account_id: accountId,
            component,
            payout,
            on_date: day,
            paid_on: paidOn,
            balance_minor: accrued.balance_minor,
            annual_rate_scaled: accrued.annual_rate_scaled,
            gross_minor: accrued.gross_minor,
            withholding_minor: accrued.withholding_minor,
            net_minor: accrued.net_minor,
            withholding_unknown: accrued.withholding_unknown ? 1 : 0,
          });
          creditTo(productId, payout, paidOn, accrued.net_minor);
          result.daysWritten += 1;
          result.netMinor += accrued.net_minor;
          result.withheldMinor += accrued.withholding_minor;
          if (accrued.withholding_unknown) result.daysWithUnknownWithholding += 1;
        };

        // A savings product's withholding waits for the rest of the account's
        // products of the day: the threshold is measured on what the whole
        // account pays that day, not on each product (Dale's September 2026
        // statement: 7 % of both alcancías together, each one alone under the
        // threshold; Jose, 2026-10-01).
        const sharing: { productId: number; component: string; payout: 'daily' | 'monthly'; paidOn: IsoDate; accrued: AccruedDay; open: number; close: number }[] = [];

        /** What a typed product holds on this day: its figure and what moved through it since. */
        const typedHeld = (productId: number) => statedOn(balancesOf.get(productId) ?? [], day,
          movedInto.get(productId) ?? [], true, sameDayAfter, productId);
        /** The same, at the CLOSE of this day: what moved today counts. */
        const typedClose = (productId: number) => statedThrough(balancesOf.get(productId) ?? [], day,
          movedInto.get(productId) ?? [], sameDayAfter, productId);
        /** What a product has earned and not yet seen in its balance, at the close of this day. */
        const earnedAtClose = (productId: number) => {
          if (anchorOf(productId, day)?.valid_from === day) return afterOnFigureDay(productId, day);
          let earned = (earnedOf.get(productId) ?? 0) + (arriving.get(`${productId}|${day}`) ?? 0);
          // A payday corrected to today lands tomorrow morning in the open
          // rule; in the bank's own count it is in today's close.
          const key = `${productId}|${day}`;
          if (handedOver.has(key)) earned += waiting.get(key) ?? 0;
          return earned;
        };

        for (const product of products) {
          // A product earns nothing before the day it starts earning from, and
          // nothing on that day either: that day's own earning lands on the
          // next one, like every other day here.
          if (day <= (product.earns_from || enrolled.opening_on)) continue;

          // What the product holds on this day.
          //
          // A stated balance is a figure Jose read off the bank on a date, and
          // it is the whole truth about that product on that date - not a part
          // of a sum. Everything that has moved in or out of the account since
          // then is added on top, so a deposit made afterwards earns like any
          // other money.
          //
          // The movements go to the first product. A movement never says which
          // product it landed in, and putting it in all of them would count it
          // once per product; the drift check is what surfaces a guess gone
          // stale. With one product - which is every account but Dale - there is
          // nothing to guess.
          // A product that names a figure is that figure, plus whatever has
          // moved through THAT product since - not whatever moved through the
          // account. Before movements could name a product, the first one
          // absorbed all of them, which is why a transfer between two products
          // of one account moved neither.
          //
          // And the product that follows the account holds what the others
          // left: the account's balance less what the typed products hold of
          // it. Taking the whole balance counted every peso moved into a typed
          // product twice - once there and once here - and earned on both.
          const held = product.source === 'manual'
            ? typedHeld(product.id)
            : balanceOn(balances, day) - products
                .filter(other => other.source === 'manual')
                .reduce((sum, other) => sum + typedHeld(other.id), 0);

          /*
           * The floor is on the WHOLE base, not on the ledger half of it.
           *
           * A product's ledger share goes negative when more has been moved
           * out of it than the ledger ever put in - which is exactly what
           * happens when the yields it had gathered are transferred out with
           * the rest. Jose emptied Plata's savings product into its other
           * product, and the transfer carried the 379.94 of yield with it,
           * because that is the money the bank really had there.
           *
           * Clamping the ledger share to zero first threw that away and then
           * added what had been earned back on top, so the product went on earning
           * 0.07 a day on 380.08 that had already left it. He read the screen
           * and asked where the balance had come from; it had come from
           * counting the same yield twice.
           *
           * Taking what was moved out off what had been earned first leaves nothing,
           * which is what the product holds. Where the ledger share is not
           * negative - every other product in his data - both spellings give
           * the same figure, because both halves are already positive.
           */
          const base = Math.max(0, held + (earnedOf.get(product.id) ?? 0));
          // What it holds when the day closes: today's movements and arrivals
          // in. The way a bank that pays once a month counts the day.
          const heldClose = product.source === 'manual'
            ? typedClose(product.id)
            : balanceOn(balances, day) - products
                .filter(other => other.source === 'manual')
                .reduce((sum, other) => sum + typedClose(other.id), 0);
          const close = Math.max(0, heldClose + earnedAtClose(product.id));

          // Every component earns on the same base and is worked out apart:
          // each has its own rate, its own condition and its own payday, and
          // the withholding threshold in articulo 1.2.4.2.87 is measured per
          // payment: one component of the whole account's day (`sharing`).
          for (const [component, bands] of componentsInForce(ratesFor(rates, product.id), day)) {
            const lockedDay = locked.get(`${product.id}|${component}|${day}`);

            if (lockedDay) {
              usedLocked.add(`${product.id}|${component}|${day}`);
              // Left exactly as it was, and still part of what has been earned.
              const net = lockedDay.actual_net_minor ?? lockedDay.net_minor;
              const lockedPaid = lockedDay.paid_on ?? (lockedDay.payout === 'daily' ? day : endOfMonth(day));
              if (lockedDay.payout === 'monthly' && product.kind !== 'cdt') {
                runnerOf(`${product.id}|${component}|${paidOnFor('monthly', bands[0].payoutMonths, bands[0].payoutFrom, day)}`,
                  methods.get(`${product.id}|${component}`) ?? DEFAULT_METHOD).carry(net);
              }
              creditTo(product.id, lockedDay.payout, lockedPaid, net);
              result.daysLocked += 1;
              continue;
            }

            // A monthly payment is worked out its bank's way; a daily one stays
            // on the balance the day before closed with, which its banks match.
            const cdtProduct = product.kind === 'cdt';
            const monthlyRunner = !cdtProduct && bands.every(one => one.payout === 'monthly')
              ? methods.get(`${product.id}|${component}`) ?? DEFAULT_METHOD
              : null;
            const earnsOn = monthlyRunner?.base === 'close' ? close : base;
            const dayBase = monthlyRunner
              ? runnerOf(`${product.id}|${component}|${paidOnFor('monthly', bands[0].payoutMonths, bands[0].payoutFrom, day)}`, monthlyRunner).baseOf(earnsOn)
              : earnsOn;

            let band = bandFor(bands, dayBase);
            if (band === null) continue;
            // A CDT is never worked out day by day: it pays once, on the day it
            // matures, for its whole term. Every other day earns it nothing, and
            // a CDT whose terms are not set earns nothing at all.
            const cdt = product.kind === 'cdt';
            if (cdt && !(product.opened_on && product.term_months
                && addMonthsClamped(product.opened_on, product.term_months) === day)) continue;
            const payout = cdt ? 'monthly' : band.payout;
            const due = cdt ? day : paidOnFor(payout, band.payoutMonths, band.payoutFrom, day);
            const paidOn = payout === 'monthly' && !cdt
              ? paidInstead.get(`${product.id}|${component}|${due}`) ?? due
              : due;

            if (band.requiresMonthlySpendMinor != null) {
              const period = spendPeriodFor(band.payout, band.payoutMonths, band.payoutFrom, day);
              if (spentBetween(period.from, period.to) < band.requiresMonthlySpendMinor) {
                // A spending bonus that was not earned pays nothing, and says
                // so with a rate of zero. Rates recorded before the bonus
                // was its own line may still name a fallback rate.
                band = { ...band, annual_rate_scaled: rateWhenConditionMissed(band.fallbackAnnualRateScaled) };
                result.daysConditionNotMet += 1;
              }
            }

            // The kind of product decides the withholding - a CDT has none of
            // the daily threshold a savings product has - and how the yield is
            // worked out: a CDT's whole term at once, on its balance the day it
            // matures.
            const withholdingRule = ruleForProduct(product.kind, rule);
            const shared = !cdt && product.withholding === 1 && withholdingRule !== null;
            const runner = monthlyRunner && payout === 'monthly'
              ? runnerOf(`${product.id}|${component}|${due}`, monthlyRunner) : null;
            const gross = runner ? runner.next(earnsOn, band.annual_rate_scaled) : undefined;
            const accrued = cdt
              ? accruePayment(base, band, daysBetween(product.opened_on!, day), withholdingRule, product.withholding === 1)
              : accrueDay(dayBase, band, withholdingRule, product.withholding === 1 && !shared, gross);
            if (shared) {
              sharing.push({ productId: product.id, component, payout, paidOn, accrued, open: base, close });
              continue;
            }
            record(product.id, component, payout, paidOn, accrued, base, close);
          }
        }

        // The account's day as one payment per component: the threshold on
        // the sum, and the withholding shared out so its total is exact.
        for (const component of new Set(sharing.map(one => one.component))) {
          const parts = sharing.filter(one => one.component === component);
          const withheld = sharedWithholding(parts.map(one => one.accrued.gross_minor), rule!);
          parts.forEach((one, i) => record(one.productId, one.component, one.payout, one.paidOn, {
            ...one.accrued,
            withholding_minor: withheld[i],
            net_minor: one.accrued.gross_minor - withheld[i],
          }, one.open, one.close));
        }

        // At the close of the day, so what arrived earns from the next one.
        // That is the same rule the opening figure follows: a figure
        // recorded on a day already covers that day.
        for (const product of products) {
          const landed = arriving.get(`${product.id}|${day}`);
          if (landed) earnedOf.set(product.id, (earnedOf.get(product.id) ?? 0) + landed);
        }

        for (const [key, fixed] of locked) {
          if (fixed.on_date !== day || usedLocked.has(key)) continue;
          if (!products.some(product => product.id === fixed.product_id)) continue;
          creditTo(fixed.product_id, 'monthly', day, fixed.actual_net_minor ?? fixed.net_minor);
        }

        // The day a figure was read ends with that figure: what was paid today
        // is in it. Only an entry recorded after it was typed is not.
        for (const product of products) {
          const anchor = anchorOf(product.id, day);
          if (anchor?.valid_from !== day) continue;
          earnedOf.set(product.id, afterOnFigureDay(product.id, day));
        }

      }

      await this.yields.putDays(written);
      // Inside the walk's transaction: the marks say what these days were
      // worked out from only if the days themselves were written.
      await this.yields.rememberMonthMarks(accountId, marks);
      return result;
    });
  }

  /**
   * How each monthly component of the account's products is worked out, as
   * learned from the whole months the person corrected
   * (`core/yields/pay-method.ts`), and whether that changed since the last
   * pass - or the account was never looked at, which is the first pass after
   * this was built. A component with nothing corrected yet keeps the default.
   */
  private async learnPayMethods(
    accountId: number,
    products: readonly YieldProduct[],
    rates: readonly YieldRate[],
    corrections: readonly { product_id: number; paid_on: IsoDate }[],
  ): Promise<{ methods: Map<string, PayMethod>; changed: boolean }> {
    const stored = await this.yields.payMethods();
    const next = { ...stored };
    let changed = !stored['@' + accountId]?.seen;
    next['@' + accountId] = { seen: 1 };
    const methods = new Map<string, PayMethod>();

    for (const product of products) {
      if (product.kind === 'cdt') continue;
      const monthly = new Set(ratesFor([...rates], product.id)
        .filter(rate => rate.payout === 'monthly').map(rate => rate.component));
      if (monthly.size === 0) continue;
      const rows = await this.yields.productDays(product.id);
      const handedOver = new Set(corrections
        .filter(row => row.product_id === product.id).map(row => row.paid_on));
      for (const component of monthly) {
        const key = `${product.id}|${component}`;
        const learned = learnMethod(paidPeriodsOf(rows, component, handedOver));
        const before = stored[key];
        if (learned) {
          methods.set(key, learned.method);
          const was = before && before.base ? before as PayMethod : null;
          if (!was || !sameMethod(was, learned.method)) changed = true;
          next[key] = { ...learned.method, gap: learned.gap, periods: learned.periods };
        } else if (before) {
          delete next[key];
          changed = true;
        }
      }
    }
    if (changed) await this.yields.setPayMethods(next);
    return { methods, changed };
  }

  /**
   * The account's ledger balance at the end of every day it moved on.
   *
   * Read as one row per day with a running total, so the walk above can find
   * any day's balance without another query.
   */
  private async dailyBalances(
    accountId: number,
    upTo: IsoDate,
    productId?: number,
    takesUnassigned = false,
  ): Promise<DayBalance[]> {
    // The opening balance belongs to the account, not to any one product, so
    // a per-product walk starts from zero and counts only what moved.
    const opening = productId === undefined
      ? await this.db.queryOne<{ opening_balance_minor: number }>(
          'SELECT opening_balance_minor FROM accounts WHERE id = ?', [accountId])
      : { opening_balance_minor: 0 };

    // `productId` undefined means the whole account. Otherwise it is one
    // product's own movements - and for the first product, the movements that
    // named no product at all as well, which is where they have always gone.
    //
    // Both halves matter for the first product. Taking only the unnamed ones
    // lost every movement filed against it by name, so moving money out of
    // the savings account into a CDT credited the CDT and left the savings
    // account where it was.
    const scope = productId === undefined ? ''
      : takesUnassigned ? 'AND (product_id IS NULL OR product_id = ?)'
      : 'AND product_id = ?';
    const values: unknown[] = [accountId, upTo];
    if (productId !== undefined) values.push(productId);

    const moves = await this.db.query<{ on_date: IsoDate; total: number }>(
      `SELECT occurred_on AS on_date, SUM(amount_minor) AS total
       FROM transactions
       WHERE account_id = ? AND occurred_on <= ? ${scope}
       GROUP BY occurred_on
       ORDER BY occurred_on`,
      values);

    let running = opening?.opening_balance_minor ?? 0;
    const out: DayBalance[] = [{ on_date: '0000-01-01', balance_minor: running }];
    for (const move of moves) {
      running += move.total;
      out.push({ on_date: move.on_date, balance_minor: running });
    }
    return out;
  }

  /**
   * The start of the earliest period already worked out whose spending
   * condition would be judged the other way today, or null.
   *
   * Read from what was written rather than remembered beside it: a day of a
   * conditional component carries the rate it was paid at, and that rate says
   * whether its period met the condition - the full rate if it did, the rate
   * for a missed condition if not. So nothing new is stored, a restored
   * backup needs nothing, and a purchase that was DELETED is caught exactly
   * like one that was added. Where the two rates are the same the answer
   * makes no difference to the money, and none is looked for.
   *
   * Only the days before `before`: everything from there on is about to be
   * worked out again anyway. Locked days are left alone, as everywhere else.
   */
  private async periodJudgedWrongly(
    accountId: number,
    rates: readonly YieldRate[],
    before: IsoDate,
    spentBetween: (from: IsoDate, to: IsoDate) => number,
  ): Promise<IsoDate | null> {
    const conditional = rates.filter(rate => rate.requires_monthly_spend_minor !== null);
    if (conditional.length === 0) return null;

    const components = [...new Set(conditional.map(rate => rate.component))];
    const days = await this.db.query<{ component: string; on_date: IsoDate; annual_rate_scaled: number }>(
      `SELECT component, on_date, annual_rate_scaled FROM yield_days
       WHERE account_id = ? AND on_date < ? AND locked = 0
         AND component IN (${components.map(() => '?').join(', ')})`,
      [accountId, before, ...components]);

    let earliest: IsoDate | null = null;
    for (const day of days) {
      // The conditional rate of that component in force on that day.
      let rate: YieldRate | null = null;
      for (const candidate of conditional) {
        if (candidate.component !== day.component || candidate.valid_from > day.on_date) continue;
        if (rate === null || candidate.valid_from > rate.valid_from) rate = candidate;
      }
      if (rate === null) continue;

      const missedRate = rateWhenConditionMissed(rate.fallback_annual_rate_scaled);
      if (missedRate === rate.annual_rate_scaled) continue;

      const period = spendPeriodFor(rate.payout, rate.payout_months ?? 1, rate.valid_from, day.on_date);
      const metNow = spentBetween(period.from, period.to) >= rate.requires_monthly_spend_minor!;
      const metThen = day.annual_rate_scaled !== missedRate;
      if (metNow !== metThen && (earliest === null || period.from < earliest)) earliest = period.from;
    }
    return earliest;
  }

  /**
   * How much was spent on the account between two days, both included.
   *
   * Expenses only, as a positive figure: a condition asks "did you spend
   * 400,000 this month", and money coming in is not spending. Transfer legs
   * are left out — moving your own money between your own accounts is not
   * spending either, and counting it would meet the condition for free.
   * Read once; each period is added up once and remembered.
   */
  private async spendCounter(accountId: number, upTo: IsoDate): Promise<(from: IsoDate, to: IsoDate) => number> {
    const rows = await this.db.query<{ day: IsoDate; spent: number }>(
      `SELECT occurred_on AS day, -SUM(amount_minor) AS spent
       FROM transactions
       WHERE account_id = ? AND occurred_on <= ? AND amount_minor < 0 AND transfer_id IS NULL
       GROUP BY occurred_on`,
      [accountId, upTo]);
    const totals = new Map<string, number>();
    return (from, to) => {
      const key = `${from}|${to}`;
      let total = totals.get(key);
      if (total === undefined) {
        total = rows.reduce((sum, row) => row.day >= from && row.day <= to ? sum + row.spent : sum, 0);
        totals.set(key, total);
      }
      return total;
    };
  }
}

/** A rate band that may only apply in a month where enough was spent. */
interface ConditionalBand extends RateBand {
  requiresMonthlySpendMinor: number | null;
  fallbackAnnualRateScaled: number | null;
  component: string;
  payout: 'daily' | 'monthly';
  /** Months each payment covers, for a monthly band. */
  payoutMonths: number;
  /** Where those months are counted from: the day the rate started. */
  payoutFrom: IsoDate;
}

/**
 * The day the yield of `day` is handed over.
 *
 * The same day for a daily component. For a monthly one, the day after the
 * payment period `day` falls in: periods of `months` months, counted from the
 * month the rate starts in. With one month that is simply the first of the
 * next month. Until 2026-09-30 it was the last day of the period itself.
 */
export function paidOnFor(payout: 'daily' | 'monthly', months: number, rateFrom: IsoDate, day: IsoDate): IsoDate {
  if (payout === 'daily') return day;
  // The day after the period: its last day still earns, and is paid with the
  // rest (Jose, 2026-09-30: "el pago se haría el primer día del mes siguiente").
  return nextDay(periodEndFor(months, rateFrom, day));
}

/** The last day of the payment period `day` falls in. */
export function periodEndFor(months: number, rateFrom: IsoDate, day: IsoDate): IsoDate {
  const every = Math.max(1, months);
  const index = (iso: IsoDate) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;
  const start = index(rateFrom);
  const offset = Math.max(0, index(day) - start);
  const last = start + Math.floor(offset / every) * every + every - 1;
  const year = Math.floor(last / 12);
  const month = (last % 12) + 1;
  return endOfMonth(`${year}-${String(month).padStart(2, '0')}-01`);
}

/**
 * The days whose spending decides a conditional rate on `day`.
 *
 * The payment period for a rate paid every N months - a bonus judged on two
 * months is judged on both. The calendar month otherwise, which is what a
 * daily rate with a condition always meant: 400,000 spent in the month.
 */
export function spendPeriodFor(
  payout: 'daily' | 'monthly', months: number, rateFrom: IsoDate, day: IsoDate,
): { from: IsoDate; to: IsoDate } {
  if (payout === 'daily') return { from: startOfMonth(day), to: endOfMonth(day) };
  const every = Math.max(1, months);
  const to = periodEndFor(every, rateFrom, day);
  const first = Number(to.slice(0, 4)) * 12 + Number(to.slice(5, 7)) - 1 - (every - 1);
  return { from: `${Math.floor(first / 12)}-${String((first % 12) + 1).padStart(2, '0')}-01`, to };
}

/**
 * What a product holds on a day: the figure stated for it, plus whatever has
 * moved in the account since that figure was read.
 *
 * The stated figure is the starting point and it is not negotiable - it is
 * what the bank said on the day it was read. What the ledger contributes is
 * only the CHANGE since then, which is exactly what "new movements are added
 * here too" means.
 */
function statedOn(
  history: ProductBalance[],
  day: IsoDate,
  balances: DayBalance[],
  takesMovements: boolean,
  sameDayAfter: ReadonlyMap<string, number> = new Map(),
  productId = 0,
): number {
  let stated = 0;
  let statedFrom: IsoDate | null = null;
  for (const entry of history) {
    if (entry.valid_from > day) break;
    stated = entry.amount_minor;
    statedFrom = entry.valid_from;
  }

  if (statedFrom === null || !takesMovements) return stated;

  // What moved up to the END of the day before, not up to this one. A deposit
  // made today is in the account today, but the yield of a day is worked out
  // on what was there when the day started - which is the same rule the stated
  // figure follows, and the same rule an entry on a product follows. Money
  // that arrives today earns from tomorrow.
  //
  // What moved on the figure's own day after it was typed is not inside it,
  // so it goes on top. On the figure's day itself this leaves what the day
  // started with: the figure less what moved that day before it was typed.
  return stated + (sameDayAfter.get(`${productId}|${statedFrom}`) ?? 0)
    + (balanceOn(balances, addDays(day, -1)) - balanceOn(balances, statedFrom));
}

/**
 * What a typed product holds at the CLOSE of `day`: its figure and everything
 * that moved through it up to and including that day. `statedOn` is the same
 * a day earlier - the start of the day.
 */
function statedThrough(
  history: ProductBalance[],
  day: IsoDate,
  balances: DayBalance[],
  sameDayAfter: ReadonlyMap<string, number>,
  productId: number,
): number {
  let stated = 0;
  let statedFrom: IsoDate | null = null;
  for (const entry of history) {
    if (entry.valid_from > day) break;
    stated = entry.amount_minor;
    statedFrom = entry.valid_from;
  }
  if (statedFrom === null) return stated;
  return stated + (sameDayAfter.get(`${productId}|${statedFrom}`) ?? 0)
    + (balanceOn(balances, day) - balanceOn(balances, statedFrom));
}

/**
 * The day each product starts earning from, never empty.
 *
 * A product of an account enrolled before migration 041 carries the account's
 * old date; one added afterwards carries the day it was added. The fallback is
 * for a product born in between - and for the tests, which build a database
 * without going through the app.
 */
function startsOn(products: { earns_from: IsoDate }[], fallback: IsoDate): IsoDate[] {
  return products.map(product => product.earns_from || fallback);
}

/** What a manual product held on a day: the newest figure on or before it. */
function amountOn(history: ProductBalance[], day: IsoDate): number {
  let amount = 0;
  for (const entry of history) {
    if (entry.valid_from > day) break;
    amount = entry.amount_minor;
  }
  return amount;
}


/**
 * The bands in force on a day, out of the account's whole rate history.
 *
 * Worked out in memory rather than with a query per day. A band is identified
 * by where it starts, so for each of those the newest row on or before the day
 * wins — which is what makes a future-dated rate (Plata dropping to 9% on
 * 2026-11-09) simply wait its turn instead of needing to be remembered.
 */
/**
 * The rates that apply to one product: its own if it has any, the account's
 * otherwise.
 *
 * Not a merge and not a precedence order - a product with a rate of its own
 * is a product the bank treats differently, and mixing in the account rate
 * would earn at both. One sentence, and no surprises at midnight.
 */
function ratesFor(rates: YieldRate[], productId: number): YieldRate[] {
  const own = rates.filter(rate => rate.product_id === productId);
  return own.length > 0 ? own : rates.filter(rate => rate.product_id === null);
}

/**
 * The bands in force on a day, grouped by component.
 *
 * An account earns the SUM of its components: Uala pays 5% E.A. every day
 * and 5.5% E.A. at the end of a month it spent enough in. Each one is its
 * own set of balance bands, its own condition and its own payday, so each
 * is worked out on its own and written as its own row.
 */
function componentsInForce(rates: YieldRate[], day: IsoDate): Map<string, ConditionalBand[]> {
  const newest = new Map<string, YieldRate>();
  for (const rate of rates) {
    if (rate.valid_from > day) continue;

    const key = `${rate.component}|${rate.min_balance_minor}`;
    const current = newest.get(key);
    if (!current || rate.valid_from > current.valid_from ||
        (rate.valid_from === current.valid_from && rate.id > current.id)) {
      newest.set(key, rate);
    }
  }

  const byComponent = new Map<string, ConditionalBand[]>();
  for (const rate of newest.values()) {
    // An ended rate is not replaced by the one before it: that one had
    // already been superseded. Past the end the component earns nothing,
    // until a new rate says otherwise.
    if (rate.valid_to !== null && rate.valid_to < day) continue;
    const bands = byComponent.get(rate.component) ?? [];
    bands.push({
      annual_rate_scaled: rate.annual_rate_scaled,
      min_balance_minor: rate.min_balance_minor,
      max_balance_minor: rate.max_balance_minor,
      requiresMonthlySpendMinor: rate.requires_monthly_spend_minor,
      fallbackAnnualRateScaled: rate.fallback_annual_rate_scaled,
      component: rate.component,
      payout: rate.payout,
      payoutMonths: rate.payout_months ?? 1,
      payoutFrom: rate.valid_from,
    });
    byComponent.set(rate.component, bands);
  }

  for (const bands of byComponent.values()) {
    bands.sort((a, b) => a.min_balance_minor - b.min_balance_minor);
  }
  return byComponent;
}

interface DayBalance {
  on_date: IsoDate;
  balance_minor: number;
}

/** The balance at the end of `day`: the newest entry on or before it. */
function balanceOn(balances: DayBalance[], day: IsoDate): number {
  let found = 0;
  for (const entry of balances) {
    if (entry.on_date > day) break;
    found = entry.balance_minor;
  }
  return found;
}

/** Fills `held` with what each product of one account holds. See `heldByProduct`. */
function heldIn(
  products: readonly YieldProduct[],
  held: Map<number, number>,
  accountBalance: number,
  histories: ReadonlyMap<number, ProductBalance[]>,
  moved: ReadonlyMap<number, number>,
): void {
  // The product that follows the account holds what the typed ones left,
  // so it is set last, from what they hold.
  for (const product of [...products].sort((a, b) => (a.source === 'manual' ? 0 : 1) - (b.source === 'manual' ? 0 : 1))) {
    if (product.source !== 'manual') {
      const typed = products.filter(other => other.source === 'manual')
        .reduce((sum, other) => sum + (held.get(other.id) ?? 0), 0);
      held.set(product.id, accountBalance - typed);
      continue;
    }

    // Deliberately NOT `statedOn`, which is the earning base and stops a day
    // short: money arriving today earns from tomorrow, so for that purpose
    // today's movements do not count yet.
    //
    // This is a different question - how much is in it right now - and there
    // today's movements are exactly what must count. Jose spent a peso from
    // the savings product and watched the figure stay where it was, because
    // the screen was showing him what the product would earn on rather than
    // what it holds.
    // One rule, and the one Jose stated: the figure he typed IS the balance,
    // movements before the date it was set do not touch it, and everything
    // from that date on does.
    //
    // A product with no figure of its own starts from the day the account
    // was enrolled rather than from the beginning of time. Without that, a
    // product Jose knows to be empty was adding up sixty-six million of
    // history - every movement ever made had been filed against it.
    //
    // No upper bound either. A movement dated next week has been recorded,
    // and the account's own balance counts it, so a product that did not
    // would be disagreeing with the account it lives in.
    const history = histories.get(product.id) ?? [];

    // The last balance recorded, whatever date it carries - not the last one
    // in force today.
    //
    // Today has nothing to do with this. A balance is a figure and a date it
    // starts counting from, and once one is recorded it governs, even if
    // that date is tomorrow: Jose set a balance to start on the 11th and an
    // expense on the 15th, and bounding the answer at today reported neither.
    // The engine still asks the other question, day by day, through
    // `statedOn`, and that one does depend on which day it is working out.
    const latest = history.at(-1);
    const stated = latest?.amount_minor ?? 0;
    const statedFrom: IsoDate | null = latest?.valid_from ?? null;

    if (statedFrom === null) {
      held.set(product.id, moved.get(product.id) ?? 0);
      continue;
    }

    held.set(product.id, stated + (moved.get(product.id) ?? 0));
  }
}
