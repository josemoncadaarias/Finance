/**
 * The 4x1000 (Gravamen a los Movimientos Financieros), worked out (Jose,
 * 2026-12-02, mockups 61a-61k). Pure: no database, no Angular.
 *
 * What the law says, looked up on 2026-12-02 (Estatuto Tributario arts. 871,
 * 872 and 879; DIAN concepts 5976 of 2024 and 15292 of 2026):
 * - 0.4 % of every withdrawal or debit of an account in Colombia. Money in
 *   pays nothing.
 * - A savings account the bank has MARKED as exempt pays nothing up to 350 UVT
 *   of withdrawals in a calendar month; past it, 0.4 % of what goes over.
 * - A "depósito de bajo monto" pays nothing up to 65 UVT a month, the same way.
 * - Moving money between two accounts of the same person in the same bank
 *   pays nothing (num. 14): the app reads an account group (rule 9) as one bank.
 * - From 2027 (Ley de Rescate Económico, art. 137 of the conciliated text,
 *   Gaceta del Congreso 2042, 2026-12-20, read on 2026-12-21; Jose: "a partir
 *   del año 2027"), num. 14 frees money between deposit products of one and
 *   the same holder "independientemente de que estén abiertas en la misma o en
 *   diferentes entidades": savings and current accounts, electronic and
 *   low-amount deposits, SEDPE, brokers and collective investment funds. So a
 *   transfer to another of the person's accounts in pesos (a bank account or
 *   an investment, never a card, a loan or cash) pays nothing, in any bank
 *   (`ownTransferFree`). The app takes every account in it as the person's own.
 *
 * The charge keeps its cents (Jose: "deja hasta los centavos").
 */

import type { GmfKind } from '../database/types';

/** 4 per thousand. */
export const GMF_PER_THOUSAND = 4;
/** The monthly free range of a marked account, in UVT (art. 879 num. 1). */
export const EXEMPT_UVT = 350;
/** The monthly free range of a "depósito de bajo monto", in UVT (num. 25 and 27). */
export const LOW_UVT = 65;
/** UVT 2026, in minor units: the fallback when no UVT is on record. */
export const UVT_2026_MINOR = 5_237_400;

/** The free range of a month, in minor units; 0 for an account that always pays, null for one that never does. */
export function freeRangeOf(kind: GmfKind | null, uvtMinor: number): number | null {
  if (kind === 'exempt') return EXEMPT_UVT * uvtMinor;
  if (kind === 'low') return LOW_UVT * uvtMinor;
  if (kind === 'taxed') return 0;
  return null;
}

export interface GmfCharge {
  /** The 4x1000 to write, in minor units, with its cents. 0: nothing. */
  chargeMinor: number;
  /** The part of this movement that pays. */
  taxableMinor: number;
  /** The month's free range (0 when the account always pays). */
  rangeMinor: number;
  /** Already taken out this month before this movement. */
  usedMinor: number;
  /** What was left of the free range before this movement. */
  freeLeftMinor: number;
}

/** 0.4 % of an amount, to the cent. */
export function gmfOf(amountMinor: number): number {
  return Math.round(Math.max(0, amountMinor) * GMF_PER_THOUSAND / 1000);
}

/**
 * What a debit of `amountMinor` pays, after `usedMinor` already left the
 * account this month. Null when the account is not charged at all (not set
 * up, or "No cobra").
 */
export function chargeOf(input: { kind: GmfKind | null; uvtMinor: number; usedMinor: number; amountMinor: number }): GmfCharge | null {
  const range = freeRangeOf(input.kind, input.uvtMinor);
  if (range === null) return null;
  const used = Math.max(0, input.usedMinor);
  const amount = Math.max(0, input.amountMinor);
  const freeLeft = Math.max(0, range - used);
  const taxable = Math.max(0, amount - freeLeft);
  return { chargeMinor: gmfOf(taxable), taxableMinor: taxable, rangeMinor: range, usedMinor: used, freeLeftMinor: freeLeft };
}

/** The first day money between one person's own accounts in different banks pays nothing (art. 137). */
export const OWN_TRANSFERS_FREE_FROM = '2027-01-01';

/**
 * Whether a transfer to `to` on `onDate` pays no 4x1000 because it stays
 * among the person's own deposit products (art. 879 num. 14 as of 2027): an
 * account in pesos that holds deposits - a bank account or an investment -
 * and is not a loan. A card's payment, a loan's installment or cash still pay.
 */
export function ownTransferFree(to: { type: string; currency_code: string; isLoan: boolean }, onDate: string): boolean {
  if (onDate < OWN_TRANSFERS_FREE_FROM) return false;
  if (to.currency_code !== 'COP' || to.isLoan) return false;
  return to.type === 'debit' || to.type === 'investment';
}

/** The settings key: `{ auto, categoryId }`. Travels in the backup. */
export const GMF_PREFS_KEY = 'gmf.prefs';

export interface GmfPrefs {
  /** "Registrar el 4x1000 siempre": a new movement starts with it on. */
  auto: boolean;
  /** The category it is written under; null until one is found or made. */
  categoryId: number | null;
}

export function readGmfPrefs(raw: string | null | undefined): GmfPrefs {
  try {
    const value = raw ? JSON.parse(raw) as Partial<GmfPrefs> : {};
    return { auto: value.auto !== false, categoryId: typeof value.categoryId === 'number' ? value.categoryId : null };
  } catch {
    return { auto: true, categoryId: null };
  }
}

/** A category of the person's that already says 4x1000, by its name. */
export function looksLikeGmf(name: string): boolean {
  const folded = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  return /\b4\s*x\s*(1\.?000|mil)\b|\bgmf\b|cuatro\s*por\s*mil|gravamen/.test(folded);
}
