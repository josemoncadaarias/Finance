-- Migration 067 - how an account is charged the 4x1000 (GMF)
--
-- Jose, 2026-12-02 (mockups 61a-61k). Colombia's Gravamen a los Movimientos
-- Financieros takes 0.4 % of every withdrawal or debit of an account. A savings
-- account the bank has MARKED as exempt pays nothing up to 350 UVT a month
-- (Estatuto Tributario art. 879 num. 1); a "depósito de bajo monto" pays
-- nothing up to 65 UVT a month (num. 25 and 27). Only one account can be
-- marked at a time - the app keeps it so.
--
--   accounts.gmf_kind     NULL ('Sin configurar': the app charges nothing),
--                         'taxed', 'low' (bajo monto), 'exempt' (marcada) or
--                         'none' (no 4x1000, e.g. an account abroad).
--   transactions.gmf_for_transaction_id
--                         on the 4x1000 written beside a movement: the
--                         movement it was charged for (a spending, or the
--                         leaving leg of a transfer). Deleting that movement
--                         takes it along. No foreign key on purpose, as with
--                         a cover (migration 062): a backup restores rows in
--                         an order of its own.
--
-- Nothing already on record moves: every account starts NULL.

ALTER TABLE accounts ADD COLUMN gmf_kind TEXT
  CHECK (gmf_kind IS NULL OR gmf_kind IN ('taxed', 'low', 'exempt', 'none'));
ALTER TABLE transactions ADD COLUMN gmf_for_transaction_id INTEGER;
CREATE INDEX idx_transactions_gmf_for ON transactions (gmf_for_transaction_id) WHERE gmf_for_transaction_id IS NOT NULL;
