/**
 * The DANE's consumer price index, from the Banco de la Republica.
 *
 * The same rules as the TRM client: a response that cannot be trusted is an
 * error, never a number, and nothing waits on it.
 *
 * Two things about this service, found on 2026-09-24, that decide how it is
 * called:
 *
 *   - It answers an empty body unless the request carries a Referer from its
 *     own site. A web page cannot set that header, and the service sends no
 *     CORS header either, so from a browser it simply cannot be read. On the
 *     phone the request goes through Capacitor's native HTTP, which can.
 *   - Its certificate chain is sent incomplete: the server sends its own
 *     certificate and DigiCert's root, never the intermediate between them
 *     ("GeoTrust EV RSA CA G2"). A browser fetches the missing link by
 *     itself; Android's native HTTP does not, and refused every request -
 *     verified 2026-12-09 (Jose's backup of 7 December still ended at
 *     August). The app now carries that intermediate for this one host
 *     (`res/xml/network_security_config.xml`, `res/raw/geotrust_ev_rsa_ca_g2`,
 *     valid to July 2030), checked with curl the same day: with it, the
 *     service answers the IPC up to November 2026 and the weekly DTF.
 */

import type { DepositWeek, InflationMonth } from './inflation';

export const IPC_URL =
  'https://suameca.banrep.gov.co/estadisticas-economicas-back/rest/estadisticaEconomicaRestService/consultaMenuXId?idMenu=100002';
/** The weekly DTF and CDT rates, same service, same Referer. */
export const DTF_URL =
  'https://suameca.banrep.gov.co/estadisticas-economicas-back/rest/estadisticaEconomicaRestService/consultaMenuXId?idMenu=220003';
export const IPC_REFERER = 'https://suameca.banrep.gov.co/estadisticas-economicas/';

/** The series of the national IPC, base December 2018. */
const SERIES_ID = 15000;

/** Bogota is five hours behind UTC all year: the service dates its points at local midnight. */
const BOGOTA_OFFSET_MS = 5 * 3_600_000;

export class IpcError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IpcError';
  }
}

/** The months in an answer of the service, oldest first. */
export function parseIpc(payload: unknown): InflationMonth[] {
  const series = (payload as { SERIES?: unknown })?.SERIES;
  if (!Array.isArray(series)) throw new IpcError('The IPC service answered something unexpected');
  const ipc = series.find(one => (one as { id?: unknown })?.id === SERIES_ID) as { data?: unknown } | undefined;
  if (!ipc || !Array.isArray(ipc.data)) throw new IpcError('The IPC series is not in the answer');

  const months: InflationMonth[] = [];
  for (const point of ipc.data) {
    if (!Array.isArray(point) || point.length < 2) continue;
    const [time, value] = point;
    if (typeof time !== 'number' || typeof value !== 'number' || !(value > 0)) continue;
    const month = new Date(time - BOGOTA_OFFSET_MS).toISOString().slice(0, 7);
    months.push({ month, index_scaled: Math.round(value * 100) });
  }
  if (months.length === 0) throw new IpcError('The IPC series came back empty');
  return months.sort((a, b) => a.month.localeCompare(b.month));
}

/** The DTF at 90 days, weekly, effective annual. */
const DTF_SERIES_ID = 65;

/** The weeks of the DTF in an answer of the service, oldest first. */
export function parseDtf(payload: unknown): DepositWeek[] {
  const series = (payload as { SERIES?: unknown })?.SERIES;
  if (!Array.isArray(series)) throw new IpcError('The DTF service answered something unexpected');
  const dtf = series.find(one => (one as { id?: unknown })?.id === DTF_SERIES_ID) as { data?: unknown } | undefined;
  if (!dtf || !Array.isArray(dtf.data)) throw new IpcError('The DTF series is not in the answer');

  const weeks: DepositWeek[] = [];
  for (const point of dtf.data) {
    if (!Array.isArray(point) || point.length < 2) continue;
    const [time, value] = point;
    // A rate outside 0-100 % is no DTF: a broken answer, never a figure.
    if (typeof time !== 'number' || typeof value !== 'number' || !(value > 0 && value < 100)) continue;
    weeks.push({ date: new Date(time - BOGOTA_OFFSET_MS).toISOString().slice(0, 10), ratePct: value });
  }
  if (weeks.length === 0) throw new IpcError('The DTF series came back empty');
  return weeks.sort((a, b) => a.date.localeCompare(b.date));
}

/** Whether a newer IPC month may exist: the DANE publishes a month early in the next one. */
export function ipcDue(lastMonth: string, today: string): boolean {
  const previous = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2, 1))
    .toISOString().slice(0, 7);
  return lastMonth < previous;
}

/**
 * Whether a newer DTF week may exist. The Banco de la Republica dates each
 * week by its Friday and publishes it a few days before: a week dated two
 * days after today or later is the newest there can be.
 */
export function dtfDue(lastDate: string, today: string): boolean {
  if (!lastDate) return true;
  const inTwoDays = new Date(Date.parse(`${today}T00:00:00Z`) + 2 * 86_400_000).toISOString().slice(0, 10);
  return lastDate < inTwoDays;
}
