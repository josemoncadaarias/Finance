package com.josemoncada.finance;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.graphics.Typeface;
import android.os.Build;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.StyleSpan;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.Normalizer;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * "Movimiento detectado": the phone's own notice that a bank just said money
 * moved (Jose, 2026-10-08, mockup 19). NOTHING is saved here - rule 22: only
 * a person makes a movement real. Tapping it opens the app on that message's
 * proposal, ready to save; "Descartar" means it is never proposed at all.
 *
 * Read by shape only, as little as it takes to say a good line: the first
 * amount and which way the money went. What the message really means is
 * read in TypeScript when the app opens (`readNotices`), with the molds the
 * person taught.
 *
 * One movement, one notice: the same amount from another source within
 * twenty minutes (the bank's SMS and its app) is the same purchase and does
 * not ring again. Several waiting are one notice that counts them.
 */
final class MovementAlert {

    /**
     * A high-importance channel, so the notice floats over the screen and
     * shows on the lock screen. Its first version ("movements") was default
     * importance: Android - and Xiaomi above all - put it among the silent
     * ones, and Jose never saw it ring (2026-10-08). A channel's importance
     * cannot be raised once created, hence a new id and the old one deleted.
     */
    static final String CHANNEL = "movements_alert";
    private static final String OLD_CHANNEL = "movements";
    static final int ID = 4201;
    /** On the intent that opens the app: what to open (a JSON message, or "review"). */
    static final String EXTRA_OPEN = "finance.open";
    static final String ACTION_DISMISS = "com.josemoncada.finance.DISMISS_MOVEMENT";
    /** "Más tarde": the notice goes, the movement waits in Movimientos por revisar. */
    static final String ACTION_LATER = "com.josemoncada.finance.LATER_MOVEMENT";
    /** "No es movimiento": never proposed, and the app learns its shape (mockup 24a). */
    static final String ACTION_NOT_MOVEMENT = "com.josemoncada.finance.NOT_MOVEMENT";
    /** "No es mi banco", on the notice of a bank the app found by itself. */
    static final String ACTION_NOT_BANK = "com.josemoncada.finance.NOT_BANK";
    /** The app's own colour (Zafiro), for the notice's icon and name. */
    private static final int ACCENT = 0xFF6378FF;

    private static final String FILE = "movement_alerts";
    private static final String PENDING = "pending";
    private static final String DISMISSED = "dismissed";
    /** What already rang, kept past the app opening: a late copy never rings twice. */
    private static final String RANG = "rang";
    /** Messages answered "No es movimiento", until the app takes them to learn from. */
    private static final String NOT_MOVEMENT = "notMovement";
    /**
     * What the person taught the app is NOT a movement, handed over by the
     * app on every pass (`setQuiet`): the shapes of such messages per source,
     * the sources that only take money that moved, and the shapes the person
     * saved (which always pass). Patterns over folded text, from molds.ts.
     */
    private static final String QUIET = "quiet";
    /**
     * What became of each message handed here - rang, or why not - with no
     * words of it (Jose, 2026-10-08: two bank notices arrived and nothing
     * rang, and nothing on the phone could say why). Read by the source's
     * page beside each message.
     */
    private static final String LOG = "log";
    private static final long WINDOW = 20L * 60 * 1000;
    private static final int KEEP = 60;

    private static final Pattern AMOUNT = Pattern.compile(
            "(?:[$€£]\\s?|(?i:COP|USD|EUR)\\s?)?(\\d{1,3}(?:[.,]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)(?:\\s?(?i:COP|USD|EUR))?");
    private static final String[] OUT = {
            "compra", "pago", "pagaste", "retiro", "retiraste", "enviaste", "envio", "enviado", "enviada", "transferiste", "debito", "cargo",
            "realizaste una transferencia", "desde tu cuenta",
            "purchase", "paid", "spent", "withdraw", "sent" };
    private static final String[] IN = {
            "recibiste", "recibio", "abono", "consignacion", "deposito", "te llegaron", "te enviaron", "ingreso",
            "ganaste", "rendimiento", "received", "earned", "deposit", "credited" };
    private static final String[] NOT_A_MOVEMENT = {
            "codigo", "clave", "otp", "contrasena", "promo", "oferta", "gana ", "vence", "recuerda", "saldo es", "tu saldo" };

    /** An advert's words; kept in step with ADVERT in read-notice.ts. */
    private static final String[] ADVERT = {
            "pide ya", "pidelo", "compra ya", "compralo", "aprovecha", "solo hoy", "solo por hoy", "no te lo pierdas",
            "por tiempo limitado", "llevate", "descuento", "descuentazo", "dcto", "% off", "envio gratis", "domicilio gratis",
            "cupon", "black friday", "cyber", "hot sale", "oferta", "promo", "pre-aprobad", "preaprobad", "sorteo", "participa",
            "descubre", "encuentralo", "encuentrala", "encuentralos", "encuentralas", "encuentra aqui", "encuentra lo que", "encuentra tu ", "encuentra tus",
            "shop now", "order now", "buy now", "limited time", "discount", "free shipping", "coupon",
            "aplican t&c", "aplica t&c", "aplican tyc", "aplica tyc", "aplican terminos", "aplican condiciones",
            "aplican restricciones", "terminos y condiciones", "sin cuota de manejo", "solicitala", "solicitalo", "pidela ya",
            "terms apply" };
    /** A credit offer: "0% de interés", "hasta 6 cuotas", "desde $0"; kept in step with OFFER in read-notice.ts. */
    private static final Pattern OFFER = Pattern.compile(
            "(^|[^\\d])0\\s?%\\s?(de\\s)?interes|hasta\\s\\d+\\s(cuotas|meses)|desde\\s\\$?\\s?0(?![\\d.,])");
    /** A refusal: "no fue exitosa" says nothing happened. */
    private static final String[] DECLINED = {
            "rechazad", "declinad", "no fue exitos", "no exitos", "fallid", "no aprobad", "no pudo", "declined", "failed", "denied" };
    /** A price against an earlier one: "antes: 29.900". */
    private static final Pattern PRICE_BEFORE =
            Pattern.compile("(^|[^a-z])(antes|was|before)[:\\s]+(de\\s+)?(\\$|cop|usd|eur)?\\s?\\d");
    /** Said only of money that did move; kept in step with HAPPENED in read-notice.ts. */
    private static final String[] HAPPENED = {
            "compraste", "pagaste", "recibiste", "transferiste", "retiraste", "enviaste", "realizaste", "hiciste", "ganaste",
            "te transfirieron", "te enviaron", "te pagaron", "te consignaron", "te devolvimos", "te abonamos", "te llegaron",
            "se debito", "debitamos", "abonamos", "you paid", "you spent", "you received", "you sent", "was charged",
            "fue exitos", "fue aprobad", "compra exitosa", "pago exitoso", "transaccion exitosa", "compra aprobada", "pago aprobado",
            "transaccion aprobada", "realizada con exito", "realizado con exito", "was successful", "was approved",
            "la transferencia por", "tu transferencia por", "el pago por", "tu pago por", "en tramite", "esta en proceso",
            "se encuentra en proceso", "fue enviad", "fue realizad", "fue procesad", "fue depositad", "fue abonad",
            "sera depositad", "sera abonad", "se realizo" };

    /** A yield paid in; kept in step with YIELD in read-notice.ts. */
    private static final String[] YIELD = {
            "rendimiento", "intereses ganados", "intereses generados", "ganaste intereses", "te pagamos intereses",
            "te abonamos intereses", "abonamos intereses", "abono de intereses", "abono de tus intereses", "pago de intereses",
            "pago de tus intereses", "liquidacion de intereses", "interest earned", "earned interest" };
    /** A debt's words: interest there is paid by the person; kept in step with DEBT in read-notice.ts. */
    private static final Pattern DEBT = Pattern.compile(
            "(^|[^a-z])(credito|prestamo|cuota|deuda|mora|tarjeta|loan|credit card|installment|overdue)");

    /**
     * Whether a message reports a yield paid in: its words, no debt's, money
     * in. "Te abonamos intereses" names no direction here (IN has no
     * "abonamos", read-notice.ts does), so money said to have moved, and not
     * out, counts as in for a yield.
     */
    static boolean paysYield(String folded) {
        if (!has(folded, YIELD) || DEBT.matcher(folded).find()) return false;
        int direction = directionOf(folded);
        return direction == 1 || (direction == 0 && happened(folded));
    }

    /**
     * Whether the account a message is about is one whose yields the app
     * works out by itself (Jose, 2027-01-01: "Recibiste $88.542,20 como
     * abono de rendimientos" rang as income, and saving it would count that
     * yield twice). The account is read as `accountFor` in
     * notice-proposals.ts reads it: the bank's signature first ("BoldCF: ..."),
     * then the account the person tied the source to. Unknown: false.
     */
    static boolean earns(JSONObject quiet, String source, String text) {
        JSONObject earning = quiet.optJSONObject("earning");
        if (earning == null) return false;
        Boolean signed = signedEarns(earning.optJSONArray("accounts"), fold(text));
        if (signed != null) return signed;
        JSONArray sources = earning.optJSONArray("sources");
        if (sources == null) return false;
        for (int i = 0; i < sources.length(); i += 1) if (source.equals(sources.optString(i))) return true;
        return false;
    }

    /** Whether the account the message's first word names earns; null when it names none or several. Kept in step with `signedBy`. */
    static Boolean signedEarns(JSONArray accounts, String folded) {
        if (accounts == null) return null;
        String first = "";
        int seen = 0;
        for (String word : folded.split("[^a-z0-9]+")) {
            if (word.isEmpty()) continue;
            if (seen++ >= 3) break;
            if (word.matches(".*[a-z].*")) { first = word; break; }
        }
        if (first.length() < 4) return null;
        JSONObject whole = null;
        JSONObject starts = null;
        int wholeCount = 0;
        int startsCount = 0;
        for (int i = 0; i < accounts.length(); i += 1) {
            JSONObject one = accounts.optJSONObject(i);
            if (one == null) continue;
            if (first.equals(one.optString("whole"))) { whole = one; wholeCount += 1; }
            JSONArray words = one.optJSONArray("words");
            if (words == null) continue;
            for (int j = 0; j < words.length(); j += 1) {
                String word = words.optString(j);
                if (word.length() >= 4 && first.startsWith(word)) { starts = one; startsCount += 1; break; }
            }
        }
        if (wholeCount == 1) return whole.optBoolean("earns");
        if (startsCount == 1) return starts.optBoolean("earns");
        return null;
    }

    /** Whether it says money did move, and not that it failed. */
    static boolean happened(String folded) {
        return has(folded, HAPPENED) && !has(folded, DECLINED);
    }

    /** A reward, a promo code or the small print; kept in step with PROMO in read-notice.ts. */
    private static final String[] PROMO = {
            "redimir", "redime", "redimelo", "redimela", "desbloquea", "premios", "tu premio", "bono de", "bono por",
            "con tu codigo", "con el codigo", "codigo promocional", "codigo de descuento", "redeem", "promo code", "unlock" };
    /** The small print, also run together ("AplicaTyC"); kept in step with SMALL_PRINT in read-notice.ts. */
    private static final Pattern SMALL_PRINT = Pattern.compile(
            "(^|[^a-z])aplica\\s?n?\\s?(t\\s?&\\s?c|t\\s?y\\s?c\\b|terminos|condiciones|restricciones)");

    /**
     * Never said of money that moved, so not even the word book lets it ring
     * (Jose, 2026-11-27: "por tus compras podras redimir: Bono ... AplicaTyC"
     * rang as a spending). Each word must start a word: "abono de" is no "bono de".
     */
    static boolean isPromo(String folded) {
        if (happened(folded)) return false;
        for (String word : PROMO) {
            int at = folded.indexOf(word);
            while (at >= 0) {
                if (at == 0 || !Character.isLetter(folded.charAt(at - 1))) return true;
                at = folded.indexOf(word, at + 1);
            }
        }
        return SMALL_PRINT.matcher(folded).find();
    }

    /** An advert names a price, never money that moved (Jose, 2026-10-13). */
    static boolean isAdvert(String folded) {
        if (happened(folded)) return false;
        return isPromo(folded) || has(folded, ADVERT) || PRICE_BEFORE.matcher(folded).find() || OFFER.matcher(folded).find();
    }

    /** A currency beside the figure: "$", "COP", "USD", "EUR". */
    private static final Pattern MARKED_MONEY = Pattern.compile(
            "[$€£]\\s?\\d|\\d\\s?(?i:cop|usd|eur)\\b|(?i:cop|usd|eur)\\s?\\d");

    /**
     * Whether a message of an app nobody turned on says that money moved,
     * enough to start reading that app by itself (Jose, 2026-11-11). Stricter
     * than ringing for a bank already read: never an advert, a code or a
     * balance; an amount that is not zero; and either words said only of
     * money that moved ("compraste", "fue aprobada") or a word of money going
     * in or out with a currency beside the figure.
     */
    static boolean readsAsMovement(String text) {
        if (text == null || text.trim().isEmpty()) return false;
        String folded = fold(text);
        if (isAdvert(folded)) return false;
        if (amountIn(text) == null) return false;
        if (happened(folded)) return true;
        int direction = directionOf(folded);
        if (direction == 0 || has(folded, NOT_A_MOVEMENT) || has(folded, DECLINED)) return false;
        return MARKED_MONEY.matcher(text).find();
    }

    /**
     * Money out (-1), in (1) or not said (0), kept in step with
     * `settledDirection` in read-notice.ts: the words first, then a sign
     * printed against the first amount ("-$91.514"), and a cashback said
     * after that amount with a figure of its own - earned on a purchase, so
     * the amount before it was spent (Jose, 2026-11-11: "$91.514. Cashback
     * +$911,50" rang as income).
     */
    static int directionOf(String folded) {
        int direction = has(folded, IN) && !has(folded, OUT) ? 1 : has(folded, OUT) ? -1 : 0;
        Matcher found = AMOUNT.matcher(folded);
        while (found.find()) {
            String number = found.group(1);
            if (found.group(0).length() == number.length() && !number.matches(".*\\d[.,]\\d{3}.*")) continue;
            if (centsOf(number) == 0) continue;
            int start = found.start();
            char before = start > 0 ? folded.charAt(start - 1) : ' ';
            boolean afterDigit = start > 1 && Character.isDigit(folded.charAt(start - 2));
            if (!afterDigit && (before == '-' || before == '\u2212' || before == '\u2013')) return -1;
            if (!afterDigit && before == '+') return 1;
            int reward = folded.indexOf("cashback", found.end());
            if (reward >= 0 && !hasBefore(folded, reward) && AMOUNT.matcher(folded.substring(reward)).find()) return -1;
            return direction;
        }
        return direction;
    }

    /** Whether a word of money in or out is said before `at`. */
    private static boolean hasBefore(String folded, int at) {
        String head = folded.substring(0, at);
        return has(head, IN) || has(head, OUT);
    }

    /** The first figure of a message that is money: a sign, a code or grouped thousands, never 0. */
    static String amountIn(String text) {
        if (text == null) return null;
        Matcher found = AMOUNT.matcher(text);
        while (found.find()) {
            String number = found.group(1);
            // A bare short number (a code, an hour) is not money without a sign.
            if (found.group(0).length() == number.length() && !number.matches(".*\\d[.,]\\d{3}.*")) continue;
            // "$0" is no money that moved: an offer's "$0 mínimo" (Jose, 2026-10-29).
            if (centsOf(number) == 0) continue;
            return number;
        }
        return null;
    }

    /**
     * Whether the app may start reading one more source by itself: the app
     * hands over how many it may read in all (`findLimit`: -1 with Finance
     * Pro, the free allowance otherwise, 0 while the sample data is loaded).
     * Never asked yet: the free one.
     */
    static boolean mayFind(Context context) {
        int limit = quiet(context).optInt("findLimit", 1);
        if (limit < 0) return true;
        return NotificationStore.watchedCount(context) + SmsInbox.watchedCount(context) < limit;
    }

    /** How far the word book's sum must lean; kept in step with LEAN in word-book.ts. */
    private static final double LEAN = 2.5;

    /**
     * The words of a message as the word book counts them: single words of
     * three letters or more, and every pair side by side. Kept in step with
     * `wordsOf` in word-book.ts.
     */
    static java.util.Set<String> wordsOf(String text) {
        String plain = Normalizer.normalize(text, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z\u00f1&%]+", " ").trim();
        java.util.Set<String> words = new java.util.LinkedHashSet<>();
        if (plain.isEmpty()) return words;
        java.util.List<String> parts = new java.util.ArrayList<>();
        for (String part : plain.split(" ")) if (part.length() >= 2) parts.add(part);
        for (int i = 0; i < parts.size(); i += 1) {
            if (parts.get(i).length() >= 3) words.add(parts.get(i));
            if (i + 1 < parts.size()) words.add(parts.get(i) + " " + parts.get(i + 1));
        }
        return words;
    }

    /**
     * What the app's word book says of a message: "movement", "advert" or
     * null. Kept in step with `verdictOf` in word-book.ts: an advert only
     * once the person marked one anywhere, and - while nothing of this source
     * was ever saved - only for a message that names no direction of money.
     */
    static String verdict(JSONObject quiet, String source, String text, boolean saysWhichWay) {
        JSONObject book = quiet.optJSONObject("book");
        if (book == null) return null;
        JSONObject sources = book.optJSONObject("sources");
        JSONObject table = sources == null ? null : sources.optJSONObject(source);
        if (table == null) table = book.optJSONObject("all");
        if (table == null) return null;
        JSONObject weights = table.optJSONObject("words");
        double score = table.optDouble("prior", 0);
        if (weights != null) for (String word : wordsOf(text)) score += weights.optDouble(word, 0);
        if (score >= LEAN) return "movement";
        if (score <= -LEAN && table.optInt("marked") > 0 && (table.optInt("ownMoves") > 0 || !saysWhichWay)) return "advert";
        return null;
    }

    private static JSONObject quiet(Context context) {
        try {
            return new JSONObject(prefs(context).getString(QUIET, "{}"));
        } catch (Exception broken) {
            return new JSONObject();
        }
    }

    private MovementAlert() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }

    private static JSONArray array(Context context, String key) {
        try {
            return new JSONArray(prefs(context).getString(key, "[]"));
        } catch (Exception broken) {
            return new JSONArray();
        }
    }

    private static String fold(String text) {
        return Normalizer.normalize(text, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT);
    }

    /**
     * The words of a message that can name a shop or a person: four letters
     * or more, no figure, none of a message's ordinary words. Kept on the
     * mark of what rang, to tell one movement told twice from two movements
     * of the same figure.
     */
    private static final java.util.Set<String> ORDINARY = new java.util.HashSet<>(java.util.Arrays.asList(
            "compra", "compraste", "compras", "pago", "pagaste", "pagos", "retiro", "retiraste", "enviaste", "envio",
            "enviado", "enviada", "transferiste", "transferencia", "transferencias", "debito", "credito", "cargo",
            "recibiste", "recibido", "recibida", "abono", "consignacion", "deposito", "ingreso", "realizaste",
            "hiciste", "cuenta", "tarjeta", "saldo", "disponible", "pesos", "valor", "monto", "movimiento", "exitosa",
            "exitoso", "aprobada", "aprobado", "desde", "hacia", "para", "por", "con", "tus", "fecha", "hora", "banco",
            "app", "aplicacion", "notificacion", "mensaje", "nuevo", "nueva", "tienes", "acabas", "realizado",
            "realizada", "detalle", "detalles", "consulta", "ingresa", "ahorros", "ahorro", "corriente", "virtual",
            "fisica", "final", "terminada", "terminado", "este", "esta", "hemos", "registrado", "registramos",
            "purchase", "payment", "transfer", "sent", "received", "your", "account", "card", "balance", "from",
            "with", "approved", "successful"));

    private static String shopWordsOf(String folded) {
        StringBuilder out = new StringBuilder();
        for (String word : folded.split("[^a-z0-9]+")) {
            if (word.length() < 4 || word.matches(".*\\d.*") || ORDINARY.contains(word)) continue;
            if (out.length() > 0) out.append(' ');
            out.append(word);
        }
        return out.toString();
    }

    private static final Pattern CARD = Pattern.compile(
            "(?:\\*+\\s?|(?i:final|finalizada en|terminada en|terminado en|termina en|ending in|ending)\\s*\\*?\\s*)(\\d{3,4})\\b");

    private static String cardOf(String text) {
        Matcher found = CARD.matcher(text);
        return found.find() ? found.group(1) : null;
    }

    /** A word of the shop or the card's digits in common with what rang before. */
    static boolean alsoAgree(JSONObject before, String folded) {
        String card = before.optString("card", "");
        // Two cards named and different: not the same movement.
        if (!card.isEmpty()) {
            String mine = cardOf(folded);
            if (mine != null) return mine.equals(card);
        }
        String theirs = before.optString("words", "");
        if (theirs.isEmpty()) return false;
        java.util.Set<String> seen = new java.util.HashSet<>(java.util.Arrays.asList(theirs.split(" ")));
        for (String word : shopWordsOf(folded).split(" ")) if (!word.isEmpty() && seen.contains(word)) return true;
        return false;
    }

    private static boolean has(String folded, String[] words) {
        for (String word : words) if (folded.contains(word)) return true;
        return false;
    }

    /**
     * A message from a ticked source was just kept. Rings when it looks like
     * money that moved, once per movement.
     */
    static void post(Context context, String source, String name, String text, long at) {
        post(context, source, name, text, at, false);
    }

    /**
     * `found`: the first message of a source the app started reading by
     * itself just now - the notice says so once, with "No es mi banco".
     */
    static void post(Context context, String source, String name, String text, long at, boolean found) {
        if (text == null || text.isEmpty()) { note(context, source, at, "empty", null); return; }
        String folded = fold(text);
        int direction = directionOf(folded);
        // What every answer of the person taught the app (Jose, 2026-10-29).
        String learned = happened(folded) ? null : verdict(quiet(context), source, text, direction != 0);
        // A learned "movement" overrides advert words only when the message names a
        // direction itself; kept in step with notice-proposals.ts (2026-11-24).
        if (isPromo(folded) || (!("movement".equals(learned) && direction != 0) && isAdvert(folded))) { note(context, source, at, "notMovement", null); return; }
        String taught = silenced(context, source, text, folded);
        if (taught != null) { note(context, source, at, taught, null); return; }
        if ("advert".equals(learned)) { note(context, source, at, "learned", null); return; }
        if (!"movement".equals(learned) && direction == 0 && has(folded, NOT_A_MOVEMENT)) {
            note(context, source, at, "notMovement", null);
            return;
        }
        if (!NotificationStore.looksLikeMoney(text)) { note(context, source, at, "noMoney", null); return; }
        String amount = amountIn(text);
        if (amount == null) { note(context, source, at, "noAmount", null); return; }
        // The money in cents, however the bank wrote it: "10.000" and
        // "$10.000,00" are the same 10.000 (Jose, 2026-10-28: the two halves
        // of one transfer did not pair because one bank wrote the cents).
        String digits = String.valueOf(centsOf(amount));
        // A yield the app already works out for that account is on record:
        // no "Ingreso detectado" for it, unless the person saved its shape before.
        if (direction >= 0 && paysYield(folded) && earns(quiet(context), source, text) && !savedShape(context, source, text)) {
            note(context, source, at, "earns", null);
            return;
        }

        try {
            JSONArray rang = array(context, RANG);
            for (int i = 0; i < rang.length(); i += 1) {
                JSONObject one = rang.optJSONObject(i);
                if (one == null) continue;
                boolean sameMoney = digits.equals(moneyOf(one));
                boolean near = Math.abs(one.optLong("at") - at) < WINDOW;
                // The same purchase from another source rang already. One
                // source never reports one movement twice: the same amount
                // again from it is another movement, and rings.
                String other = one.optString("source");
                // Money leaving one bank and the same money arriving at
                // another is a transfer's two halves, not one movement told
                // twice: it joins the notice as that transfer (Jose, 2026-10-28).
                boolean halves = direction != 0 && one.optInt("direction") == -direction;
                // And something besides the amount must agree - a word of the
                // shop or the card's digits - as readNotices asks before it
                // merges two messages (Jose, 2026-11-03: a purchase with one
                // bank and a transfer of the same figure from another, minutes
                // apart, rang once and the transfer's notice never showed).
                if (sameMoney && near && !other.equals(source) && !halves && alsoAgree(one, folded)) {
                    note(context, source, at, "same", one.optString("name", other));
                    return;
                }
            }
            JSONObject mark = new JSONObject();
            mark.put("digits", digits);
            mark.put("amount", amount);
            mark.put("at", at);
            mark.put("source", source);
            mark.put("name", name);
            mark.put("direction", direction);
            mark.put("words", shopWordsOf(folded));
            String card = cardOf(text);
            if (card != null) mark.put("card", card);
            rang.put(mark);
            while (rang.length() > KEEP) rang.remove(0);
            JSONArray pending = array(context, PENDING);
            JSONObject one = new JSONObject();
            one.put("source", source);
            one.put("name", name);
            one.put("text", text);
            one.put("at", at);
            one.put("amount", amount);
            one.put("digits", digits);
            one.put("direction", direction);
            if (found) one.put("found", true);
            pending.put(one);
            while (pending.length() > KEEP) pending.remove(0);
            prefs(context).edit().putString(PENDING, pending.toString()).putString(RANG, rang.toString()).apply();
            note(context, source, at, show(context, pending), null);
        } catch (Exception broken) {
            // A notice that could not be posted is still proposed when the app opens.
            note(context, source, at, "error", broken.getClass().getSimpleName());
        }
    }

    /**
     * "taught" when the message fits a shape the person said is not a
     * movement; null to ring. Kept in step with `silencedBy` in molds.ts
     * (the word book is asked apart, in `post`).
     */
    static String silenced(Context context, String source, String text, String folded) {
        try {
            JSONObject quiet = quiet(context);
            String shaped = fold(text.replaceAll("\\s+", " ").trim());
            if (fits(quiet.optJSONArray("molds"), source, shaped)) return null;
            if (fits(quiet.optJSONArray("notMolds"), source, shaped)) return "taught";
        } catch (Exception broken) {
            // Nothing taught can be read: the message rings as before.
        }
        return null;
    }

    /** Whether the message fits a shape the person saved as a movement (a mold). */
    private static boolean savedShape(Context context, String source, String text) {
        try {
            return fits(quiet(context).optJSONArray("molds"), source, fold(text.replaceAll("\\s+", " ").trim()));
        } catch (Exception broken) {
            return false;
        }
    }

    private static boolean fits(JSONArray shapes, String source, String shaped) {
        if (shapes == null) return false;
        for (int i = 0; i < shapes.length(); i += 1) {
            JSONObject one = shapes.optJSONObject(i);
            if (one == null || !source.equals(one.optString("source"))) continue;
            try {
                if (Pattern.compile(one.optString("pattern")).matcher(shaped).find()) return true;
            } catch (Exception badPattern) {
                // A shape Java cannot read is skipped, never fatal.
            }
        }
        return false;
    }

    /** What the app taught, handed over on each pass. */
    static void setQuiet(Context context, String json) {
        prefs(context).edit().putString(QUIET, json == null ? "{}" : json).apply();
    }

    /** Remembers what became of one message: no words of it, only why. */
    private static void note(Context context, String source, long at, String reason, String detail) {
        try {
            JSONArray log = array(context, LOG);
            JSONObject one = new JSONObject();
            one.put("source", source);
            one.put("at", at);
            one.put("reason", reason);
            // When the app was actually handed it: far after "at", the phone
            // had the app frozen and passed the message on only when it woke.
            one.put("heard", System.currentTimeMillis());
            if (detail != null) one.put("detail", detail);
            log.put(one);
            while (log.length() > 120) log.remove(0);
            prefs(context).edit().putString(LOG, log.toString()).apply();
        } catch (Exception ignored) {
            // A note about a notice is not worth losing the notice for.
        }
    }

    /** What became of the last messages handed here. */
    static JSONArray log(Context context) {
        return array(context, LOG);
    }

    /** Whether Android lets this app's notices show at all, channel included. */
    static boolean allowed(Context context) {
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager manager = context.getSystemService(NotificationManager.class);
            NotificationChannel channel = manager == null ? null : manager.getNotificationChannel(CHANNEL);
            if (channel != null && channel.getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
        }
        return true;
    }

    /** Posts the notice; says "shown", or why Android will not show it. */
    private static String show(Context context, JSONArray pending) {
        ensureChannel(context);
        int count = pending.length();
        if (count == 0) return "error";
        if (!allowed(context)) return "off";
        JSONObject last = pending.optJSONObject(count - 1);
        boolean spanish = Locale.getDefault().getLanguage().equals("es");
        String title;
        String body;
        Intent open = new Intent(context, MainActivity.class)
                .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int[] partner = transferHalves(pending);
        int pairs = 0;
        for (int i = 0; i < count; i += 1) if (partner[i] > i) pairs += 1;
        int movements = count - pairs;
        if (movements == 1 && pairs == 1) {
            // One transfer told by both banks: said as the transfer, and the
            // tap opens it - from the half where the money left.
            JSONObject leaving = pending.optJSONObject(0).optInt("direction") < 0 ? pending.optJSONObject(0) : pending.optJSONObject(1);
            JSONObject arriving = leaving == pending.optJSONObject(0) ? pending.optJSONObject(1) : pending.optJSONObject(0);
            String figure = "\u2060$\u00A0" + shortAmount(leaving.optString("amount"));
            title = (spanish ? "🔁 Transferencia detectada ·\u00A0" : "🔁 Transfer detected ·\u00A0") + figure;
            body = transferLine(context, leaving, arriving, spanish);
            open.putExtra(EXTRA_OPEN, leaving.toString());
        } else if (count == 1) {
            int direction = last.optInt("direction");
            String what = spanish
                    ? (direction < 0 ? "💸 Gasto detectado" : direction > 0 ? "💰 Ingreso detectado" : "🔔 Movimiento detectado")
                    : (direction < 0 ? "💸 Spending detected" : direction > 0 ? "💰 Income detected" : "🔔 Movement detected");
            String sign = direction < 0 ? "−" : direction > 0 ? "+" : "";
            // Non-breaking spaces and a word joiner: the figure never wraps
            // away from its sign (a phone broke "−" from "$ 11.229").
            // The three actions are one word each: Android cuts a long one
            // with "…" ("No es movimie…", 2026-10-17).
            title = what + " ·\u00A0" + sign + "\u2060$\u00A0" + shortAmount(last.optString("amount"));
            // An SMS's sender is a short code that says nothing; the bank signs
            // its own words. An app's notice keeps the app's name in front.
            boolean sms = last.optString("source").startsWith(SmsInbox.PACKAGE + "|");
            body = sms ? last.optString("text") : last.optString("name") + ": " + last.optString("text");
            open.putExtra(EXTRA_OPEN, last.toString());
        } else {
            // A transfer told by both banks counts once, as "⇄ $ X".
            title = spanish ? "📥 " + movements + " movimientos detectados" : "📥 " + movements + " movements detected";
            StringBuilder list = new StringBuilder();
            for (int i = 0; i < count; i += 1) {
                JSONObject one = pending.optJSONObject(i);
                if (one == null) continue;
                if (partner[i] >= 0 && partner[i] < i) continue;
                if (list.length() > 0) list.append(" · ");
                int direction = one.optInt("direction");
                String sign = partner[i] >= 0 ? "⇄\u00A0" : direction > 0 ? "+" : direction < 0 ? "−" : "";
                list.append(sign).append("$\u00A0").append(shortAmount(one.optString("amount")));
            }
            body = list.toString();
            open.putExtra(EXTRA_OPEN, "review");
        }
        String hint = spanish ? "¿Lo guardamos? Revísalo antes, no se guarda solo." : "Save it? Check it first - nothing is saved by itself.";
        // The first message of a bank found by itself says so, once, and
        // offers the way out (mockup 57a).
        boolean firstOfBank = count == 1 && last.optBoolean("found");
        if (firstOfBank) {
            String bank = last.optString("name");
            hint = spanish
                    ? "Es la primera vez que " + bank + " te avisa de dinero. Desde ahora Finance lee sus avisos de compras y pagos. Si no es tu banco, toca «No es mi banco»."
                    : "This is the first time " + bank + " tells you about money. From now on Finance reads its purchase and payment messages. If it is not your bank, tap \"Not my bank\".";
        }

        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent tap = PendingIntent.getActivity(context, ID, open, flags);
        Intent dismiss = new Intent(context, MovementAlertReceiver.class).setAction(ACTION_DISMISS);
        PendingIntent drop = PendingIntent.getBroadcast(context, ID, dismiss, flags);
        Intent wait = new Intent(context, MovementAlertReceiver.class).setAction(ACTION_LATER);
        PendingIntent later = PendingIntent.getBroadcast(context, ID + 1, wait, flags);
        Intent notMovement = new Intent(context, MovementAlertReceiver.class).setAction(ACTION_NOT_MOVEMENT);
        PendingIntent notOne = PendingIntent.getBroadcast(context, ID + 2, notMovement, flags);
        Intent notBank = new Intent(context, MovementAlertReceiver.class).setAction(ACTION_NOT_BANK);
        PendingIntent notMine = PendingIntent.getBroadcast(context, ID + 3, notBank, flags);

        NotificationCompat.Builder built = new NotificationCompat.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_movement)
                .setColor(ACCENT)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(expanded(body, hint)))
                .setContentIntent(tap)
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .addAction(0, spanish ? "Revisar" : "Review", tap)
                .addAction(0, spanish ? "Más tarde" : "Later", later)
                .addAction(0, firstOfBank ? (spanish ? "No es mi banco" : "Not my bank")
                                : spanish ? (count == 1 ? "Ignorar" : "Descartar") : (count == 1 ? "Ignore" : "Dismiss"),
                        firstOfBank ? notMine : count == 1 ? notOne : drop);
        Bitmap logo = logoOf(context);
        if (logo != null) built.setLargeIcon(logo);
        try {
            NotificationManagerCompat.from(context).notify(ID, built.build());
            return "shown";
        } catch (SecurityException notAllowed) {
            // The person turned this app's notifications off: proposals still wait in the app.
            return "off";
        }
    }

    /**
     * Where a transfer went, by account (Jose, 2026-10-28: "Salió de Rappi y
     * llegó a 87047" said nothing - nobody knows a short code). The account
     * the person tied each source to, handed over by the app with what it
     * taught; else an app's own name; never an SMS sender. With neither end
     * known, it says so in words.
     */
    private static String transferLine(Context context, JSONObject leaving, JSONObject arriving, boolean spanish) {
        String from = placeOf(context, leaving);
        String to = placeOf(context, arriving);
        if (from != null && to != null) return spanish ? "De " + from + " a " + to : "From " + from + " to " + to;
        if (from != null) return spanish ? "De " + from + " a otra de tus cuentas" : "From " + from + " to another of your accounts";
        if (to != null) return spanish ? "A " + to + " desde otra de tus cuentas" : "To " + to + " from another of your accounts";
        return spanish ? "Entre dos de tus cuentas" : "Between two of your accounts";
    }

    /** A source's account name, else its app's name; null for an SMS sender nobody tied to an account. */
    private static String placeOf(Context context, JSONObject message) {
        String source = message.optString("source");
        try {
            JSONObject names = new JSONObject(prefs(context).getString(QUIET, "{}")).optJSONObject("names");
            String account = names == null ? "" : names.optString(source, "");
            if (!account.isEmpty()) return account;
        } catch (Exception broken) {
            // Nothing handed over yet: the app's name or words.
        }
        if (source.startsWith(SmsInbox.PACKAGE + "|")) return null;
        String name = message.optString("name", "").trim();
        // A sender caught through the messaging app's notice is a short code too.
        return name.isEmpty() || name.matches("[\\d\\s+().-]+") ? null : name;
    }

    /** Two banks telling one transfer: the same money, out of one and into another, within two hours. */
    private static final long PAIR_WINDOW = 2L * 60 * 60 * 1000;

    /**
     * For each waiting message, the index of the other half of its transfer,
     * or -1. Kept in step with `transferPairs` (core/proposals/matching.ts) with PAIR_WINDOW in proposals.repository.ts: the
     * same amount, opposite directions, different sources, close in time;
     * each message is one half of at most one transfer.
     */
    private static int[] transferHalves(JSONArray pending) {
        int count = pending.length();
        int[] partner = new int[count];
        java.util.Arrays.fill(partner, -1);
        for (int i = 0; i < count; i += 1) {
            JSONObject one = pending.optJSONObject(i);
            if (one == null || partner[i] >= 0 || one.optInt("direction") == 0) continue;
            for (int j = i + 1; j < count; j += 1) {
                JSONObject two = pending.optJSONObject(j);
                if (two == null || partner[j] >= 0) continue;
                if (two.optInt("direction") != -one.optInt("direction")) continue;
                if (!moneyOf(one).equals(moneyOf(two))) continue;
                if (one.optString("source").equals(two.optString("source"))) continue;
                if (Math.abs(one.optLong("at") - two.optLong("at")) > PAIR_WINDOW) continue;
                partner[i] = j;
                partner[j] = i;
                break;
            }
        }
        return partner;
    }

    private static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return;
        if (manager.getNotificationChannel(OLD_CHANNEL) != null) manager.deleteNotificationChannel(OLD_CHANNEL);
        if (manager.getNotificationChannel(CHANNEL) != null) return;
        boolean spanish = Locale.getDefault().getLanguage().equals("es");
        NotificationChannel channel = new NotificationChannel(CHANNEL,
                spanish ? "Movimientos detectados" : "Detected movements", NotificationManager.IMPORTANCE_HIGH);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        channel.enableVibration(true);
        channel.setDescription(spanish
                ? "Cuando un banco avisa de un movimiento, para revisarlo y guardarlo"
                : "When a bank reports a movement, to review and save it");
        manager.createNotificationChannel(channel);
    }

    /**
     * What the bank said in italics, then - apart, in bold - what the app
     * asks (Jose, 2026-10-08: the question read as part of the bank's words).
     */
    private static CharSequence expanded(String said, String question) {
        SpannableStringBuilder text = new SpannableStringBuilder();
        text.append(said);
        text.setSpan(new StyleSpan(Typeface.ITALIC), 0, text.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        text.append("\n\n");
        int from = text.length();
        text.append(question);
        text.setSpan(new StyleSpan(Typeface.BOLD), from, text.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        return text;
    }

    /**
     * An amount as written, in cents: the last "," or "." followed by one or
     * two digits starts the cents ("10.000,5", "10,000.00"); anything else is
     * a whole figure with its thousands grouped ("10.000", "1,234,567").
     */
    static long centsOf(String amount) {
        String text = amount == null ? "" : amount.replaceAll("[^0-9.,]", "");
        java.util.regex.Matcher cents = Pattern.compile("[.,](\\d{1,2})$").matcher(text);
        String whole = text;
        String part = "00";
        if (cents.find()) {
            whole = text.substring(0, cents.start());
            part = cents.group(1).length() == 1 ? cents.group(1) + "0" : cents.group(1);
        }
        String digits = whole.replaceAll("\\D", "");
        if (digits.isEmpty()) digits = "0";
        try {
            return Long.parseLong(digits) * 100 + Long.parseLong(part);
        } catch (NumberFormatException tooLong) {
            return -1;
        }
    }

    /** A kept message's money in cents; an older one carries only its raw digits. */
    private static String moneyOf(JSONObject one) {
        String amount = one.optString("amount", "");
        if (!amount.isEmpty()) return String.valueOf(centsOf(amount));
        return one.optString("digits");
    }

    /** "1.234.567,00" -> "1.234.567": cents of zero say nothing in a title. */
    private static String shortAmount(String amount) {
        return amount.replaceAll("[.,]00$", "");
    }

    /** The app's own icon, drawn for the notice's picture. */
    private static Bitmap logoOf(Context context) {
        try {
            Drawable icon = context.getPackageManager().getApplicationIcon(context.getPackageName());
            int size = 192;
            Bitmap bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(bitmap);
            icon.setBounds(0, 0, size, size);
            icon.draw(canvas);
            return bitmap;
        } catch (Exception none) {
            return null;
        }
    }

    /** "Más tarde": the notice goes; the movement is proposed when the app opens. */
    static void later(Context context) {
        prefs(context).edit().putString(PENDING, "[]").apply();
        NotificationManagerCompat.from(context).cancel(ID);
    }

    /** "Descartar": what was waiting is never proposed, and the notice goes. */
    static void dismissAll(Context context) {
        JSONArray pending = array(context, PENDING);
        JSONArray dismissed = array(context, DISMISSED);
        for (int i = 0; i < pending.length(); i += 1) dismissed.put(pending.opt(i));
        while (dismissed.length() > 200) dismissed.remove(0);
        prefs(context).edit().putString(DISMISSED, dismissed.toString()).putString(PENDING, "[]").apply();
        NotificationManagerCompat.from(context).cancel(ID);
    }

    /**
     * "No es movimiento": what was waiting is kept for the app to learn its
     * shape when it opens (it is then never offered, nor rings again), and
     * the notice goes.
     */
    static void notMovement(Context context) {
        JSONArray pending = array(context, PENDING);
        JSONArray marked = array(context, NOT_MOVEMENT);
        for (int i = 0; i < pending.length(); i += 1) marked.put(pending.opt(i));
        while (marked.length() > 200) marked.remove(0);
        prefs(context).edit().putString(NOT_MOVEMENT, marked.toString()).putString(PENDING, "[]").apply();
        NotificationManagerCompat.from(context).cancel(ID);
    }

    /**
     * "No es mi banco": the source found by itself is put away for good -
     * nothing of it is read again, nor found again - and its message is
     * never proposed.
     */
    static void notBank(Context context) {
        JSONArray pending = array(context, PENDING);
        for (int i = 0; i < pending.length(); i += 1) {
            JSONObject one = pending.optJSONObject(i);
            if (one != null && one.optBoolean("found")) putAway(context, one.optString("source"));
        }
        dismissAll(context);
    }

    /** Hides one source, whatever kind it is: an app, a sender inside one, an SMS sender. */
    static void putAway(Context context, String source) {
        if (source == null || source.isEmpty()) return;
        int bar = source.indexOf('|');
        if (bar < 0) {
            NotificationStore.hide(context, source, true);
            return;
        }
        String pkg = source.substring(0, bar);
        String sender = source.substring(bar + 1);
        if (SmsInbox.PACKAGE.equals(pkg)) SmsInbox.hide(context, sender, true);
        else NotificationStore.hideSender(context, pkg, sender, true);
    }

    /** The messages marked "No es movimiento", handed to the app once. */
    static JSONArray takeNotMovements(Context context) {
        JSONArray marked = array(context, NOT_MOVEMENT);
        prefs(context).edit().putString(NOT_MOVEMENT, "[]").commit();
        return marked;
    }

    /** The app opened: what was waiting is now in "Por revisar", so the notice goes. */
    static void clear(Context context) {
        prefs(context).edit().putString(PENDING, "[]").apply();
        NotificationManagerCompat.from(context).cancel(ID);
    }

    /** What the person dismissed from the notice, for the app to never propose. */
    static JSONArray dismissed(Context context) {
        return array(context, DISMISSED);
    }
}
