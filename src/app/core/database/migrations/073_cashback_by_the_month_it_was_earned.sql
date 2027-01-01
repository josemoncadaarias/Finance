-- Migration 073 - cashback counted in the month it was earned
--
-- Jose, 2027-01-01: "esos cashback que a veces pongo manualmente son por
-- compras de antes y eso entra a ese periodo de antes". A cashback written
-- down today is often for purchases of an earlier month, and the year's
-- summary and the income-tax simulator must count it in that month (and so
-- in that year), not on the day it was typed. Interest already is: each day
-- is counted on the day it earned, whatever day the bank pays it.
--
-- Generic, for anybody:
--
-- 1. `categories.counts_as_cashback`: an income category can say that what is
--    filed under it is cashback (the switch "Es cashback"). Jose's rule, the
--    same day: every income category is unmarked, except one whose name says
--    cashback ("Cashback", "Cash back", "cash-back tarjeta"), which comes
--    marked, here for the ones that exist and in the editor for new ones. Any
--    can be switched either way. Entries of the old fixed kind `cashback` keep
--    counting as they always did.
--
-- 2. `earned_month` ('YYYY-MM') on a product's own entry and on a movement:
--    the month the person chose for it. Null means the default for its date,
--    worked out when it is read (`core/yields/cashback.ts`): the first five
--    days of a month count for the month before, any later day for its own.
--
-- Nothing else changes: amounts, dates and balances stay as they are.

ALTER TABLE categories ADD COLUMN counts_as_cashback INTEGER NOT NULL DEFAULT 0
  CHECK (counts_as_cashback IN (0, 1));

ALTER TABLE product_entries ADD COLUMN earned_month TEXT
  CHECK (earned_month IS NULL OR earned_month GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]');

ALTER TABLE transactions ADD COLUMN earned_month TEXT
  CHECK (earned_month IS NULL OR earned_month GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]');

UPDATE categories SET counts_as_cashback = 1
 WHERE kind = 'income'
   AND lower(replace(replace(replace(name, ' ', ''), '-', ''), '_', '')) LIKE '%cashback%';
