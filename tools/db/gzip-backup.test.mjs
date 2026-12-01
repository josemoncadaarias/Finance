// The backup saved compressed, and read back whichever way it was saved.
//
//   node --import ./tools/db/register-ts.mjs --test tools/db/gzip-backup.test.mjs
//
// A cloud session reads Jose's backup from Drive, whose connector downloads
// nothing over 10 MB; his backup was 31.8 MB as plain JSON (2026-12-01).

import test from 'node:test';
import assert from 'node:assert/strict';

import { NodeSqlDriver } from './node-sql-driver.mjs';
import { migrate } from '../../src/app/core/database/migrations/migration-runner.ts';
import { MIGRATION_SOURCES } from '../../src/app/core/database/migrations/statements.generated.ts';
import { exportBackup, toJson } from '../../src/app/core/database/export/export-backup.ts';
import { parseBackup } from '../../src/app/core/database/export/restore-backup.ts';
import { canGzip, gzipText, isGzip, textOfFile } from '../../src/app/core/files/gzip.ts';
import { exportFileName } from '../../src/app/core/database/export/export-csv.ts';

async function backupText() {
  const db = new NodeSqlDriver();
  await migrate(db, MIGRATION_SOURCES);
  return toJson(await exportBackup(db));
}

test('a backup gzipped reads back to the very same text, and is smaller', async () => {
  assert.ok(canGzip());
  const text = await backupText();
  const blob = await gzipText(text);
  assert.ok(blob);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  assert.ok(isGzip(bytes));
  assert.ok(bytes.length * 5 < new TextEncoder().encode(text).length);
  const back = await textOfFile(blob);
  assert.equal(back, text);
  assert.doesNotThrow(() => parseBackup(back));
});

test('a plain .json backup kept from before still reads', async () => {
  const text = await backupText();
  const back = await textOfFile(new Blob([text], { type: 'application/json' }));
  assert.equal(back, text);
});

test('accents and symbols survive the round trip', async () => {
  const text = JSON.stringify({ note: 'Préstamo de doña Gladys · $ 45.900 ✓' });
  assert.equal(await textOfFile(await gzipText(text)), text);
});

test('the file is named .json.gz', () => {
  assert.equal(exportFileName(new Date(2026, 11, 1, 9, 5), 'json.gz'), 'finance-2026-12-01-0905.json.gz');
});
