/**
 * The shell: whatever page is open, the floating bar under it, and what the
 * "+" opens. See `app.component.html`.
 */

import { clearOldFiles } from './core/files/save-file';
import { Component, effect, inject } from '@angular/core';
import { Router, NavigationStart } from '@angular/router';
import { IonApp, IonRouterOutlet } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { PrivacyService } from './core/ui/privacy.service';
import { DRAWN_ICONS } from './core/icons/drawn-icons';
import { USED_ICONS } from './core/icons/used-icons.generated';
import { ThemeService } from './core/theme/theme.service';
import { AccentService } from './core/theme/accent.service';
import { DatabaseService } from './core/database/database.service';
import { GoogleAccountService } from './core/cloud/google-account.service';
import { CloudBackupService } from './core/cloud/cloud-backup.service';
import { ForeignConversionService } from './core/rates/foreign-conversion.service';
import { InflationService } from './core/inflation/inflation.service';
import { CustomIconsService } from './core/icons/custom-icons.service';
import { NoticeInboxService } from './core/notices/notice-inbox.service';
import { CardDueService } from './core/cards/card-due.service';
import { RemindersService } from './core/reminders/reminders.service';
import { NotificationChannelsService } from './core/notifications/channels.service';
import { MonthSummaryService } from './core/summary/month-summary.service';
import { LimitsService } from './core/limits/limits.service';
import { YearSummaryService } from './core/summary/year-summary.service';
import { StockAlertsService } from './core/stocks/stock-alerts.service';
import { ReviewEveningService } from './core/proposals/review-evening.service';
import { WidgetService } from './core/widget/widget.service';
import { ShortcutsService } from './core/shortcuts/shortcuts.service';
import { MarqueeService } from './core/ui/marquee.service';
import { TabBarComponent } from './shared/ui/tab-bar.component';
import { LayoutService } from './core/ui/layout.service';
import { ComposeHostComponent } from './shared/ui/compose-host.component';
import { StatementFlowComponent } from './shared/ui/statement-flow.component';
import { ToastComponent } from './shared/ui/toast.component';
import { SavedBannerComponent } from './shared/ui/saved-banner.component';
import { OpeningNoticeComponent } from './shared/ui/opening-notice.component';
import { LimitAlertComponent } from './features/plans/limit-alert.component';
import { ProSheetComponent } from './shared/pro/pro-sheet.component';
import { FeedbackSheetComponent } from './shared/feedback/feedback-sheet.component';
import { ScreenshotWalkService } from './core/device/screenshot-walk.service';
import { HabitOptionsComponent } from './shared/ui/habit-options.component';
import { TourOverlayComponent } from './shared/tour/tour-overlay.component';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  styleUrls: ['app.component.scss'],
  imports: [
    IonApp, IonRouterOutlet,
    TabBarComponent, ComposeHostComponent, StatementFlowComponent, ToastComponent, SavedBannerComponent, OpeningNoticeComponent, LimitAlertComponent, ProSheetComponent, FeedbackSheetComponent, HabitOptionsComponent, TourOverlayComponent,
  ],
})
export class AppComponent {
  private readonly database = inject(DatabaseService);

  /**
   * The images accounts and categories wear, read as soon as there is a
   * database to read them from rather than when a screen first needs one. On
   * a phone that wait was visible, and what showed meanwhile was a generic
   * icon rather than the bank own logo.
   */
  private readonly customIcons = inject(CustomIconsService);

  /**
   * Injected for its side effect: the service paints the theme in an effect of
   * its own, and nothing else asks for it at startup. Without this the app
   * would open in whatever the stylesheet defaults to.
   */
  private readonly theme = inject(ThemeService);

  /** The colour of the app, painted before the first frame. */
  private readonly accent = inject(AccentService);

  private readonly google = inject(GoogleAccountService);
  /**
   * Injected here and nowhere used: starting it is the point.
   *
   * It watches the database and listens for the app being put away, and it
   * cannot do either until something asks for it. Left to the toolbar button
   * that injects it, it would start whenever the first screen happened to
   * draw - and stop existing on a screen that has no toolbar.
   */
  private readonly cloud = inject(CloudBackupService);

  /** Values foreign movements in pesos at their own day's rate. Same reason. */
  private readonly foreign = inject(ForeignConversionService);

