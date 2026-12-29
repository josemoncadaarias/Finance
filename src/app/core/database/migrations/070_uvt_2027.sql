-- Migration 070 - the UVT for 2027
--
-- Jose, 2026-12-29: put in the app every 2027 figure already published.
-- The UVT for 2027 is $55.673, Resolucion DIAN 000045 del 23 de diciembre de
-- 2026 (Diario Oficial 53.733, 24 December 2026). Until now this table held
-- only 2026's ($52.374), so from 1 January 2027 every figure read from it
-- would have stayed on 2026's:
--   * the withholding on savings yields (0.055 UVT a day);
--   * the 4x1000 a marked account does not pay (350 UVT a month) and the one
--     a deposito de bajo monto does not pay (65 UVT a month).
--
-- A row the person already typed for that day is left as it is.

INSERT OR IGNORE INTO tax_parameters (key, valid_from, value, source, confirmed, note, created_at, updated_at)
VALUES ('uvt_value_minor', '2027-01-01', '5567300',
        'Resolucion DIAN 000045 de 2026', 1,
        'UVT 2027: 55,673.00 pesos. A new resolution sets this every December.',
        '2026-12-29T00:00:00Z', '2026-12-29T00:00:00Z');
