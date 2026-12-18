import { Component, inject, signal } from '@angular/core';
import { IonIcon } from '@ionic/angular';

import { cancelledFarEnough, thrown } from '../../core/ui/swipe';
import { ToastService } from './toast.service';

/**
 * Draws ToastService's notice, once, in the shell: a bar under it runs out
 * with its time, still while the finger is on it; swiped up, down or aside,
 * or tapped, it goes at once (Jose, 2026-11-10, as the "Guardado" banner).
 */
@Component({
  selector: 'app-toast',
  standalone: true,
  imports: [IonIcon],
  template: `
    @if (toast.text(); as text) {
      @for (k of [toast.key()]; track k) {
        <div class="ui-toast" role="status" [class.pressed]="toast.paused()" [class.dragging]="shift() !== null"
             [style.transform]="shift() ? 'translate(' + shift()!.x + 'px,' + shift()!.y + 'px)' : null"
             [style.opacity]="shift() ? fade() : null"
             (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up($event)" (pointercancel)="cancel()">
          <ion-icon [name]="toast.icon()"></ion-icon><span class="said">{{ text }}</span>
          @if (toast.action(); as action) {
            <button type="button" class="act" data-act (click)="$event.stopPropagation(); act()">{{ action.label }}</button>
          }
          <div class="track"><div class="fill" [style.animation-duration.ms]="toast.ms()"
               [style.animation-play-state]="toast.paused() ? 'paused' : 'running'"></div></div>
        </div>
      }
    }
  `,
})
export class ToastComponent {
  readonly toast = inject(ToastService);
  readonly shift = signal<{ x: number; y: number } | null>(null);
  private start: { x: number; y: number; at: number } | null = null;
  private pointerId = 0;
  private onAct = false;
  private swiped = false;
  moved = false;

  fade(): number {
    const s = this.shift();
    if (!s) return 1;
    return Math.max(0.3, 1 - Math.max(Math.abs(s.x) / 200, Math.abs(s.y) / 90));
  }

  /**
   * A swipe may start on the action's button too (it sits on the right, where
   * a swipe to the left begins; Jose, 2026-12-04, on the saved banner, which
   * had the same catch). The button gives the press up only once the finger
   * moves, so a plain tap on it still acts and a swipe never does.
   */
  down(event: PointerEvent): void {
    this.start = { x: event.clientX, y: event.clientY, at: event.timeStamp };
    this.moved = false;
    this.swiped = false;
    this.pointerId = event.pointerId;
    this.onAct = !!(event.target as HTMLElement).closest('[data-act]');
    this.toast.pause();
    if (!this.onAct) (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
  }

  move(event: PointerEvent): void {
    if (!this.start) return;
    const x = event.clientX - this.start.x, y = event.clientY - this.start.y;
    if (!this.moved && (Math.abs(x) > 8 || Math.abs(y) > 8)) {
      this.moved = true;
      if (this.onAct) (event.currentTarget as HTMLElement).setPointerCapture?.(this.pointerId);
    }
    if (!this.moved) return;
    // It follows the finger along the way it moves most.
    this.shift.set(Math.abs(x) > Math.abs(y) ? { x, y: 0 } : { x: 0, y });
  }

  up(event: PointerEvent): void {
    if (!this.start) return;
    const x = event.clientX - this.start.x, y = event.clientY - this.start.y;
    const ms = event.timeStamp - this.start.at;
    const moved = this.moved;
    this.reset();
    if (moved) this.swiped = true;
    // A swipe, or a tap off the button: either way the person is done with it.
    if (thrown(x, y, ms, true) || (!moved && !this.onAct)) this.toast.dismiss();
    else if (!this.onAct || moved) this.toast.resume();
  }

  cancel(): void {
    const s = this.shift();
    const going = this.moved;
    this.reset();
    if (going && s && cancelledFarEnough(s.x, s.y, true)) this.toast.dismiss();
    else this.toast.resume();
  }

  /** The action - unless the finger was swiping the notice away from it. */
  act(): void {
    if (this.swiped) {
      this.swiped = false;
      return;
    }
    this.toast.act();
  }

  private reset(): void {
    this.start = null;
    this.moved = false;
    this.shift.set(null);
  }
}
