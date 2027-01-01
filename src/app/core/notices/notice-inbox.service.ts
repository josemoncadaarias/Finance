/**
 * Turns the bank messages the phone kept into proposals, by itself.
 *
 * When the app opens and every time it comes back to the front - never in
 * the background (rule 22: "nothing working in the background"). One pass
 * reads what Android kept, what was already proposed and what the person
 * answered before, each once, works the rest out in memory
 * (`proposalsFrom`), and writes the new proposals one batch per app. A
 * message already proposed, accepted or thrown away is never proposed again.
 *
 * Nothing here is felt: on a phone with no messages kept it is one call to
 * Android that answers an empty list, and everywhere else (the browser, an
 * iPhone) the plugin answers "not supported" and nothing else happens.
 */

import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { App } from '@capacitor/app';
import { DEVICE } from '../device/device';

import { DatabaseService } from '../database/database.service';
import { DemoService } from '../demo/demo.service';
import { AccountsRepository } from '../database/repositories/accounts.repository';
import { ProposalsRepository } from '../database/repositories/proposals.repository';
import { YieldsRepository } from '../database/repositories/yields.repository';
import { BankNotifications, MessageInbox } from '../notifications/bank-notifications';
import { PaywallService } from '../paywall/paywall.service';
import { PLAN } from '../paywall/plan';
import { earningForPhone, quietForPhone, sourceNames } from './molds';
import { noticeKey, noticeSource, readNotices, type KeptNotice } from './notice-proposals';

@Injectable({ providedIn: 'root' })
export class NoticeInboxService {
  private readonly database = inject(DatabaseService);
  private readonly router = inject(Router);
  private readonly demo = inject(DemoService);
  private readonly pro = inject(PaywallService);
  private running: Promise<number> | null = null;
  private started = false;
  /** What "Movimiento detectado" asked to open, taken from the phone once. */
  private asked = '';
  private openingTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * While a tapped "Movimiento detectado" is being opened (Jose, 2026-10-17,
   * mockup 36 option A): opening the data, reading the bank's message, then
   * opening Por revisar on it. Null when nothing is being opened.
   */
  readonly opening = signal<'data' | 'read' | 'review' | null>(null);
  /**
   * Set when the movement could not be opened: the message's source, so the
   * notice can lead to its page, where each message says what became of it.
   */
  readonly openingFailed = signal<{ source: string } | null>(null);
  /** The source of the message being opened, read from the notice's ask. */
  private askedSource = '';

  constructor() {
    effect(() => {
      if (this.database.status() !== 'ready' || this.started) return;
      this.started = true;
      // A moment after opening, past the first screen - at once when a
      // tapped notice is waiting to be opened.
      untracked(() => {
        if (this.asked) void this.read();
        else setTimeout(() => void this.read(), 2500);
      });
    });
    if (DEVICE.native) {
      void this.lookForAsked();
      void App.addListener('appStateChange', ({ isActive }) => {
        if (!isActive) return;
        void this.lookForAsked();
        if (this.database.status() === 'ready') void this.read();
      });
    }
    // An iPhone hears the tap itself (NotificationTaps.swift), which may come
    // just after the app came back: it says so, and the message opens then.
    if (DEVICE.shortcutMessages) {
      void MessageInbox.addListener('asked', () => void this.lookForAsked());
    }
  }

  /**
   * Was the app opened from "Movimiento detectado"? Then say so on screen at
   * once and read the message without waiting.
   */
  private async lookForAsked(): Promise<void> {
    try {
      const { open } = await BankNotifications.takeOpen();
      if (!open) return;
      this.asked = open;
      this.askedSource = sourceOf(open);
      this.startOpening(this.database.status() === 'ready' ? 'read' : 'data');
      if (this.database.status() === 'ready') void this.read();
    } catch {
      // Nothing asked: the app opens as usual.
    }
  }

  private startOpening(step: 'data' | 'read' | 'review'): void {
    this.openingFailed.set(null);
    this.opening.set(step);
    if (this.openingTimer) clearTimeout(this.openingTimer);
    // Never a screen that waits for ever: past 20 s it says where to look.
    this.openingTimer = setTimeout(() => {
      if (!this.opening()) return;
      this.notFound(this.askedSource);
    }, 20_000);
  }

  /** A pass is reading the messages now. */
  get busy(): boolean {
    return this.running !== null;
  }

  /**
   * Por revisar holds no movement for the message asked about: the message
   * was ignored, saved or discarded before, or joined another one. Say so at
   * once instead of waiting, and point at its source's page, which says why.
   */
  notFound(source: string): void {
    this.openingDone();
    this.openingFailed.set({ source });
  }

  /** Por revisar opened the movement, or there was nothing more to open. */
  openingDone(): void {
    if (this.openingTimer) clearTimeout(this.openingTimer);
    this.openingTimer = null;
    this.opening.set(null);
  }

  /** Reads what is new; how many proposals it wrote. One pass at a time. */
  read(): Promise<number> {
    if (this.opening() === 'data') this.opening.set('read');
    if (!this.running) {
      this.running = this.pass().finally(() => { this.running = null; void this.openAsked(); });
    }
    return this.running;
  }

