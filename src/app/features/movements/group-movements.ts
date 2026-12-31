/**
 * Turns a flat list of movements into the groups the screen shows.
 *
 * Grouping and sorting travel together, because one implies the other: by date
 * you want newest first, and by category you want whoever spent the most first.
 * Offering them as independent controls would let the user pick combinations
 * that answer no question.
 *
 * Pure functions over plain data — no database, no Angular — so the ordering
 * rules can be tested directly.
 */

import type { TransactionRow } from '../../core/database/types';
import { monthName } from '../../core/filters/period';

/**
 * How the list is read.
 *
 * One control, not two. Grouping and ordering used to be separate choices,
 * which put "Fecha / Categoría" and "Reciente / Monto" side by side as if they
 * were the same kind of decision — and nothing on screen said the second only
 * applied inside the groups the first had made. Picking "Monto" looked like it
 * would order everything by size and did not.
 *
 * These three are the questions actually being asked, and each one settles its
 * own ordering:
 *
 *   - `date`: what have I been spending on lately (grouped by day, newest first)
 *   - `category`: where is my money going (grouped by category, biggest first)
 *   - `largest`: what were my biggest movements (no groups, largest first)
 */
export type Grouping = 'date' | 'category' | 'largest';

/** How the movements inside a group are ordered. */
export type SortWithin = 'date' | 'amount';

/** What a movement means for the money, and therefore what colour it is. */
export type Flow =
  /** Money arrived: income. */
  | 'in'
  /** Money left: an expense. */
  | 'out'
  /**
   * Money moved OUT of the account being looked at, to another of the user's
   * own. Not spending - it is still theirs - but it did leave, which is why
   * the ring draws it beside what was spent.
   */
  | 'moved'
  /**
   * Money that arrived from another of the user's own accounts.
   *
   * It did not leave anything and it was not earned, so it belongs with income
   * rather than in the ring: a month where fifteen million moved from savings
   * to the card is not a month where fifteen million was spent twice.
   */
  | 'received'
  /**
   * Money that came back on a credit card: a refund, a reversed charge, a fee
   * corrected. It reduces what was spent rather than adding to what was
   * earned — the card is borrowed money, so nothing arrived.
   */
  | 'refund';

export interface Movement {
  transaction: TransactionRow;
  accountName: string;
  /** Needed to read a positive amount on a credit card correctly. */
  accountType: string;
  currency: string;
  /** The real category, or the other account's name for a transfer. */
  label: string;
  /**
   * What the row is about: its category, or for a transfer the account at the
   * other end - which is what the label names, and the only part of a transfer
   * row that is not already obvious.
   */
  icon: string | null;
  /** Its image, when that thing wears one instead of a built-in icon. */
  customIconId: number | null;
  /**
   * The row's own account.
   *
   * Grouped by category every row shares the heading's icon, so the account is
   * what tells them apart; grouped by day it is the other way round. One of
   * the two is drawn, never both, and which one depends on the grouping.
   */
  accountIcon: string | null;
  accountCustomIconId: number | null;
  flow: Flow;
  /**
   * What the redesign draws with: the colour of what the row is about (its
   * category, or the far account of a transfer) and the id it is handed a
   * palette colour by while on the default; the account's own; and the
   * product the movement sits in. Display only - no figure reads them.
   */
  color?: string | null;
  seed?: number | null;
  accountColor?: string | null;
  accountSeed?: number;
  productName?: string | null;
  /** The far end of a transfer, as the label names it. */
  otherName?: string | null;
  /** The product a move between products covered it from (mockup 50h). */
  coveredFrom?: string | null;
}

export interface MovementGroup {
  /** Stable identity for tracking, and for remembering what is collapsed. */
  key: string;
  title: string;
  /** For a category group, its icon. Null for a date group. */
  icon: string | null;
  /** And its image, when it has one. Null for a date group. */
  customIconId: number | null;
  count: number;
  /**
   * The group's total, in the base currency so a mixed-currency group still
   * adds up. Signed: negative spent, positive received.
   */
  totalBaseMinor: number;
  flow: Flow;
  movements: Movement[];
}

