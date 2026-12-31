/**
 * What each leg of a transfer between two currencies is worth in pesos.
 *
 * Every leg stores its amount in its own account's currency and what that was
 * worth in pesos, the figure that lets dollars, euros and pesos be added
 * together. A transfer across currencies used to give the arriving leg the
 * leaving amount as its peso figure, which is right only when the money left
 * a peso account: 69,45 dollars that arrived as 217.864,65 pesos were stored
 * as worth 69,45 pesos, and 178,39 euros bought with 204,07 dollars as worth
 * 204,07 pesos (12 transfers in Jose's backup of 2026-12-30; found in the
 * review of 2026-12-31).
 *
 *   pesos out            both legs are worth the pesos that left; the arriving
 *                        leg keeps the rate the provider applied
 *   pesos in             both legs are worth the pesos that arrived; the
 *                        leaving leg keeps the rate the provider applied
 *   neither in pesos     each leg is left to the official rate of its day,
 *                        which `convertPendingForeign` puts on it
 *
 * Pure: currencies and amounts in, what to store out.
 */

import { deriveRateScaled } from '../database/money';

export const PESOS = 'COP';

export interface LegValue {
  rate_scaled: number | null;
  /** Positive: the transfer gives each leg its sign. Undefined: the amount itself. */
  amount_base_minor: number | undefined;
  rate_source: 'derived' | null;
}

/** `out` and `into` are positive, each in its own account's currency. */
export function transferInPesos(
  fromCurrency: string, toCurrency: string, out: number, into: number,
): { from: LegValue; to: LegValue } {
  const plain: LegValue = { rate_scaled: null, amount_base_minor: undefined, rate_source: null };
  if (fromCurrency === toCurrency) return { from: plain, to: plain };

  if (fromCurrency === PESOS) {
    return {
      from: plain,
      to: { rate_scaled: deriveRateScaled(out, into), amount_base_minor: out, rate_source: 'derived' },
    };
  }
  if (toCurrency === PESOS) {
    return {
      from: { rate_scaled: deriveRateScaled(into, out), amount_base_minor: into, rate_source: 'derived' },
      to: plain,
    };
  }
  return { from: plain, to: plain };
}
