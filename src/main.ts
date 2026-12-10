import { installIntlCache } from './app/core/perf/intl-cache';
installIntlCache();

import { ErrorHandler } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { RouteReuseStrategy, provideRouter, withComponentInputBinding, withPreloading } from '@angular/router';
import { IonicRouteStrategy, provideIonicAngular } from '@ionic/angular';

import { routes } from './app/app.routes';
import { AppComponent } from './app/app.component';
import { provideDatabase } from './app/core/database/database.init';
import { IdlePreloading } from './app/core/perf/idle-preload';
import { noteError } from './app/core/feedback/error-log';
import { loadStoredLanguage } from './app/core/i18n/i18n.service';

/** Every error Angular sees is kept for a report (idea 11), then handled as always. */
class KeptErrorHandler extends ErrorHandler {
  override handleError(error: unknown): void {
    noteError(error);
    super.handleError(error);
  }
}
window.addEventListener('error', event => noteError(event.error ?? event.message));
window.addEventListener('unhandledrejection', event => noteError({ rejection: event.reason }));

void loadStoredLanguage().then(() => bootstrapApplication(AppComponent, {
  providers: [
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    provideIonicAngular({ mode: 'md' }),
    provideRouter(routes, withPreloading(IdlePreloading), withComponentInputBinding()),
    provideDatabase(),
    { provide: ErrorHandler, useClass: KeptErrorHandler },
  ],
}));
