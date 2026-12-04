/**
 * Draws SavedBannerService's banner (mockups `53a`-`53f`), once, in the shell,
 * over everything: the app's own wallet a little larger than the banner, its
 * cards over the top edge; what was saved and its figure; "Deshacer"; and the
 * bar that runs out in 5 seconds, still while the finger is on it.
 */

import { Component, inject, signal } from '@angular/core';
import { IonIcon } from '@ionic/angular';

import { TranslatePipe } from '../../core/i18n/translate.pipe';
import type { TranslationKey } from '../../core/i18n/translations';
import { SAVED_BANNER_MS, SavedBannerService } from '../../core/ui/saved-banner.service';

@Component({
  selector: 'app-saved-banner',
  standalone: true,
  imports: [IonIcon, TranslatePipe],
  template: `
    @if (banner.notice(); as n) {
      @for (k of [n.key]; track k) {
        <div class="saved-banner" role="status" [class.pressed]="pressed()" [class.dragging]="dragging()"
             [style.transform]="drag()" [style.opacity]="fade()"
             (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up($event)" (pointercancel)="cancel()">
          <img class="logo" src="assets/icon/saved-logo.png" alt="" draggable="false">
            <div class="line">
              <span class="kind"><ion-icon name="checkmark-circle"></ion-icon>{{ n.targets.length > 1 ? ('saved.manyKind' | t) : (kindKey(n.side, n.mode) | t) }}</span>
              <b class="amount" [class.out]="n.side === 'expense'" [class.in]="n.side === 'income'" [class.move]="n.side === 'transfer'">{{ n.amount }}</b>
            </div>
            <div class="line low">
              <span class="what"><b class="title">{{ n.title }}</b><small>{{ n.sub }}</small></span>
              @if (n.mode === 'new') {
                <button type="button" class="act" data-act (click)="undo()"><ion-icon name="arrow-undo-outline"></ion-icon>{{ 'saved.undo' | t }}</button>
              }
            </div>
          <div class="track"><div class="fill" [style.animation-duration.ms]="ms" [style.animation-play-state]="pressed() ? 'paused' : 'running'" (animationend)="banner.close(n.key)"></div></div>
          @if (pressed()) { <p class="held">{{ 'saved.held' | t }}</p> }
        </div>
      }
    }
  `,
  styles: [`
    .saved-banner {
      position: fixed;
      left: 12px;
      right: 12px;
      top: calc(30px + var(--ion-safe-area-top, 0px));
      /* Over every sheet and form: Ionic's overlays start at 20000, the
         statement's reading at 40000. */
      z-index: 45000;
      background: var(--app-s2);
      border: 1px solid var(--app-line);
      border-radius: 20px;
      padding: 12px 12px 17px 84px;
      box-shadow: 0 14px 34px rgba(0, 0, 0, 0.45);
      touch-action: none;
      user-select: none;
      -webkit-user-select: none;
      animation: saved-in 0.22s ease-out;
      transition: transform 0.12s ease-out;
      color: var(--app-tx);
    }
    .saved-banner.pressed { transform: scale(0.985); }
    /* Following the finger: no easing, or it trails behind on a phone. */
    .saved-banner.dragging { transition: none; animation: none; }
    @keyframes saved-in { from { transform: translateY(-24px); opacity: 0; } to { transform: none; opacity: 1; } }
    .logo {
      position: absolute;
      left: 8px;
      top: -20px;
      width: 68px;
      height: auto;
      pointer-events: none;
      filter: drop-shadow(0 6px 10px rgba(0, 0, 0, 0.35));
    }
    .line { display: flex; align-items: center; gap: 8px; }
    .line.low { align-items: flex-end; margin-top: 2px; }
    .kind {
      flex: 1;
      min-width: 0;
      display: flex;
      align-items: center;
      gap: 5px;
      color: var(--app-grn);
      font-size: 12.5px;
      font-weight: 600;
      white-space: nowrap;
    }
    .kind ion-icon { font-size: 15px; flex: none; }
    .amount { font-size: 16px; white-space: nowrap; }
    .amount.out { color: var(--app-red); }
    .amount.in { color: var(--app-grn); }
    .amount.move { color: var(--app-move); }
    .what { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    /* Two names in a transfer's title: it wraps rather than cutting the second. */
    .title { font-size: 15.5px; line-height: 1.25; text-wrap: pretty; overflow-wrap: anywhere; }
    .what small { color: var(--app-mu); font-size: 12.5px; line-height: 1.35; margin-top: 1px; text-wrap: pretty; }
    .act {
      flex: none;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 7px 11px;
      border-radius: 14px;
      background: var(--app-s3, var(--app-s1));
      color: var(--app-pr);
      font-size: 13px;
      font-weight: 600;
      font-family: inherit;
      border: 0;
    }
    .act ion-icon { font-size: 15px; }
    .track {
      position: absolute;
      left: 14px;
      right: 14px;
      bottom: 7px;
      height: 4px;
      border-radius: 2px;
      background: rgba(var(--app-grn-rgb), 0.18);
      overflow: hidden;
    }
    .fill { height: 100%; border-radius: 2px; background: var(--app-grn); animation-name: saved-run; animation-timing-function: linear; animation-fill-mode: forwards; }
    @keyframes saved-run { from { width: 100%; } to { width: 0; } }
    .held { margin: 10px 0 -6px; text-align: center; font-size: 12px; color: var(--app-mu); }
  `],
})
export class SavedBannerComponent {
  readonly banner = inject(SavedBannerService);
  readonly ms = SAVED_BANNER_MS;
  readonly pressed = signal(false);
  /** How far the finger dragged it: up, or to either side. */
  readonly lift = signal(0);
  readonly slide = signal(0);
  readonly dragging = signal(false);
  private startY: number | null = null;
  private startX = 0;
  private startAt = 0;
  private lastX = 0;
  private lastY = 0;
  private pointerId = 0;
  private moved = false;
  private onAct = false;
  private swiped = false;