export interface Totals {
  /** Money that came in, as a positive figure. */
  inMinor: number;
  /** Money that went out, net of refunds, as a positive figure. */
  outMinor: number;
  /** Money that came back on a credit card, as a positive figure. */
  refundedMinor: number;
  /**
   * Money moved between the user's own accounts, as a positive figure.
   *
   * Only ever non-zero when a single account is in scope. Across all accounts a
   * transfer is invisible, because nothing entered or left.
   */
  movedMinor: number;
  /**
   * Money that arrived from another of the user's own accounts, as a positive
   * figure. Shown beside income, and never part of the ring.
   */
  receivedMinor: number;
}

/**
 * Decides what a movement means.
 *
 * A transfer leg is `moved` rather than `out`, even though the money really did
 * leave the account. The old app painted it red like any expense, and that is the
 * confusion worth not inheriting: spending is money gone, a transfer is money
 * somewhere else.
 */
export function flowOf(transaction: TransactionRow, accountType = 'debit', categoryKind?: string | null): Flow {
  // Which way it went decides what it means: out of here is money gone from
  // this account, into here is money that arrived.
  if (transaction.transfer_id !== null) {
    return transaction.amount_minor < 0 ? 'moved' : 'received';
  }
  if (transaction.amount_minor < 0) return 'out';

  // Money back under a spending category - the 4x1000 a bank gave back, a
  // fee returned - undid some of that spending; it was not income (Jose,
  // 2026-12-31: "4x1000 $133" stood in "De dónde entró tu dinero").
  if (categoryKind === 'expense') return 'refund';

  // A credit card holds the bank's money, not yours. Money arriving on it did
  // not enter your net worth; it undid a charge. Counted as income it would
  // inflate what you earned with refunds and reversed fees, which is exactly
  // what Jose said it must never do.
  return accountType === 'credit' ? 'refund' : 'in';
}

/** Filters by free text over the description and the label. */
export function matchesSearch(movement: Movement, search: string): boolean {
  const term = search.trim().toLowerCase();
  if (term === '') return true;
  return (
    (movement.transaction.description ?? '').toLowerCase().includes(term) ||
    movement.label.toLowerCase().includes(term) ||
    movement.accountName.toLowerCase().includes(term)
  );
}

/**
 * Which figure of a movement to add up.
 *
 * Two amounts are stored: what actually moved (`amount_minor`, in the
 * account's own currency) and what it was worth in pesos (`amount_base_minor`).
 * Which one to use is not a detail — it is the difference between a dollar
 * account's month reading 2,013.33 and 8,700,000.
 *
 * One account: its own currency, because every movement in it is already in
 * that currency and converting would answer a question nobody asked. Several
 * accounts at once: pesos, because dollars and euros cannot be added together
 * and the base amount is the only thing they have in common.
 */
export type AmountBasis = 'own' | 'base';

function amountOf(movement: Movement, basis: AmountBasis): number {
  return basis === 'own'
    ? movement.transaction.amount_minor
    : movement.transaction.amount_base_minor;
}

export function totalsOf(movements: readonly Movement[], basis: AmountBasis = 'base'): Totals {
  let inMinor = 0;
  let outMinor = 0;
  let movedMinor = 0;
  let receivedMinor = 0;
  let refundedMinor = 0;

  for (const movement of movements) {
    const amount = Math.abs(amountOf(movement, basis));
    if (movement.flow === 'in') inMinor += amount;
    else if (movement.flow === 'out') outMinor += amount;
    else if (movement.flow === 'refund') refundedMinor += amount;
    else if (movement.flow === 'received') receivedMinor += amount;
    else movedMinor += amount;
  }

  // Refunds come off what was spent rather than adding to what was earned.
  return { inMinor, outMinor: outMinor - refundedMinor, refundedMinor, movedMinor, receivedMinor };
}

/**
 * A day heading, carrying its year whenever that is not this year.
 *
 * "8 de septiembre" is unambiguous while it means this year and a quiet lie
 * once it does not — and looking at everything, or at a range that crosses a
 * new year, puts days from four different years in one list. The year is left
 * off the current one because that is the case where repeating it on every
 * heading is noise rather than information.
 */
