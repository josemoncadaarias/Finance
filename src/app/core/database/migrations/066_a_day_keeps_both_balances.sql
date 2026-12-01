-- Migration 066 - a day of yield keeps both balances it could have earned on
--
-- A bank that pays once a month counts each day on that day's closing
-- balance; a bank that pays every day counts the night on the balance the
-- day before closed with (2026-12-01, read off Jose's backup). The engine now
-- works out each monthly product the way its bank does, and learns that way
-- from the payments the person corrects. To learn it, a day keeps what the
-- product held when the day started and when it closed, whichever one it
-- earned on. NULL on days worked out before: learning reads those from the
-- days around them.

ALTER TABLE yield_days ADD COLUMN open_minor INTEGER;
ALTER TABLE yield_days ADD COLUMN close_minor INTEGER;
