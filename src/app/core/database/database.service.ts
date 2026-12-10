/**
 * Owns the database connection for the whole app.
 *
 * Call `initialize()` once at startup: it opens the connection and brings the
 * schema up to date. Everything else asks for `driver` and gets a database
 * that is already migrated, or an error saying why it is not.
 */

import { Injectable, inject, signal } from '@angular/core';

import { CapacitorSqlDriver } from './capacitor-sql-driver';
import { prepareWebSqlite } from './web-sqlite';
import { applyCategoryIcons } from './category-icons';
import { addMissingStarters, seedStarterCategories } from './starter-categories';
import { I18nService } from '../i18n/i18n.service';
import type { SqlDriver } from './sql-driver';
import { isUpToDate, migrate, type MigrationResult } from './migrations/migration-runner';
import { LATEST_MIGRATION } from './migrations/latest-version.generated';
import { eraseEverything } from './export/restore-backup';

export type DatabaseStatus = 'closed' | 'opening' | 'ready' | 'failed';

@Injectable({ providedIn: 'root' })
export class DatabaseService {
  private readonly i18n = inject(I18nService);
  private sqlDriver: SqlDriver | null = null;
  private opening: Promise<SqlDriver> | null = null;

  readonly status = signal<DatabaseStatus>('closed');

  /**
   * Bumped whenever something writes enough to change what a screen shows.
   *
   * Pages read it alongside the status, so an import refreshes the balances
   * without the user having to reload the app — which is exactly what they had
   * to do before this existed.
   */
  readonly dataVersion = signal(0);
  readonly lastMigration = signal<MigrationResult | null>(null);
  readonly error = signal<Error | null>(null);

  /**
   * Opens and migrates the database. Safe to call more than once: concurrent
   * callers share the same in-flight open rather than racing to create two
   * connections.
   */
  initialize(): Promise<SqlDriver> {
    if (this.sqlDriver) {
      return Promise.resolve(this.sqlDriver);
    }
    if (this.opening) {
      return this.opening;
    }

    this.status.set('opening');
    this.opening = this.openAndMigrate()
      .then(driver => {
        this.sqlDriver = driver;
        this.status.set('ready');
        this.error.set(null);
        return driver;
      })
      .catch((error: unknown) => {
        this.status.set('failed');
        this.error.set(error instanceof Error ? error : new Error(String(error)));
        throw error;
      })
      .finally(() => {
        this.opening = null;
      });

    return this.opening;
  }

  /**
   * The live connection. Throws rather than returning null: a caller reaching
   * for the database before startup finished is a bug, and a null would only
   * surface it somewhere less useful.
   */
  get driver(): SqlDriver {
    if (!this.sqlDriver) {
      throw new Error('Database is not initialized yet. Await DatabaseService.initialize() first.');
    }
    return this.sqlDriver;
  }

  /** Schema version this build expects. Useful in a diagnostics screen. */
  get expectedVersion(): number {
    return LATEST_MIGRATION;
  }

  /**
   * Every row of this phone's database gone, as on the day the app was
   * installed: the schema migrated again and the starter categories seeded in
   * the app's language. There is no undo; the screens that call it ask first.
   */
  async eraseAll(): Promise<void> {
    const db = this.driver;
    await eraseEverything(db, await migrationSources());
    await applyCategoryIcons(db);
    await seedStarterCategories(db, this.i18n.language());
    await addMissingStarters(db, this.i18n.language());
    this.dataChanged();
  }

  /** Tells every screen watching that the data underneath them has changed. */
  dataChanged(): void {
    this.dataVersion.update(version => version + 1);
  }

  async close(): Promise<void> {
    if (this.sqlDriver) {
      await this.sqlDriver.close();
      this.sqlDriver = null;
      this.status.set('closed');
    }
  }

  private async openAndMigrate(): Promise<SqlDriver> {
    // Preparing the browser's SQLite emulation belongs here rather than in the
    // caller: when it fails it is a failure to open the database, and it has to
    // land in the same `error` signal the pages already render. On a device it
    // returns immediately.
    await prepareWebSqlite();

    const driver = await CapacitorSqlDriver.open();
    // The migrations' SQL is read only when there is something to run: on
    // almost every opening there is not, and it stays out of the first file.
    const result = await isUpToDate(driver, LATEST_MIGRATION)
      ? { from: LATEST_MIGRATION, to: LATEST_MIGRATION, applied: [] }
      : await migrate(driver, await migrationSources());
    this.lastMigration.set(result);

    await applyCategoryIcons(driver);

    // A database nobody has used yet has no expense category at all, so the
    // first thing anybody spends could not be recorded. Looks once per start
    // and does nothing to a database that has been used.
    await seedStarterCategories(driver, this.i18n.language());
    // And a database in use gets the ones it lacks, once.
    await addMissingStarters(driver, this.i18n.language());

    return driver;
  }
}

/** Every migration's SQL, in a chunk of its own read only when needed. */
async function migrationSources() {
  return (await import('./migrations/statements.generated')).MIGRATION_SOURCES;
}
