-- Migration 071 - what the bank's statement says an account earned in a month
--
-- Jose, 2026-12-30. The app works an account's yields out day by day from the
-- day it began (`yield_days`), and before that day it only estimates them
-- (`core/report/estimate.ts`): the rate of the first worked-out days applied
-- to the balance on every earlier day. Against the statements of 2026 that
-- estimate ran well above what some banks paid - a rate measured in September
-- is not the rate of March, and money sitting in a CDT is not money in the
-- account - and it carried no withholding at all.
--
-- So the person may type, for any account that earns and any month already
-- over, what the bank's statement says it paid that month: the gross yield
-- and the withholding (rule 7: what the app works out can always be overruled
-- by hand). Where such a figure exists it is the month, for that account, in
-- the yields summary and in what the income-tax form brings in; the days the
-- app estimated or worked out for that month are set aside, not deleted. One
-- row per account and month; deleting it brings the app's own figure back.
-- Nothing in the ledger moves.

CREATE TABLE bank_yield_months (
  id                 INTEGER PRIMARY KEY,
  account_id         INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  -- The calendar month the bank paid it in, 'YYYY-MM'.
  month              TEXT    NOT NULL CHECK (month GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
  -- What the statement says the account earned, before withholding, in the
  -- account's own currency.
  gross_minor        INTEGER NOT NULL CHECK (typeof(gross_minor) = 'integer' AND gross_minor >= 0),
  -- The income tax the bank withheld on it (retención en la fuente).
  withholding_minor  INTEGER NOT NULL DEFAULT 0
                     CHECK (typeof(withholding_minor) = 'integer' AND withholding_minor >= 0 AND withholding_minor <= gross_minor),
  note               TEXT,
  created_at         TEXT    NOT NULL,
  updated_at         TEXT    NOT NULL,
  UNIQUE (account_id, month)
);