  /** Text cut short with "…" slides to show the rest of itself, on every screen. */
  private readonly marquee = inject(MarqueeService);
  /** The eye that hides amounts, read by formatMoney from the first screen on. */
  private readonly privacy = inject(PrivacyService);

  /** Turns the banks' messages the phone kept into proposals. Same reason. */
  private readonly notices = inject(NoticeInboxService);

  /** A card's payment day on the phone, scheduled from the first screen on. */
  private readonly cardDue = inject(CardDueService);

  /** Reminders, read and rung from the first screen on. */
  private readonly reminders = inject(RemindersService);

  /** The month's summary on the 1st, and what still waits at 8 p.m. */
  private readonly monthSummary = inject(MonthSummaryService);
  /** The year's summary on 1 January. */
  private readonly yearSummary = inject(YearSummaryService);
  // Rings when a share held moves a lot today (2026-11-19).
  private readonly stockAlerts = inject(StockAlertsService);
  private readonly reviewEvening = inject(ReviewEveningService);
  /** A cap's notice: its tap is heard from the first screen on, even when it opened the app. */
  private readonly limitsNotices = inject(LimitsService);
  /** Every notification channel on the phone from the first launch, and no plugin "Default" (2026-12-31). */
  private readonly channels = inject(NotificationChannelsService);

  /** The shortcuts of the app's icon, handed to Android and answered. */
  private readonly shortcuts = inject(ShortcutsService);
  /** "Hoy puedes gastar" on the phone's home screen (59a). */
  private readonly widget = inject(WidgetService);
  /** The phone held sideways: the rail on the left and screens in columns (58). */
  private readonly layout = inject(LayoutService);
  /** Only the iOS simulator's screenshot run: every screen, one after another. */
  private readonly screenshotWalk = inject(ScreenshotWalkService);
  private readonly inflation = inject(InflationService);

  /**
   * A sheet never outlives the screen it was opened on (Jose, 2026-09-28:
   * "Ver monedas y tasas" went to the page and left the list of accounts
   * lying over it). Going to another screen closes whatever is open; staying
   * on the same one - a query string changing - leaves it alone.
   */
  private readonly closeOnLeaving = inject(Router).events.subscribe(event => {
    if (!(event instanceof NavigationStart)) return;
    const from = location.pathname;
    if (event.url.split('?')[0] === from) return;
    // Only what is open NOW: a form the next screen opens as it arrives
    // ("Nueva cuenta" from the "+") must not be closed by this same pass
    // (Jose, 2026-10-29: the new account's form opened and closed at once).
    const openNow = Array.from(document.querySelectorAll<HTMLIonModalElement>('ion-modal'))
      .filter(modal => !modal.classList.contains('overlay-hidden'))
      .reverse();
    void (async () => {
      for (const modal of openNow) {
        if (!(await modal.dismiss())) break;
      }
    })();
  });

  constructor() {
    this.marquee.start();
    // Every icon the app's code names, once, for the whole app.
    // Only those (tools/icons/build-used-icons.mjs): the whole
    // set was ~800 KB of the first file the phone reads. Every icon a picker
    // ever offered, in the whole history of the catalogs, is among them
    // (checked 2026-12-10), so no database holds a name left out.
    addIcons(USED_ICONS);
    // The ones drawn here, because Ionicons has none like them.
    addIcons(DRAWN_ICONS);

    // Signed in last time? Then signed in now, without being asked again.
    // It fails quietly on purpose: signed out is the ordinary state of this
    // app, not something to report on startup.
    void this.google.restore();

    // Backups and spreadsheets handed out on earlier days stay in the cache
    // until cleared: a few seconds after opening, so the start is not slowed.
    setTimeout(() => void clearOldFiles(), 5000);

    effect(() => {
      this.database.dataVersion();
      if (this.database.status() === 'ready') void this.customIcons.load();
    });

    // The DANE's newest month and the DTF's week, once the opening rush is
    // over: the tax simulator and the yields summary read them, and they
    // must follow the DANE without an update of the app.
    let marketAsked = false;
    effect(() => {
      if (this.database.status() !== 'ready' || marketAsked) return;
      marketAsked = true;
      setTimeout(() => void this.inflation.refreshOnOpening(), 8000);
    });
  }
}
