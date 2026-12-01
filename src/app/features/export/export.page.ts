/**
 * Getting the data out.
 *
 * Two files, for two different jobs, and the screen says which is which
 * because getting that wrong is expensive: someone who keeps only the CSV
 * believes they have a backup and finds out otherwise on the day the phone
 * is gone.
 *
 *   - The **backup** is everything, and can be read back.
 *   - The **CSV** is for reading — a spreadsheet, an accountant, a check
 *     against the bank — and cannot restore anything.
 */

import { AskButtonComponent } from '../../shared/ui/ask-button.component';
import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { IonContent, IonIcon, IonSpinner, IonModal } from '@ionic/angular';
import { Location } from '@angular/common';
import { Router } from '@angular/router';

import { DatabaseService } from '../../core/database/database.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { ToastService } from '../../shared/ui/toast.service';
import { GoogleAccountService } from '../../core/cloud/google-account.service';
import { CloudBackupService } from '../../core/cloud/cloud-backup.service';
import {
  exportMovements, toCsv, exportFileName, type CsvWords,
} from '../../core/database/export/export-csv';
import { I18nService } from '../../core/i18n/i18n.service';
import { exportBackup, backupSummary, toJson } from '../../core/database/export/export-backup';
import { parseBackup, restoreBackup, RestoreError } from '../../core/database/export/restore-backup';
import { MIGRATION_SOURCES } from '../../core/database/migrations/statements.generated';
import { rememberSeen } from '../../core/cloud/cloud-backup.service';
import { saveFile } from '../../core/files/save-file';
import { canGzip, gzipText, GzipUnsupported, textOfFile } from '../../core/files/gzip';
import type { Progress } from '../../core/database/export/progress';
import { BusyOverlayComponent } from '../../shared/busy-overlay.component';
import { ConfirmComponent } from '../../shared/confirm/confirm.component';

@Component({
  selector: 'app-export',
  templateUrl: './export.page.html',
  styleUrls: ['./export.page.scss'],
  imports: [AskButtonComponent, TranslatePipe, BusyOverlayComponent, BadgeComponent, IonContent, IonIcon, IonSpinner, IonModal],
})
export class ExportPage {
  readonly database = inject(DatabaseService);
  readonly i18n = inject(I18nService);
  readonly status = this.database.status;
  readonly google = inject(GoogleAccountService);
  private readonly cloud = inject(CloudBackupService);
  private readonly location = inject(Location);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  readonly info = signal<string | null>(null);

  back(): void {
    this.location.back();
  }

  toDrive(): void {
    void this.router.navigateByUrl('/account');
  }

