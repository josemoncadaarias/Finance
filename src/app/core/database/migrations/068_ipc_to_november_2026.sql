-- Migration 068 - the DANE's consumer price index, September to November 2026
--
-- Jose, 2026-12-09: the tax simulator still worked its inflationary
-- component out from August's inflation, in December, with November's
-- already published. His backup of 2026-12-07 held no month after August:
-- the phone's own request to the Banco de la Republica (InflationService)
-- has never brought a month in, so the app ships them as it shipped the
-- first ones (046).
--
-- Index times 100, base December 2018 = 100, from what the DANE published:
--   2026-09  161.01  year to date 5,74% over December 2025 (152.27); 6,29% in 12 months
--   2026-10  161.32  0,20% over September; 6,30% in 12 months
--   2026-11  161.92  0,37% over October; 6,62% in 12 months (DANE, 7 Dec 2026)
-- Each checked against the twelve-month variation the DANE announced, to the
-- hundredth. A month already on record (fetched, or typed) is left alone.

INSERT OR IGNORE INTO inflation_months (month, index_scaled, source, fetched_at)
VALUES
  ('2026-09', 16101, 'dane', '2026-12-09T00:00:00Z'),
  ('2026-10', 16132, 'dane', '2026-12-09T00:00:00Z'),
  ('2026-11', 16192, 'dane', '2026-12-09T00:00:00Z');
