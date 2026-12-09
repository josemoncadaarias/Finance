/**
 * The months of inflation and the weeks of the DTF the app knows, and a quiet
 * attempt to learn newer ones.
 *
 * Offline-first like the TRM (rule 1): the app ships with every month up to
 * the day it was built, reads them from its own database, and on the phone
 * asks the Banco de la Republica for newer ones - once a day at most, only
 * while one may have been published, never waiting for the answer. It asks
 * when the app opens as well as on the screens that use them, so the figures
 * follow the DANE without an update of the app. A month typed by the person
 * is never overwritten. A failure is kept in the error log "Reportar un
 * fallo" carries, so it is seen instead of guessed (2026-12-09: for months
 * nothing arrived and nothing said why).
 */

import { inject, Injectable } from '@angular/core';
import { CapacitorHttp } from '@capacitor/core';
import { DEVICE } from '../device/device';

import { DatabaseService } from '../database/database.service';
import { noteError } from '../feedback/error-log';
import { todayIso } from '../yields/days';
import type { DepositWeek, InflationMonth } from './inflation';
import { DTF_URL, dtfDue, IPC_REFERER, IPC_URL, ipcDue, parseDtf, parseIpc } from './ipc-client';

const TRIED_KEY = 'finance.inflationTried';
/** The DTF's weeks, in `settings` so they travel in the backup. */
const DTF_KEY = 'market.dtf';
/** Two years of weeks is more than any estimate reads. */
const KEEP_WEEKS = 104;

@Injectable({ providedIn: 'root' })
export class InflationService {
  private readonly database = inject(DatabaseService);
  private running: Promise<void> | null = null;

  async months(): Promise<InflationMonth[]> {
    return this.database.driver.query<InflationMonth>(
      'SELECT month, index_scaled FROM inflation_months ORDER BY month');
  }

  /** The DTF's weeks on record, oldest first; none before the first fetch. */
  async dtfWeeks(): Promise<DepositWeek[]> {
    try {
      const rows = await this.database.driver.query<{ value: string }>(
        'SELECT value FROM settings WHERE key = ?', [DTF_KEY]);
      const parsed = rows[0] ? JSON.parse(rows[0].value) : [];
      return Array.isArray(parsed)
        ? parsed.filter((w): w is DepositWeek => typeof w?.date === 'string' && typeof w?.ratePct === 'number')
        : [];
    } catch {
      return [];
    }
  }

  /** Asks for whatever may be newer, when the app opens. Never throws. */
  async refreshOnOpening(): Promise<void> {
    try {
      await this.refreshIfDue(await this.months());
    } catch { /* the database not ready: the next opening asks */ }
  }

  /** Asks for newer months and weeks if one may have been published. Never throws. */
  async refreshIfDue(known: readonly InflationMonth[]): Promise<void> {
    if (!DEVICE.native) return;
    // Two callers at once (the opening and a screen) make one request.
    if (this.running) return this.running;
    this.running = this.refresh(known).finally(() => { this.running = null; });
    return this.running;
  }

  private async refresh(known: readonly InflationMonth[]): Promise<void> {
    const today = todayIso();
    const weeks = await this.dtfWeeks();
    const wantIpc = ipcDue(known.at(-1)?.month ?? '', today);
    const wantDtf = dtfDue(weeks.at(-1)?.date ?? '', today);
    if (!wantIpc && !wantDtf) return;
    try {
      if (localStorage.getItem(TRIED_KEY) === today) return;
      localStorage.setItem(TRIED_KEY, today);
    } catch { /* no storage: ask anyway */ }

    if (wantIpc) await this.fetchIpc(known.at(-1)?.month ?? '');
    if (wantDtf) await this.fetchDtf(weeks);
  }

  private async ask(url: string): Promise<unknown> {
    const response = await CapacitorHttp.get({
      url, headers: { Referer: IPC_REFERER }, connectTimeout: 8000, readTimeout: 20000,
    });
    if (response.status !== 200) throw new Error(`BanRep answered ${response.status}`);
    return typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
  }

  private async fetchIpc(last: string): Promise<void> {
    try {
      const fresh = parseIpc(await this.ask(IPC_URL)).filter(one => one.month > last);
      const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
      for (const one of fresh) {
        await this.database.driver.run(
          `INSERT INTO inflation_months (month, index_scaled, source, fetched_at)
           VALUES (?, ?, 'dane', ?)
           ON CONFLICT (month) DO UPDATE SET index_scaled = excluded.index_scaled, fetched_at = excluded.fetched_at
           WHERE inflation_months.source = 'dane'`,
          [one.month, one.index_scaled, now]);
      }
    } catch (error) {
      // Offline, refused, or an answer that could not be trusted: the months
      // on record stay, and the newer ones are estimated on the screen.
      noteError(new Error(`IPC del Banco de la República: ${(error as Error)?.message ?? error}`));
    }
  }

  private async fetchDtf(known: readonly DepositWeek[]): Promise<void> {
    try {
      const fetched = parseDtf(await this.ask(DTF_URL));
      const byDate = new Map(known.map(w => [w.date, w]));
      for (const week of fetched) byDate.set(week.date, week);
      const all = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-KEEP_WEEKS);
      await this.database.driver.run(
        `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        [DTF_KEY, JSON.stringify(all), new Date().toISOString()]);
    } catch (error) {
      noteError(new Error(`DTF del Banco de la República: ${(error as Error)?.message ?? error}`));
    }
  }
}
