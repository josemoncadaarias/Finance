/**
 * The floating bar: three buttons the person chooses (Inicio, Cuentas and
 * Reporte as the app comes - "Barra de abajo", 33b), the "+" and Más.
 *
 * It replaces the drawer (group 8 of the redesign, approved by Jose on
 * 2026-09-28). The drawer had been chosen because Android's own buttons own
 * the bottom edge; the bar answers that by FLOATING above them, with its own
 * margin and the safe-area inset under it, four big targets and the "+" in
 * the middle - never over the page, where it covered balances (mockup `1a`).
 *
 * A red dot on Más says something waits in "Movimientos por revisar", where
 * the drawer's count used to, or that a limit of this month was gone over.
 */

import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { NgTemplateOutlet } from '@angular/common';
import { IonIcon } from '@ionic/angular';

import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ComposeService } from '../../core/ui/compose.service';
import { DatabaseService } from '../../core/database/database.service';
import { ProposalsRepository } from '../../core/database/repositories/proposals.repository';
import { LimitsService } from '../../core/limits/limits.service';
import { MonthSummaryService } from '../../core/summary/month-summary.service';
import { YearSummaryService } from '../../core/summary/year-summary.service';
import { ViewPrefsService } from '../../core/ui/view-prefs.service';
import { barScreen, buttonFor, type BarId } from '../../core/ui/bar-choice';


@Component({
  selector: 'app-tab-bar',
  standalone: true,
  imports: [IonIcon, TranslatePipe, NgTemplateOutlet],
  host: { '[class.away]': 'away()' },
  template: `
    <nav data-tour="tabs">
      <!-- The three buttons chosen on "Barra de abajo" (33b), the "+" after the
           second, the More button always last. -->
      @for (b of buttons(); track b.id; let i = $index) {
        @if (i === 2) { <ng-container *ngTemplateOutlet="plus"></ng-container> }
        <button type="button" [class.on]="tab() === b.id" (click)="go(b.route)">
          <ion-icon [name]="b.icon"></ion-icon><span>{{ b.label | t }}</span>
        </button>
      }
      <button type="button" data-tour="more" [class.on]="tab() === 'more'" (click)="go('/more')">
        <ion-icon name="grid-outline"></ion-icon><span>{{ 'ui.tab.more' | t }}</span>
        @if (waiting() > 0 || limitPassed() || summary.pending() || yearSummary.pending() !== null) { <i class="dot"></i> }
      </button>
    </nav>
    <ng-template #plus>
      <button type="button" class="plus" data-tour="plus" (click)="compose.sheet.set(true)"
              [attr.aria-label]="'ui.tab.new' | t" [title]="'ui.tab.new' | t">
        <ion-icon name="add"></ion-icon>
      </button>
    </ng-template>
  `,
  styles: [`
    /* The assistant has its own bar at the foot, where its words are typed (39b). */
    :host(.away) { display: none; }
    :host {
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      z-index: 15;
      pointer-events: none;
      padding: 0 16px calc(22px + var(--ion-safe-area-bottom, 0px));
    }
    @media (min-width: 34rem) {
      :host { max-width: 30rem; margin-inline: auto; }
    }
    nav {
      pointer-events: auto;
      height: 66px;
      border-radius: 33px;
      background: var(--app-nav);
      border: 1px solid var(--app-nav-border);
      display: flex;
      align-items: center;
      padding: 0 6px;
      box-shadow: 0 10px 30px var(--app-shadow);
    }
    button {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 3px;
      color: var(--app-nav-mu);
      font-size: 11px;
      font-family: inherit;
      padding: 7px 0;
      border: 0;
      border-radius: 26px;
      background: none;
      position: relative;
      cursor: pointer;
    }
    button ion-icon { font-size: 23px; }
    button span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
    button.on { background: rgba(var(--app-pr-rgb), 0.2); color: var(--app-pr); font-weight: 500; }
    button.plus {
      flex: none;
      width: 52px;
      height: 52px;
      padding: 0;
      margin: 0 4px;
      border-radius: 50%;
      background: linear-gradient(135deg, var(--app-pr), var(--app-pr2));
      color: #fff;
      display: grid;
      place-items: center;
      box-shadow: 0 6px 18px rgba(var(--app-pr-rgb), 0.45);
    }
    button.plus ion-icon { font-size: 28px; }
    .dot {
      position: absolute;
      top: 5px;
      right: calc(50% - 20px);
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background: var(--app-red);
      border: 2px solid var(--app-s1);
    }

    /* The phone held sideways (58a): the height is what is short, so the bar
       becomes a rail on the left, full height, the "+" still in the middle.
       Its width is --app-rail (global.scss), which the pages make room for. */
    :host-context(body.wide) {
      top: 0;
      right: auto;
      width: var(--app-rail);
      max-width: none;
      margin: 0;
      padding: var(--ion-safe-area-top, 0px) 0 var(--ion-safe-area-bottom, 0px);
      background: var(--app-top);
      border-right: 1px solid var(--app-line);
    }
    :host-context(body.wide) nav {
      height: 100%;
      flex-direction: column;
      justify-content: center;
      gap: 2px;
      padding: 6px 4px;
      border: 0;
      border-radius: 0;
      background: none;
      box-shadow: none;
    }
    :host-context(body.wide) button { flex: none; width: 100%; padding: 5px 0; gap: 1px; border-radius: 14px; font-size: 9.5px; letter-spacing: -0.1px; }
    :host-context(body.wide) button ion-icon { font-size: 20px; }
    :host-context(body.wide) button.plus { width: 42px; height: 42px; margin: 4px auto; }
    :host-context(body.wide) button.plus ion-icon { font-size: 24px; }
    :host-context(body.wide) .dot { top: 3px; right: calc(50% - 16px); }
  `],
})
export class TabBarComponent {
  private readonly router = inject(Router);
  readonly compose = inject(ComposeService);
  private readonly database = inject(DatabaseService);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map(event => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  private readonly view = inject(ViewPrefsService);
  /** The bar's three chosen buttons (Inicio, Cuentas, Reporte as the app comes). */
  readonly buttons = computed(() => this.view.bar().map(barScreen));

  /** The button the screen on show belongs to; any screen not on the bar is Más's. */
  readonly tab = computed<BarId | 'more'>(() => buttonFor(this.view.bar(), this.url()));

  /** Screens with a bar of their own at the foot. */
  readonly away = computed(() => this.url().startsWith('/assistant'));

  /** Movements a statement proposed and nobody has answered yet. */
  readonly waiting = signal(0);
  /** A limit of this month gone over also lights the dot (mockup `14l`). */
  private readonly limits = inject(LimitsService);
  readonly summary = inject(MonthSummaryService);
  readonly yearSummary = inject(YearSummaryService);
  readonly limitPassed = computed(() => this.limits.current().passed.length > 0);

  constructor() {
    effect(() => {
      this.database.dataVersion();
      this.url();
      if (this.database.status() !== 'ready') return;
      void untracked(async () => {
        this.waiting.set(await new ProposalsRepository(this.database.driver).pendingCount());
      });
    });
  }

  go(path: string): void {
    void this.router.navigateByUrl(path);
  }
}