  /** "Se guarda sola · hoy 8:12 a. m.", under the Drive row. */
  readonly driveLine = computed(() => {
    if (this.google.user() === null) return this.i18n.t('more.drive.signedOut');
    const copy = this.cloud.copy();
    const when = copy ? new Date(copy.modifiedTime).toLocaleString(this.i18n.dateLocale(), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
    const auto = this.cloud.auto() ? this.i18n.t('ui.export.savesItself') : this.i18n.t('ui.export.byHand');
    return when ? `${auto} · ${when}` : auto;
  });

  /** What the chosen file holds, for the question (8h). */
  readonly pickedFacts = signal<{ date: string; movements: string; accounts: string }>({ date: '', movements: '', accounts: '' });

  /** "Escoger otro": the question goes, the picker comes back. */
  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  chooseAnother(): void {
    this.unpick();
    setTimeout(() => this.fileInput()?.nativeElement.click(), 300);
  }

  readonly working = signal<'csv' | 'backup' | 'restore' | null>(null);

  /**
   * What is happening while the screen cannot be used.
   *
   * Reading five years of history, or writing it back, runs for seconds on a
   * phone - Jose watched a minute of a screen that said nothing while a backup
   * restored. Null when nothing is running.
   */
  readonly busy = signal<{ label: string; detail: string; percent: number | null } | null>(null);
  readonly error = signal('');
  readonly lastFile = signal('');

  /** The file picked to restore, held until it is confirmed. */
  readonly picked = signal<File | null>(null);
  readonly pickedSummary = signal('');
  readonly restored = signal('');

  /** What the database holds, so the screen can say what is being saved. */
  readonly counts = signal<{ movements: number; accounts: number; categories: number }>({
    movements: 0, accounts: 0, categories: 0,
  });

  readonly hasData = computed(() => this.counts().movements > 0);

  constructor() {
    effect(() => {
      this.database.dataVersion();
      if (this.database.status() === 'ready') void this.load();
    });
  }

  private async load(): Promise<void> {
    const row = await this.database.driver.queryOne<{
      movements: number; accounts: number; categories: number;
    }>(
      `SELECT
         (SELECT COUNT(*) FROM transactions) AS movements,
         (SELECT COUNT(*) FROM accounts WHERE archived = 0) AS accounts,
         (SELECT COUNT(*) FROM categories WHERE archived = 0) AS categories`,
    );
    if (row) this.counts.set(row);
  }

  /**
   * Says how far along the work is, and hands the screen back long enough to
   * draw it. Without the pause the bar would only appear once everything had
   * finished, which is the one moment it is of no use.
   */
  private async report(label: string, progress?: Progress): Promise<void> {
    const percent = progress && progress.total > 0
      ? Math.min(100, Math.round((progress.done / progress.total) * 100))
      : null;
    this.busy.set({
      label: this.i18n.t(label as never),
      detail: progress && progress.total > 0
        ? this.i18n.t('busy.steps', {
            done: progress.done.toLocaleString('es-CO'),
            total: progress.total.toLocaleString('es-CO'),
          })
        : '',
      percent,
    });
    await new Promise(resolve => setTimeout(resolve));
  }

  async downloadCsv(): Promise<void> {
    await this.produce('csv', async () => {
      await this.report('busy.reading');
      const rows = await exportMovements(this.database.driver);
      return {
        text: toCsv(rows, this.csvWords()),
        // Excel needs the byte-order mark to read UTF-8; without it every
        // accent in "Pañales" arrives mangled.
        bom: true,
        type: 'text/csv;charset=utf-8',
        name: exportFileName(new Date(), 'csv'),
      };
    });
  }

  /** The file's own words, in whichever language the app is speaking. */
  private csvWords(): CsvWords {
    const t = (key: string) => this.i18n.t(key as never);
    return {
      headers: [
        'csv.date', 'csv.account', 'csv.currency', 'csv.category', 'csv.amount',
        'csv.amountInPesos', 'csv.rate', 'csv.note', 'csv.kind', 'csv.counterpart',
        'csv.correctedByHand', 'csv.source', 'csv.confidence',
      ].map(t),
      transfer: t('csv.transfer'),
      movement: t('csv.movement'),
      transferLeg: leg => `${t('csv.transferLeg')} (${leg})`,
      yes: t('csv.yes'),
      no: t('csv.no'),
    };
  }

  async downloadBackup(): Promise<void> {
    await this.produce('backup', async () => {
      const backup = await exportBackup(
        this.database.driver, progress => this.report('busy.reading', progress));
      // Compressed, so a cloud session can read it from Drive (whose connector
      // downloads nothing over 10 MB); plain JSON where the phone cannot.
      return {
        text: toJson(backup),
        bom: false,
        type: 'application/json',
        name: exportFileName(new Date(), canGzip() ? 'json.gz' : 'json'),
        gzip: canGzip(),
      };
    });
  }

  private async produce(
    which: 'csv' | 'backup',
    build: () => Promise<{ text: string; bom: boolean; type: string; name: string; gzip?: boolean }>,
  ): Promise<void> {
    if (this.working() !== null) return;
    this.working.set(which);
    this.error.set('');

    try {
      const file = await build();

      // Turning it into text is one call that holds the thread; there is
      // nothing to measure inside it, so the bar says so by moving.
      await this.report('busy.building');
      const parts = file.bom ? ['﻿', file.text] : [file.text];
      const blob = (file.gzip ? await gzipText(file.text) : null)
        ?? new Blob(parts, { type: file.type });

      await this.report('busy.saving');
      // On the phone the share sheet can be closed without choosing anywhere,
      // and writing it there goes in pieces, which is what the bar counts.
      const saved = await saveFile(blob, file.name, progress => this.report('busy.saving', progress));
      if (saved) {
        this.lastFile.set(file.name);
        this.toast.say(this.i18n.t('ui.export.saved', { file: file.name }));
      }
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : String(error));
    } finally {
      this.working.set(null);
      this.busy.set(null);
    }
  }