function dayTitle(iso: string, locale: string, thisYear: number): string {
  const [year, month, day] = iso.split('-').map(Number);
  const name = monthName(new Date(year, month - 1, day), locale);

  const date = locale.startsWith('es') ? `${day} de ${name}` : `${day} ${name}`;
  return year === thisYear ? date : `${date} ${year}`;
}

/**
 * Groups movements for display.
 *
 * By date: one group per day, newest first, movements inside kept in the order
 * they arrived from the database.
 *
 * By category: one group per label, ordered by how much left through it, so the
 * biggest spender is at the top. Income and transfers sort after spending
 * rather than competing with it on size, since "which category took the most
 * money" is the question the ordering exists to answer.
 *
 * Largest: no groups at all. Every movement in one list, biggest first, because
 * the question is about individual movements and any grouping would break the
 * ordering into pieces.
 */
export function groupMovements(
  movements: readonly Movement[],
  grouping: Grouping,
  sortWithin: SortWithin = 'date',
  locale = 'es-CO',
  allLabel = 'All movements',
  basis: AmountBasis = 'base',
  thisYear = new Date().getFullYear(),
): MovementGroup[] {
  if (grouping === 'largest') return [flatByAmount(movements, allLabel, basis)];

  const groups = new Map<string, MovementGroup>();

  for (const movement of movements) {
    const key = grouping === 'date' ? movement.transaction.occurred_on : sideOf(movement);

    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        title: grouping === 'date' ? dayTitle(key, locale, thisYear) : movement.label,
        icon: grouping === 'date' ? null : movement.icon,
        customIconId: grouping === 'date' ? null : movement.customIconId,
        count: 0,
        totalBaseMinor: 0,
        flow: movement.flow,
        movements: [],
      };
      groups.set(key, group);
    }

    group.movements.push(movement);
    group.count += 1;
    group.totalBaseMinor += amountOf(movement, basis);

    // A day mixing income and spending is neither; a category is whatever its
    // movements consistently are.
    if (group.flow !== movement.flow) {
      group.flow = group.totalBaseMinor >= 0 ? 'in' : 'out';
    }
  }

  // Inside a group, either the most recent or the largest first. Sorting by
  // amount uses the magnitude, so the biggest movement leads whichever
  // direction it went.
  for (const group of groups.values()) {
    group.movements.sort((a, b) =>
      sortWithin === 'amount'
        ? Math.abs(amountOf(b, basis)) - Math.abs(amountOf(a, basis))
        : b.transaction.occurred_on.localeCompare(a.transaction.occurred_on));
  }

  const ordered = [...groups.values()];

  if (grouping === 'date') {
    ordered.sort((a, b) => b.key.localeCompare(a.key));
  } else {
    ordered.sort((a, b) => {
      // What came in first, then everything that left, each largest first.
      //
      // The opposite order reads better as an answer to "where did the money
      // go", and was what this did at first. Jose used such an app every day and
      // reads it the other way round, so it follows him: income is the
      // context you read the spending against.
      // Money moved between accounts (a card's payment, a transfer) is
      // neither: it goes last, so a card's own payment no longer opens its
      // list as if it were the largest spending (review of 2026-12-31).
      const rank = (group: MovementGroup) =>
        group.flow === 'in' ? 0 : group.flow === 'moved' || group.flow === 'received' ? 2 : 1;
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
      return Math.abs(b.totalBaseMinor) - Math.abs(a.totalBaseMinor);
    });
  }

  return ordered;
}

/**
 * Every movement in one list, largest first.
 *
 * Still a group, so the list renders the same way, but one that carries no
 * heading of its own: a single "Todos" bar above an ungrouped list would be
 * furniture. The screen skips the heading when there is only this group.
 */
