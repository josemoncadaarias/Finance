// Finds Spanish text still hardcoded in a screen.
//
//   node --import ./tools/db/register-ts.mjs --test tools/db/untranslated.test.mjs
//
// Written after the first pass at making the app multilingual missed two whole
// templates: the summary screen switched to English and the accounts screen
// stayed in Spanish, which nobody noticed until Jose used it. Looking for
// leftovers by eye does not work — the app has to be read in the other
// language to see them, and by then they have shipped.
//
// The test is deliberately crude: it looks for Spanish-only characters and for
// common Spanish words in the parts of a file a user can see. Anything it
// flags is either a string that needs a key, or something that is genuinely
// data and belongs in ALLOWED below, with a reason.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, '..', '..', 'src', 'app');

/**
 * Files whose Spanish is data or domain, not the app talking.
 *
 * The translations file is where Spanish is supposed to live. The tax module
 * keeps its own: its Spanish, and an English that keeps the DIAN's terms.
 */
const ALLOWED = [
  'core/i18n/translations.ts',
  // The redesign's own words, spread into translations.ts.
  'core/i18n/translations-ui.ts',
  // Finance Pro's words, spread into translations.ts the same way.
  'core/i18n/translations-pro.ts',
  // The stock market's words, spread the same way.
  'core/i18n/translations-stocks.ts',
  // The 4x1000's words, spread the same way.
  'core/i18n/translations-gmf.ts',
  'core/database/category-icons.ts',
  // The categories a new install starts with, each written in both languages
  // in the same row: they become the user's own data the moment they land, so
  // they are seeded once in the app's language and never translated again.
  'core/database/starter-categories.ts',
  // The currencies a person can add, each named in both languages in the
  // same row and shown in the app's language (37c).
  'core/currencies/catalog.ts',
  // The sample data a new user can load (21a): invented people's accounts
  // and notes, which are data the moment they are written, like anybody's.
  'core/demo/showcase.ts',
  // The ordinary words of both languages that say what a movement was -
  // supermercado, peaje, nomina. They are read out of a statement, not shown
  // to anybody, so there is nothing here to translate.
  'core/proposals/common-words.ts',
  // The words of both languages that say a bank's message moved money -
  // compraste, recibiste, saldo - read out of the message, never shown.
  'core/notices/read-notice.ts',
  // The word book's starting examples: messages to learn from, never shown.
  'core/notices/word-book.ts',
  // The words of both languages a sentence to the assistant is read by -
  // gasté, me llegó, ¿me alcanza? - read out of what was typed, never shown.
  'core/assistant/read-phrase.ts',
  // "¿y el mes pasado?", "en total": the words a follow-up is read by, never shown.
  'core/assistant/follow-up.ts',
  // "¿Cómo registro un préstamo?": the words a question about using the app is read by, never shown.
  'core/assistant/guide.ts',
  // The empty words a sentence not understood is compared by, never shown.
  'core/assistant/near-question.ts',
  // Folding what was typed, with the "ñ" kept: no word of the screen.
  'core/assistant/assistant.service.ts',
  'features/assistant/assistant.page.ts',
  // The plain words of a bank's name ("banco", "cuenta") left out when an app's
  // name is matched to an account's - never shown.
  'core/notices/notice-proposals.ts',
  // The CSV's default words; the screen passes translated ones.
  'core/database/export/export-csv.ts',
  // Formulario 210's Spanish: the tax module's own translations file.
  'core/tax/tax-form.ts',
  // Its English, which keeps the DIAN's terms in Spanish beside an English
  // gloss by rule; tax-words.test.mjs checks it is complete.
  'core/tax/tax-form.en.ts',
  // The year's tax parameters, each cited to the Spanish norm that set it,
  // with an English source beside each.
  'core/tax/defaults.ts',
  // A migration repair, carrying an account name verbatim from a backup.
  'core/database/migrations/repairs.ts',
  // The words a bank prints on its own statement - 'saldo anterior', the
  // months as it abbreviates them. They are not the app speaking, they are
  // what it is reading, and translating them would stop it reading.
  'core/statements/statement.ts',
  'core/statements/tokens.ts',
  // The words a receipt prints - 'total a pagar', 'cambio', 'NIT', 'desde' -
  // read out of the photo, never shown.
  'core/receipts/read-receipt.ts',
  // The words a broker's statement says a row with, in both languages.
  'core/stocks/read-broker.ts',
  // The words a person says to be reminded ("cada mes", "todos los 5"), read
  // out of what was typed or dictated, never shown.
  'core/assistant/read-reminder.ts',
];

/** Words common enough in Spanish, and rare enough in code, to be a signal. */
const SPANISH_WORDS =
  /\b(cuenta|cuentas|saldo|saldos|movimiento|movimientos|gasto|gastos|ingreso|ingresos|transferencia|transferencias|categoría|categorías|patrimonio|monedas|archivada|archivadas|disponible|guardar|cancelar|escoge|escoger|borrar|buscar|todos|todas|desde|hasta|nada|listo|filas|montos|dólares|pendientes|importar|importando|base de datos)\b/i;

/** Characters that only appear in Spanish text, never in English. */
const SPANISH_CHARS = /[áéíóúñ¿¡]/;

function walk(dir) {
  const found = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) found.push(...walk(path));
    else if (name.endsWith('.ts') || name.endsWith('.html')) found.push(path);
  }
  return found;
}

/**
 * The parts of a file a user could end up reading.
 *
 * Comments are exempt: this repository is written in English, but a comment
 * quoting a Spanish account name or a phrase from the backup is fine and says
 * something useful.
 */
function userFacingLines(source, isHtml) {
  const lines = source.split(/\r?\n/);
  const out = [];
  let inBlockComment = false;

  for (const [index, line] of lines.entries()) {
    let text = line;

    if (isHtml) {
      text = text.replace(/<!--.*?-->/g, '');
      if (text.includes('<!--')) { inBlockComment = true; text = text.slice(0, text.indexOf('<!--')); }
      else if (inBlockComment) {
        if (!text.includes('-->')) continue;
        inBlockComment = false;
        text = text.slice(text.indexOf('-->') + 3);
      }
    } else {
      if (inBlockComment) {
        if (text.includes('*/')) { inBlockComment = false; text = text.slice(text.indexOf('*/') + 2); }
        else continue;
      }
      if (text.includes('/*')) { inBlockComment = true; text = text.slice(0, text.indexOf('/*')); }
      text = text.replace(/\/\/.*$/, '');
    }

    if (text.trim() !== '') out.push({ line: index + 1, text });
  }
  return out;
}

test('no screen has Spanish text left hardcoded in it', () => {
  const offenders = [];

  for (const path of walk(APP)) {
    const rel = relative(APP, path).replace(/\\/g, '/');
    if (ALLOWED.includes(rel)) continue;

    const source = readFileSync(path, 'utf8');
    for (const { line, text } of userFacingLines(source, path.endsWith('.html'))) {
      if (SPANISH_CHARS.test(text) || SPANISH_WORDS.test(text)) {
        offenders.push(`${rel}:${line}  ${text.trim().slice(0, 80)}`);
      }
    }
  }

  assert.deepEqual(offenders, [],
    'Spanish text that should be a translation key:\n  ' + offenders.join('\n  '));
});
