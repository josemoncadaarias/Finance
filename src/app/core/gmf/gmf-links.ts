/**
 * The thread between a movement and its 4x1000 (migration 067), kept apart
 * with no imports so the repositories that delete movements can use it.
 */

import type { SqlDriver } from '../database/sql-driver';

/** Deleting a movement takes its 4x1000 with it. */
export async function dropGmf(db: SqlDriver, transactionIds: readonly number[]): Promise<void> {
  if (!transactionIds.length) return;
  await db.run(`DELETE FROM transactions WHERE gmf_for_transaction_id IN (${transactionIds.map(() => '?').join(', ')})`, [...transactionIds]);
}