function flatByAmount(
  movements: readonly Movement[],
  allLabel: string,
  basis: AmountBasis,
): MovementGroup {
  // Money in first and money out under it, each side largest first. Sorting
  // the two together by size interleaves them, and a list that alternates
  // between what came in and what went out answers neither question - Jose
  // asked for the split when this view was built, and it had been lost.
  const rank = (movement: Movement) => (amountOf(movement, basis) >= 0 ? 0 : 1);
  const sorted = [...movements].sort((a, b) =>
    (rank(a) - rank(b))
    || (Math.abs(amountOf(b, basis)) - Math.abs(amountOf(a, basis))));

  const totalBaseMinor = sorted.reduce((sum, m) => sum + amountOf(m, basis), 0);

  return {
    key: 'largest',
    title: allLabel,
    icon: null,
    customIconId: null,
    count: sorted.length,
    totalBaseMinor,
    flow: totalBaseMinor >= 0 ? 'in' : 'out',
    movements: sorted,
  };
}

/**
 * Each spending category's share of the period, for the donut.
 *
 * Only outgoing money gets a slice: a chart mixing what you earned with what
 * you spent answers nothing. Transfers are included when they are in scope,
 * because for a single account money that left is money that left — but they
 * arrive marked `moved` so the chart can paint them as something other than
 * spending.
 */
export interface Slice {
  label: string;
  icon: string | null;
  customIconId: number | null;
  /** The colour the category is drawn in, and its id; display only. */
  color?: string | null;
  seed?: number | null;
  amountMinor: number;
  /** How many movements make it up. */
  count?: number;
  /** Rounded to a whole number, the way these figures are read. */
  percent: number;
  flow: Flow;
}

/**
 * A movement's group: its label, on its side of the money.
 *
 * One category can be used both ways - Jose files refunds on his credit card
 * under the same "Depósitos" his debit accounts receive income under - and
 * grouped by name alone the two met in one slice, the refunds taken off the
 * income. An independent audit of the summary found it on 2026-09-24. Money
 * that left and a refund of it share a side, since a refund is negative
 * spending; money that arrived is the other side; transfers keep their own.
 */
function sideOf(movement: Movement): string {
  const side = movement.flow === 'refund' ? 'out' : movement.flow;
  return `${side}|${movement.label}`;
}

export function slicesOf(movements: readonly Movement[], basis: AmountBasis = 'base'): Slice[] {
  const byLabel = new Map<string, Slice>();

  for (const movement of movements) {
    // A refund is negative spending: it comes off its own category rather than
    // standing on its own, so a month of returns shrinks the slice it undid.
    const signed = movement.flow === 'refund'
      ? -Math.abs(amountOf(movement, basis))
      : Math.abs(amountOf(movement, basis));

    const key = sideOf(movement);
    const slice = byLabel.get(key);
    if (slice) {
      slice.amountMinor += signed;
      if (slice.count !== undefined) slice.count += 1;
    } else {
      const fresh: Slice = {
        label: movement.label,
        icon: movement.icon,
        customIconId: movement.customIconId,
        amountMinor: signed,
        percent: 0,
        flow: movement.flow === 'refund' ? 'out' : movement.flow,
      };
      // Only when the row carries them, so a slice built from plain rows is
      // exactly what it always was.
      if (movement.seed !== undefined) {
        fresh.color = movement.color ?? null;
        fresh.seed = movement.seed;
        fresh.count = 1;
      }
      byLabel.set(key, fresh);
    }
  }

  const slices = [...byLabel.values()].filter(slice => slice.amountMinor !== 0);

  // Percentages are shares of what left, since that is what the ring draws.
  // What arrived has no share of it and shows none - income, and money that
  // came in from another of the user's own accounts.
  const arrived = (slice: Slice) => slice.flow === 'in' || slice.flow === 'received';

  const spent = slices
    .filter(slice => !arrived(slice))
    .reduce((sum, slice) => sum + Math.max(slice.amountMinor, 0), 0);

  for (const slice of slices) {
    slice.percent = arrived(slice) || spent === 0
      ? 0
      : Math.round((Math.max(slice.amountMinor, 0) / spent) * 100);
  }

  // What arrived first, then what left, largest first - the same order as the list.
  return slices.sort((a, b) => {
    const rank = (slice: Slice) => (arrived(slice) ? 0 : 1);
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    return Math.abs(b.amountMinor) - Math.abs(a.amountMinor);
  });
}
