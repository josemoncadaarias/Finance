-- Migration 069 - whose an account is, and whether its bank still charges the
-- 4x1000 when money goes to another account of the same person
--
-- Jose, 2026-12-21. The 2027 reform (Ley de Rescate Económico, art. 137 of
-- the conciliated text, Gaceta del Congreso 2042) frees from the 4x1000 the
-- money moved between deposit accounts of one and the same holder, in the
-- same bank or in different banks. Nobody knows yet when each bank stops
-- charging it, so the person says it per account:
--
--   accounts.is_mine          1: the account is in the person's own name
--                             ('Está a mi nombre'); 0: it is someone else's,
--                             and money sent to it always pays.
--   accounts.gmf_charges_own  1: this account's bank still charges the
--                             4x1000 on money sent to another account of the
--                             person; 0: it stopped, so that money pays none.
--
-- Nothing already on record moves: every account starts as the person's own,
-- and every bank as still charging - exactly what the app did before.

ALTER TABLE accounts ADD COLUMN is_mine INTEGER NOT NULL DEFAULT 1 CHECK (is_mine IN (0, 1));
ALTER TABLE accounts ADD COLUMN gmf_charges_own INTEGER NOT NULL DEFAULT 1 CHECK (gmf_charges_own IN (0, 1));