  /**
   * "Movimiento detectado" tapped: once its message is a proposal, Por
   * revisar opens on it ("review" for several opens the screen).
   */
  private async openAsked(): Promise<void> {
    try {
      const open = this.asked || (await BankNotifications.takeOpen()).open;
      this.asked = '';
      if (open && !this.askedSource) this.askedSource = sourceOf(open);
      if (!open) return;
      if (!this.opening()) this.startOpening('review');
      this.opening.set('review');
      await this.router.navigate(['/review'], open === 'review' ? {} : { queryParams: { notice: open } });
      // The whole list was asked for: it is open.
      if (open === 'review') this.openingDone();
    } catch {
      // Nothing asked, or nowhere to go: the app opens as usual.
      this.openingDone();
    }
  }

  private async pass(): Promise<number> {
    try {
      // Real messages never land among the sample's invented accounts: they
      // wait on the phone until it is erased.
      // An iPhone reads no notifications, but its Shortcuts hand messages over.
      const supported = DEVICE.shortcutMessages || (await BankNotifications.isSupported()).supported;
      if (!supported) return 0;
      // Nor is a bank found while the sample is loaded (`findLimit` 0).
      if (this.demo.active()) {
        void BankNotifications.setQuiet({ json: JSON.stringify({ findLimit: 0 }) }).catch(() => undefined);
        return 0;
      }
      const db = this.database.driver;
      const proposals = new ProposalsRepository(db);
      // "No es movimiento" on the phone's notice teaches before anything is read.
      const { marked } = await BankNotifications.takeNotMovements().catch(() => ({ marked: [] }));
      await proposals.notMovementsFromPhone(marked);
      const [quiet, molds, assignedNow, accountsNow, yieldAccounts] = await Promise.all([
        proposals.quiet(), proposals.molds(), proposals.sourceAccounts(), new AccountsRepository(db).list(),
        new YieldsRepository(db).accounts().catch(() => [])]);
      // The accounts whose yields the app works out by itself: a bank's
      // message that only reports one of those yields is already on record.
      const earning = new Set(yieldAccounts.filter(one => one.enabled).map(one => one.account_id));
      // What every answer taught, rebuilt on each pass so it is never stale.
      const book = await proposals.wordBook(quiet);
      // The phone's notice learns it too, and does not ring for it; it is
      // also told each source's account, to name accounts and not senders.
      // And how many banks it may read in all, so it finds a new one by
      // itself only while the free allowance or Finance Pro allows it.
      const free = PLAN.noticeSources.free;
      const findLimit = this.pro.unlocked() || !Number.isFinite(free) ? -1 : free;
      void BankNotifications.setQuiet({ json: quietForPhone(quiet, molds, sourceNames(assignedNow, accountsNow), book, findLimit,
        earningForPhone(assignedNow, accountsNow, earning)) }).catch(() => undefined);
      const { caught } = await BankNotifications.caught();
      // Whatever was waiting is about to be in Por revisar: the phone's notice goes.
      void BankNotifications.clearAlerts().catch(() => undefined);
      if (caught.length === 0) return 0;
      const { dismissed } = await BankNotifications.dismissed();

      const [known, answers, accounts, recent, assigned] = await Promise.all([
        proposals.noticeKeys(), proposals.noticeAnswers(), new AccountsRepository(db).list(),
        proposals.recentNotices(), proposals.sourceAccounts(),
      ]);
      // "Descartar" on the phone's notice: those messages are never proposed.
      for (const notice of thrownAway(caught, dismissed)) known.add(noticeKey(notice));
      // One purchase told by an SMS and by the bank's app is one proposal:
      // a later message joins the one already written.
      const { fresh: made, joining } = readNotices(caught, known, answers, accounts, recent, { molds, assigned, quiet, book, earning });
      const joined = await proposals.join(joining);
      if (made.length === 0) {
        // Halves of a transfer between two banks already waiting apart.
        const paired = await proposals.pairWaitingMessages();
        if (joined > 0 || paired > 0) this.database.dataChanged();
        return 0;
      }

      const byBatch = new Map<string, typeof made>();
      for (const one of made) byBatch.set(one.batch, [...(byBatch.get(one.batch) ?? []), one]);
      let written = 0;
      for (const [batch, ones] of byBatch) {
        written += (await proposals.propose(batch, ones.map(one => one.proposal))).ids.length;
      }
      if (written > 0 || joined > 0) this.database.dataChanged();
      return written;
    } catch {
      // A message that could not be read today is read on the next pass;
      // nothing about it is worth stopping the app for.
      return 0;
    }
  }
}

/** The source named in a notice's ask (a JSON message), or none. */
function sourceOf(open: string): string {
  if (open === 'review') return '';
  try {
    const asked = JSON.parse(open) as { source?: unknown };
    return typeof asked.source === 'string' ? asked.source : '';
  } catch {
    return '';
  }
}

/**
 * The kept messages the person threw away from the phone's notice: the same
 * source and words, within five minutes (the SMS receiver's clock and the
 * inbox's may differ by seconds).
 */
export function thrownAway(
  caught: readonly KeptNotice[], dismissed: readonly { source: string; text: string; at: number }[],
): KeptNotice[] {
  if (dismissed.length === 0) return [];
  return caught.filter(notice => dismissed.some(one => one.source === noticeSource(notice)
    && one.text.trim() === notice.text.trim() && Math.abs(one.at - notice.postedAt) < 5 * 60_000));
}

