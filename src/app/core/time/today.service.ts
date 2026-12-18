import { Injectable, signal } from '@angular/core';
import { todayIso } from '../yields/days';
import type { IsoDate } from '../database/types';

/**
 * Today's date as a signal that moves on its own.
 *
 * A page that read `todayIso()` once kept that day for as long as the app
 * stayed in memory: Inicio left open on Thursday still said "Hoy · jueves 3"
 * on Friday. This one is read again at midnight, when the app comes back to
 * the front and every minute as a safety net (a phone asleep may skip the
 * midnight timer), and only changes when the day does.
 */
@Injectable({ providedIn: 'root' })
export class TodayService {
  private readonly day = signal<IsoDate>(todayIso());
  readonly today = this.day.asReadonly();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => { if (!document.hidden) this.check(); });
    }
    if (typeof window !== 'undefined') window.addEventListener('focus', () => this.check());
    setInterval(() => this.check(), 60_000);
    this.atMidnight();
  }

  /** Reads the clock again; the signal changes only when the day did. */
  check(): void {
    const now = todayIso();
    if (now !== this.day()) this.day.set(now);
  }

  private atMidnight(): void {
    if (this.timer) clearTimeout(this.timer);
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
    this.timer = setTimeout(() => { this.check(); this.atMidnight(); }, next.getTime() - now.getTime());
  }
}
