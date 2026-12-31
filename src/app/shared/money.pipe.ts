/**
 * Formats a minor-unit amount for display.
 *
 * The only place in the app where money becomes a decimal. Everything upstream
 * works in integer cents; by the time a value reaches here it is on its way to
 * the screen and never comes back.
 */

import { Pipe, type PipeTransform } from '@angular/core';
import { formatMoney, wholeForReading } from '../core/database/money';

/**
 * Every place this pipe is used shows a balance or a total - Inicio's card,
 * Cuentas, Deudas - so pesos read in whole pesos there, like the Reporte
 * (Jose, 2026-12-31: "Saldo hoy 294.807,05" beside "Recibido 8.336.137").
 * A single movement keeps its exact figure, cents and all, where it is
 * listed; other currencies always keep their cents.
 */
// Not pure: it follows the eye that hides amounts (PrivacyService).
@Pipe({ name: 'money', pure: false })
export class MoneyPipe implements PipeTransform {
  transform(minor: number | null | undefined, currency = 'COP', withSymbol = false): string {
    if (minor === null || minor === undefined) return '—';
    return formatMoney(wholeForReading(minor, currency), currency, { withSymbol });
  }
}
