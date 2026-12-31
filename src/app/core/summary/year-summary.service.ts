/**
 * "Tu resumen de {año} está listo" (Jose, 2026-12-31): the month's summary
 * (`month-summary.service.ts`), for a whole year. On 1 January the phone says
 * the year that ended can be looked at, and until it is, Más carries it with a
 * dot - ahead of December's own summary, which waits behind it. Like the
 * month's, there is no second report: it opens the Reporte on the whole year,
 * whose "Tu {año} en resumen" and "Tus topes de gasto en el año" show only
 * then (`core/report/sections-year.ts`).
 *
 * Installed after 1 January, the phone never rang; Más still shows the year
 * waiting until the end of March, and the Reporte opens on any year at any
 * time (Año in its dates). That year's notice and December's are one: on
 * 1 January only this one rings (`monthNoticeSkipped`).
 *
 * Which year was looked at is kept on the device. A year with no movement is
 * no summary. Never with the sample data. Local only.
 */
import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { LocalNotifications, type ActionPerformed } from '@capacitor/local-notifications';

import { DatabaseService } from '../database/database.service';
import { DEVICE } from '../device/device';
import { DemoService } from '../demo/demo.service';
import { FilterService } from '../filters/filter.service';
import type { Period } from '../filters/period';
import { I18nService } from '../i18n/i18n.service';
import { yearNoticeAt, yearPeriod, yearToShow } from './year-summary';

const SEEN_KEY = 'finance.yearSummary.seen';
const KIND = 'yearSummary';
const CHANNEL = 'year_summary';
const NOTICE_ID = 7_300_002;

@Injectable({ providedIn: 'root' })
export class YearSummaryService {
  private readonly database = inject(DatabaseService);
  private readonly demo = inject(DemoService);
  private readonly filter = inject(FilterService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);

  /** The year whose summary waits to be looked at, or null. */
  readonly pending = signal<number | null>(null);

  constructor() {
    if (DEVICE.localNotifications) {
      void LocalNotifications.addListener('localNotificationActionPerformed', action => this.tapped(action));
    }
    effect(() => {
      this.database.dataVersion();
      this.demo.active();
      this.i18n.language();
      if (this.database.status() !== 'ready') return;
      untracked(() => void this.refresh());
    });
  }

  /** The Reporte on that whole year, every account, and the year marked as seen. */
  open(year: number): void {
    this.filter.selectAccount(null);
    this.filter.period.set(yearPeriod(year));
    this.markSeen(year);
    void this.router.navigateByUrl('/report');
  }

  /** Whatever opens the Reporte on the waiting year has looked at it. */
  seenIfShown(period: Period): void {
    const waiting = this.pending();
    if (waiting === null) return;
    const whole = yearPeriod(waiting);
    if (period.from === whole.from && period.to === whole.to) this.markSeen(waiting);
  }

  private markSeen(year: number): void {
    try { localStorage.setItem(SEEN_KEY, String(year)); } catch { /* seen again next time */ }
    if (this.pending() === year) this.pending.set(null);
  }

  private seen(): number | null {
    try {
      const value = Number(localStorage.getItem(SEEN_KEY));
      return Number.isInteger(value) && value > 0 ? value : null;
    } catch {
      return null;
    }
  }

  private async refresh(): Promise<void> {
    try {
      const now = new Date();
      const year = this.demo.active() ? null : yearToShow(now, this.seen());
      if (year === null) {
        this.pending.set(null);
      } else {
        const whole = yearPeriod(year);
        const row = await this.database.driver.queryOne<{ n: number }>(
          'SELECT COUNT(*) AS n FROM transactions WHERE occurred_on BETWEEN ? AND ?', [whole.from, whole.to]);
        this.pending.set((row?.n ?? 0) > 0 ? year : null);
      }
      if (DEVICE.localNotifications) await this.schedule(now);
    } catch {
      // Más simply shows no year waiting.
    }
  }

  /** One notice for 1 January next, about the year running now. */
  private async schedule(now: Date): Promise<void> {
    const mine = (await LocalNotifications.getPending()).notifications
      .filter(n => (n.extra as { kind?: string } | undefined)?.kind === KIND);
    if (mine.length) await LocalNotifications.cancel({ notifications: mine.map(n => ({ id: n.id })) });
    if (this.demo.active()) return;
    // Asked for by the reminders and the cards; this one only uses what was allowed.
    if ((await LocalNotifications.checkPermissions()).display !== 'granted') return;
    const accounts = await this.database.driver.queryOne<{ n: number }>('SELECT COUNT(*) AS n FROM accounts WHERE archived = 0');
    if ((accounts?.n ?? 0) === 0) return;
    await LocalNotifications.createChannel({
      id: CHANNEL, name: this.i18n.t('yearSummary.channel'), description: this.i18n.t('yearSummary.channel.about'),
      importance: 3, visibility: 0,
    });
    const year = now.getFullYear();
    await LocalNotifications.schedule({
      notifications: [{
        id: NOTICE_ID,
        title: this.i18n.t('yearSummary.notice.title', { year }),
        body: this.i18n.t('yearSummary.notice.body', { year }),
        largeBody: this.i18n.t('yearSummary.notice.body', { year }),
        channelId: CHANNEL,
        smallIcon: 'ic_stat_movement',
        largeIcon: 'ic_notice_logo',
        iconColor: '#6378FF',
        autoCancel: true,
        extra: { kind: KIND, year },
        isExactNotification: false,
        schedule: { at: yearNoticeAt(now), allowWhileIdle: true },
      }],
    });
  }

  private tapped(action: ActionPerformed): void {
    const extra = action.notification.extra as { kind?: string; year?: number } | undefined;
    if (extra?.kind !== KIND || typeof extra.year !== 'number') return;
    const go = () => this.open(extra.year!);
    if (this.database.status() === 'ready') go();
    else setTimeout(go, 1500);
  }
}
