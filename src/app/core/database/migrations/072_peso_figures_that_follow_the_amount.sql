-- Migration 072 - peso figures that follow the amount
--
-- Review of 2026-12-31 (Jose: "Sí, todo"). Two ways a movement's peso figure
-- (`amount_base_minor`) had drifted from what the movement is:
--
-- 1. A movement in a peso account is its own peso figure, always. A corrected
--    amount used to leave the old peso figure behind (only a new rate
--    recomputed it), so the list showed one amount and every total that adds
--    pesos counted another. The arriving leg of a transfer from dollars or
--    euros into pesos had the same fault for another reason: it was given the
--    amount that left, in the other currency, as its pesos.
--
-- 2. A transfer between two foreign currencies (dollars to euros, euros to
--    dollars) gave its arriving leg the leaving amount, in the leaving
--    currency, as its pesos. Those legs go back to "no peso figure yet" (the
--    amount itself and no rate), which `convertPendingForeign` fills with the
--    official rate of the movement's own day, as for any foreign movement.
--
-- Nothing else moves: amounts, accounts, balances and the leaving legs stay.

UPDATE transactions
   SET amount_base_minor = amount_minor,
       -- A rate on a peso leg was the other currency's, mistaken for pesos.
       rate_scaled = CASE WHEN transfer_id IS NOT NULL AND rate_source = 'derived' THEN NULL ELSE rate_scaled END,
       rate_source = CASE WHEN transfer_id IS NOT NULL AND rate_source = 'derived' THEN NULL ELSE rate_source END
 WHERE amount_base_minor <> amount_minor
   AND account_id IN (SELECT id FROM accounts WHERE currency_code = 'COP');

UPDATE transactions
   SET amount_base_minor = amount_minor, rate_scaled = NULL, rate_source = NULL
 WHERE transfer_id IS NOT NULL
   AND amount_minor > 0
   AND rate_source = 'derived'
   AND account_id IN (SELECT id FROM accounts WHERE currency_code <> 'COP')
   AND EXISTS (
     SELECT 1
       FROM transactions other
       JOIN accounts other_account ON other_account.id = other.account_id
       JOIN accounts here ON here.id = transactions.account_id
      WHERE other.transfer_id = transactions.transfer_id
        AND other.id <> transactions.id
        AND other_account.currency_code <> 'COP'
        AND other_account.currency_code <> here.currency_code);
