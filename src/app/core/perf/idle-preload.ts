import { Injectable } from '@angular/core';
import { type PreloadingStrategy, type Route } from '@angular/router';
import { type Observable, timer, switchMap } from 'rxjs';

/**
 * Every screen is still read ahead of time, so opening one is instant - but
 * only once the app has been up for a few seconds. Reading them all at once
 * on opening (Angular's PreloadAllModules, ~1.5 MB of code) competed with
 * the first taps: measured 2026-12-10, blocks of up to 0.6 s in the first
 * seconds. A screen asked for before then is read as it is asked, as always.
 */
@Injectable({ providedIn: 'root' })
export class IdlePreloading implements PreloadingStrategy {
  preload(_route: Route, load: () => Observable<unknown>): Observable<unknown> {
    return timer(PRELOAD_AFTER_MS).pipe(switchMap(() => load()));
  }
}

export const PRELOAD_AFTER_MS = 6000;