  kindKey(side: string, mode: string): TranslationKey {
    if (mode === 'payment') return 'saved.payment' as TranslationKey;
    const base = side === 'income' ? 'saved.income' : side === 'transfer' ? 'saved.transfer' : 'saved.expense';
    return (mode === 'edited' ? `${base}.edited` : base) as TranslationKey;
  }


  /** The banner follows the finger: up, or aside. */
  drag(): string | null {
    const x = this.slide(), y = this.lift();
    return x || y ? `translate(${x}px, ${y}px)` : null;
  }

  /** Fades as it is pushed aside, so letting go reads as throwing it away. */
  fade(): number | null {
    const x = Math.abs(this.slide());
    return x ? Math.max(0.3, 1 - x / 260) : null;
  }

  /**
   * A swipe may start anywhere, "Deshacer" included (Jose, 2026-12-04: a
   * swipe to the left starts on the right half, where that button sits, and
   * the banner did not move until the finger started elsewhere). The press
   * is only taken from the button once it has moved, so a plain tap on it
   * still undoes.
   */
  down(event: PointerEvent): void {
    this.startY = event.clientY;
    this.startX = event.clientX;
    this.startAt = event.timeStamp;
    this.moved = false;
    this.swiped = false;
    this.pointerId = event.pointerId;
    this.onAct = !!(event.target as HTMLElement).closest('[data-act]');
    this.pressed.set(true);
    if (!this.onAct) (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
  }

  move(event: PointerEvent): void {
    if (this.startY === null) return;
    const dy = event.clientY - this.startY;
    const dx = event.clientX - this.startX;
    if (!this.moved && (Math.abs(dy) > 8 || Math.abs(dx) > 8)) {
      this.moved = true;
      this.dragging.set(true);
      // From here on the banner follows the finger even past its edge.
      if (this.onAct) (event.currentTarget as HTMLElement).setPointerCapture?.(this.pointerId);
    }
    if (!this.moved) return;
    this.lastX = dx;
    this.lastY = dy;
    // One direction at a time: whichever the finger went more.
    if (Math.abs(dx) > Math.abs(dy)) {
      this.slide.set(dx);
      this.lift.set(0);
    } else {
      this.slide.set(0);
      this.lift.set(Math.min(0, dy));
    }
  }

  up(event: PointerEvent): void {
    if (this.startY === null) return;
    const dy = event.clientY - this.startY;
    const dx = event.clientX - this.startX;
    const ms = Math.max(1, event.timeStamp - this.startAt);
    this.reset();
    if (thrown(dx, dy, ms)) {
      this.swiped = true;
      this.banner.close();
    } else if (!this.moved && !this.onAct) void this.banner.edit();
    else if (this.moved) this.swiped = true;
  }

  /**
   * Android may take the touch away mid-swipe (its own back gesture starts at
   * the screen's edges, which is where a swipe to the left begins). A swipe
   * already far enough still throws the banner away.
   */
  cancel(): void {
    const dx = this.lastX, dy = this.lastY;
    const going = this.moved;
    this.reset();
    if (going && (dy < -30 || Math.abs(dx) > 50)) this.banner.close();
  }

  /** "Deshacer" - unless the finger was swiping the banner away from it. */
  undo(): void {
    if (this.swiped) {
      this.swiped = false;
      return;
    }
    void this.banner.undo();
  }

  private reset(): void {
    this.startY = null;
    this.lastX = 0;
    this.lastY = 0;
    this.pressed.set(false);
    this.dragging.set(false);
    this.lift.set(0);
    this.slide.set(0);
  }
}

/**
 * Let go far enough - 70px aside or 30 up - or flicked: a quick short swipe
 * (over 0.4 px a millisecond, at least 25px) counts too, as on a phone's own
 * notices.
 */
export function thrown(dx: number, dy: number, ms: number): boolean {
  if (dy < -30 || Math.abs(dx) > 70) return true;
  const fast = (d: number) => Math.abs(d) >= 25 && Math.abs(d) / ms > 0.4;
  return Math.abs(dx) > Math.abs(dy) ? fast(dx) : dy < 0 && fast(dy);
}