  /** What the backup would carry, for showing before it is made. */
  async previewBackup(): Promise<{ table: string; rows: number }[]> {
    return backupSummary(await exportBackup(this.database.driver));
  }
  /**
   * Reads a file and says what is in it, without touching anything yet.
   *
   * Restoring replaces five years of history, so the file is parsed and
   * described first and the user confirms against that description. Picking
   * the wrong file is the easiest mistake here and the only one that cannot
   * be undone.
   */
  async pick(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    input.value = '';

    this.error.set('');
    this.restored.set('');
    this.picked.set(null);
    if (!file) return;

    try {
      // Reading twenty-odd megabytes of JSON is itself a wait worth showing.
      await this.report('busy.opening');
      const backup = parseBackup(await textOfFile(file));
      const counts = backupSummary(backup)
        .slice(0, 3)
        .map(entry => `${entry.rows} ${entry.table}`)
        .join(', ');

      this.pickedSummary.set(this.i18n.t('restore.picked', {
        date: backup.exportedAt.slice(0, 10),
        counts,
      }));
      const summary = backupSummary(backup);
      const rowsOf = (table: string) => summary.find(entry => entry.table === table)?.rows ?? 0;
      const locale = this.i18n.dateLocale();
      const [y, m, d] = backup.exportedAt.slice(0, 10).split('-').map(Number);
      this.pickedFacts.set({
        date: new Date(y, m - 1, d).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }).replace('.', ''),
        movements: this.i18n.t('ui.count.movements', { count: rowsOf('transactions').toLocaleString(locale) }),
        accounts: this.i18n.t('ui.count.accounts', { count: rowsOf('accounts').toLocaleString(locale) }),
      });
      this.picked.set(file);
      // Asked for here, the moment the file is known, rather than after
      // scrolling to a button: choosing the file IS the decision, and Jose
      // asked for the question to arrive with it. The button below re-opens
      // it for anybody who says no and changes their mind.
      this.asking.set(true);
    } catch (error) {
      this.error.set(error instanceof GzipUnsupported ? this.i18n.t('restore.noGzip') : messageOf(error));
    } finally {
      this.busy.set(null);
    }
  }

  /** True while the question is on screen. */
  readonly asking = signal(false);

  /**
   * Said no, so there is no chosen file any more.
   *
   * The description and the buttons under it exist to answer one question,
   * and once it has been answered they are a page of leftovers asking to be
   * scrolled past. Back to the one button that starts it again.
   */
  unpick(): void {
    this.asking.set(false);
    this.picked.set(null);
    this.pickedSummary.set('');
  }

  /**
   * The question, with the file it is about named inside it.
   *
   * A warning that does not say which file is a warning about nothing: the
   * mistake this is here to catch is picking the wrong one.
   */
  readonly restoreQuestion = computed(() => {
    const file = this.picked();
    return this.i18n.t('restore.sure.body', { file: file?.name ?? '' })
      + '\n\n' + this.i18n.t('restore.warning');
  });

  /** Replaces everything. Only reachable after the file has been described. */
  async restore(): Promise<void> {
    const file = this.picked();
    if (!file) return;
    this.asking.set(false);

    this.working.set('restore');
    this.error.set('');
    try {
      await this.report('busy.opening');
      const backup = parseBackup(await textOfFile(file));
      const result = await restoreBackup(
        this.database.driver, backup, MIGRATION_SOURCES,
        progress => this.report('busy.restoring', progress));

      const rows = result.restored.reduce((sum, entry) => sum + entry.rows, 0);
      // A file from anywhere: nobody knows how it relates to the copy in
      // Drive, so this device stops claiming to continue it and the next save
      // asks before writing over it.
      rememberSeen('');
      this.restored.set(this.i18n.t('restore.done', { rows, version: result.toVersion }));
      this.picked.set(null);
      this.database.dataChanged();
    } catch (error) {
      // Said in the person's language; the technical detail goes after it,
      // so it can be passed on when asking for help.
      if (error instanceof RestoreError && error.kind !== 'other') {
        const key = error.kind === 'newer' ? 'restore.failed.newer'
          : error.kind === 'failedBoth' ? 'restore.failed.both' : 'restore.failed';
        this.error.set(this.i18n.t(key) + (error.kind === 'newer' ? '' : '\n\n' + this.i18n.t('restore.failed.detail', { detail: error.detail })));
      } else if (error instanceof GzipUnsupported) {
        this.error.set(this.i18n.t('restore.noGzip'));
      } else {
        this.error.set(messageOf(error));
      }
    } finally {
      this.working.set(null);
      this.busy.set(null);
    }
  }

}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
