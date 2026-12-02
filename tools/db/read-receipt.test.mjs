// A photo of a receipt, read as the phone's text recognition hands it over
// (Jose, 2026-10-22). Every shop, figure and line here is INVENTED.
//
//   node --import ./tools/db/register-ts.mjs --test tools/db/read-receipt.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';

import { amountsIn, readReceipt, readReceiptPhoto, receiptGmf } from '../../src/app/core/receipts/read-receipt.ts';
import { itemsOfPage, itemsOfPages } from '../../src/app/core/statements/ocr-items.ts';

const TODAY = '2026-10-22';
/** A receipt as rows of [left text, right text], laid out as a photo would be. */
function photo(rows) {
  const lines = [];
  rows.forEach(([left, right], i) => {
    const top = 40 + i * 42 + (i % 3) * 3;
    if (left) lines.push({ text: left, left: 20, top, right: 400, bottom: top + 28 });
    if (right) lines.push({ text: right, left: 520, top: top + 2, right: 700, bottom: top + 30 });
  });
  return itemsOfPage({ width: 720, height: 40 + rows.length * 42, lines }, 1);
}

test('amounts in a line, not dates nor hours', () => {
  assert.deepEqual(amountsIn('TOTAL A PAGAR $ 45.900'), [4590000]);
  assert.deepEqual(amountsIn('Fecha 12/10/2026 10:45'), []);
  assert.deepEqual(amountsIn('2 x 3.500 7.000,00'), [350000, 700000]);
});

test('a shop receipt: the total to pay, its day and its name', () => {
  const r = readReceipt(photo([
    ['SUPERMERCADO LA ESQUINA', ''],
    ['NIT 900.123.456-7', ''],
    ['Calle 10 # 20-30 Tel 6041234567', ''],
    ['Factura POS No. 12345', ''],
    ['Fecha: 18/10/2026 Hora: 17:32', ''],
    ['ARROZ 1KG', '4.500'],
    ['LECHE ENTERA', '3.900'],
    ['SUBTOTAL', '7.479'],
    ['IVA 19%', '921'],
    ['TOTAL A PAGAR', '$ 8.400'],
    ['EFECTIVO', '10.000'],
    ['CAMBIO', '1.600'],
  ]), TODAY);
  assert.equal(r.totalMinor, 840000);
  assert.equal(r.totalSure, true);
  assert.equal(r.onDate, '2026-10-18');
  assert.equal(r.shop, 'Supermercado La Esquina');
});

test('the amount on the line under TOTAL, and a date written with the month', () => {
  const r = readReceipt(photo([
    ['Café del Parque', ''],
    ['15 OCT 2026', ''],
    ['Capuchino', '9.000'],
    ['Croissant', '7.500'],
    ['TOTAL', ''],
    ['', '16.500'],
  ]), TODAY);
  assert.equal(r.totalMinor, 1650000);
  assert.equal(r.onDate, '2026-10-15');
  assert.equal(r.shop, 'Café del Parque');
});

test('a total stated twice: the one that says what is paid wins', () => {
  const r = readReceipt(photo([
    ['RESTAURANTE EL FOGÓN', ''],
    ['TOTAL', '52.000'],
    ['Propina voluntaria', '5.200'],
    ['TOTAL A PAGAR', '57.200'],
    ['Total ítems', '3'],
  ]), TODAY);
  assert.equal(r.totalMinor, 5720000);
});

test('no line says total: the largest amount, said to be unsure', () => {
  const r = readReceipt(photo([
    ['Ferretería Norte', ''],
    ['Tornillos', '2.000'],
    ['Pintura', '35.000'],
    ['Cambio', '63.000'],
  ]), TODAY);
  assert.equal(r.totalMinor, 3500000);
  assert.equal(r.totalSure, false);
});

test('a date in the future or two years old is not the receipt\'s', () => {
  const r = readReceipt(photo([
    ['Tienda Azul', ''],
    ['Válido hasta 31/12/2027', ''],
    ['Resolución desde 01/01/2020', ''],
    ['TOTAL', '10.000'],
  ]), TODAY);
  assert.equal(r.onDate, null);
});

test('nothing readable gives nothing', () => {
  const r = readReceipt([], TODAY);
  assert.deepEqual(r, { totalMinor: null, totalSure: false, totalFrom: null, onDate: null, shop: null });
});

/**
 * A long supermarket receipt photographed at an angle: the figures of the
 * summary sit lower than their words, each beside the next word down (Jose,
 * 2026-10-22: "VALOR TOTAL" read the saving printed above it). Invented.
 */
function tilted(itemsRows, summary, after, slide) {
  return itemsOfPage(tiltedPage(itemsRows, summary, after, slide), 1);
}

function tiltedPage(itemsRows, summary, after, slide) {
  const lines = [];
  let top = 40;
  for (const [left, right] of itemsRows) {
    if (left) lines.push({ text: left, left: 20, top, right: 400, bottom: top + 28 });
    if (right) lines.push({ text: right, left: 520, top, right: 700, bottom: top + 28 });
    top += 42;
  }
  for (const [left, right] of summary) {
    lines.push({ text: left, left: 20, top, right: 300, bottom: top + 28 });
    if (right) lines.push({ text: right, left: 520, top: top + slide, right: 700, bottom: top + slide + 28 });
    top += 42;
  }
  for (const left of after) {
    lines.push({ text: left, left: 20, top, right: 400, bottom: top + 28 });
    top += 42;
  }
  return { width: 720, height: top + 40, lines };
}

const ITEMS = [
  ['MERCADO LAS PALMAS SEDE NORTE', ''],
  ['FACTURA ELECTRONICA DE VENTA', ''],
  ['2026-10-19 18:06:53', ''],
  ['1 1/u x 40.500 V.Ahorro 4.050', ''],
  ['1605752 Crema Manos', '36.450'],
  ['2 1/u x 30.000 V.Ahorro 8.000', ''],
  ['3534007 Jabon Barra', '22.000A'],
  ['3401545 Galletas', '9.950A'],
  ['6261 IMPUESTO BOLSA P', '66'],
  ['Total Item :4', ''],
];
const SUMMARY_ROWS = [
  ['SUBTOTAL', '80.516'],
  ['DESCUENTO', '10.513'],
  ['AHORRO', '12.050'],
  ['VALOR TOTAL', '68.466'],
];

test('a tilted photo: the figures slid a row down still go with their words', () => {
  const r = readReceipt(tilted(ITEMS, SUMMARY_ROWS, ['FORMA PAGO CONTADO', 'TARJETA DEBITO'], 30), TODAY);
  assert.equal(r.totalMinor, 6846600);
  assert.equal(r.totalSure, true);
  assert.equal(r.onDate, '2026-10-19');
  assert.equal(r.shop, 'Mercado Las Palmas Sede Norte');
});

test('a tilted photo the other way: the figures slid a row up', () => {
  const r = readReceipt(tilted(ITEMS, SUMMARY_ROWS, ['FORMA PAGO CONTADO', 'TARJETA DEBITO'], -30), TODAY);
  assert.equal(r.totalMinor, 6846600);
});

test('the same receipt held level reads the same total', () => {
  const r = readReceipt(tilted(ITEMS, SUMMARY_ROWS, ['FORMA PAGO CONTADO', 'TARJETA DEBITO'], 0), TODAY);
  assert.equal(r.totalMinor, 6846600);
});

test('a pen stroke read as a figure, the column slid and a saving misread', () => {
  // The signature over the summary reads as a "4" beside SUBTOTAL, every
  // figure sits a row low, and 12.050 came out 13.060, so nothing adds up.
  const r = readReceipt(tilted(ITEMS, [
    ['SUBTOTAL 4', ''],
    ['DESCUENTO', '80.516'],
    ['AHORRO', '10.513'],
    ['VALOR TOTAL', '13.060'],
  ], ['FORMA PAGO CONTADO 68.466', 'TARJETA DEBITO', 'DISCRIMINACION TARIFAS IMPUESTOS',
    'TARIFA COMPRA BASE IMPUESTO', 'A-IVA=19% 57.475 48.298 9.177', 'RES. DIAN 18764094333946'], 0), TODAY);
  assert.equal(r.totalMinor, 6846600);
  assert.equal(r.totalSure, true);
});

test('cash handed over and change never pass for the total', () => {
  const r = readReceipt(tilted([['PANADERIA SOL', '']], [['SUBTOTAL', '12.605'], ['IVA', '2.395'], ['TOTAL', '15.000'], ['EFECTIVO', '20.000'], ['CAMBIO', '5.000']], [], 30), TODAY);
  assert.equal(r.totalMinor, 1500000);
});

// A photographed supermarket receipt as the phone's reader handed it back,
// lines and boxes as they came (shop, person and ID numbers removed): every
// figure of the summary slid a row down, the saving misread (15.050 as
// 16.060), the discount too, and a tax table printed under the total.
const PHOTO_READ = [{"width": 555, "height": 1504, "lines": [{"text": "TIENDA SOL SEDE NORTE", "left": 40, "top": 44, "right": 372, "bottom": 70}, {"text": "2026-09-26 20:06:53", "left": 32, "top": 350, "right": 518, "bottom": 390}, {"text": "PLU", "left": 34, "top": 459, "right": 69, "bottom": 478}, {"text": "DETALLE", "left": 197, "top": 452, "right": 283, "bottom": 474}, {"text": "6261", "left": 40, "top": 1012, "right": 82, "bottom": 1033}, {"text": "1 1/u x 50.500 V.Ahorro 5.050", "left": 42, "top": 473, "right": 403, "bottom": 500}, {"text": "1605752 Crema N4 Pratect", "left": 36, "top": 500, "right": 336, "bottom": 520}, {"text": "2 1/u x 40.000 V.Ahorro 10.000", "left": 35, "top": 522, "right": 418, "bottom": 543}, {"text": "3534007 Bandas Cera Depi", "left": 35, "top": 546, "right": 334, "bottom": 566}, {"text": "3 1/u x 9.950 V.Ahorro 0", "left": 35, "top": 569, "right": 334, "bottom": 587}, {"text": "3401545 Galleta Taco X 3", "left": 36, "top": 591, "right": 336, "bottom": 609}, {"text": "4 1/u x 9.900 V.Ahorro 0", "left": 36, "top": 613, "right": 336, "bottom": 632}, {"text": "3583516 Galleta Con Dulc", "left": 35, "top": 631, "right": 334, "bottom": 655}, {"text": "5 1/u x 8.090 V.Ahorro 0", "left": 35, "top": 654, "right": 333, "bottom": 677}, {"text": "1664589 COMPOTA ORG-NICA", "left": 37, "top": 676, "right": 334, "bottom": 699}, {"text": "6 1/u x 7.730 V.Ahorro 0", "left": 36, "top": 697, "right": 333, "bottom": 722}, {"text": "842060 COMPOTA ORGNICA", "left": 36, "top": 719, "right": 334, "bottom": 743}, {"text": "7 1/u x 4.980 V.Ahorro 0", "left": 36, "top": 739, "right": 332, "bottom": 765}, {"text": "3521527 Compota S/J Mang", "left": 37, "top": 760, "right": 334, "bottom": 787}, {"text": "8 1/u x 4.270 V.Ahorro 0", "left": 37, "top": 783, "right": 332, "bottom": 807}, {"text": "3554088 Compota Pera 100", "left": 37, "top": 803, "right": 331, "bottom": 830}, {"text": "9 1/u x 4.120 V.Ahorro 0", "left": 37, "top": 823, "right": 333, "bottom": 852}, {"text": "1740499 YOGURT SIN DULCE", "left": 38, "top": 845, "right": 333, "bottom": 872}, {"text": "10 1/u x 4.120 V.Ahorro 0", "left": 38, "top": 865, "right": 346, "bottom": 895}, {"text": "1740499 YOGURT SIN DULCE", "left": 39, "top": 886, "right": 333, "bottom": 915}, {"text": "11 1/u x 4.120 V.Ahorro 0", "left": 38, "top": 907, "right": 346, "bottom": 937}, {"text": "1740499 YOGURT SIN DULCE", "left": 39, "top": 929, "right": 333, "bottom": 956}, {"text": "12 1/u x 195 V.Ahorro 0", "left": 39, "top": 948, "right": 320, "bottom": 979}, {"text": "3883911 BOLSA PL4STICA P", "left": 44, "top": 969, "right": 332, "bottom": 1000}, {"text": "13 1/u x 55", "left": 39, "top": 991, "right": 170, "bottom": 1013}, {"text": "IMPUEOhorro O", "left": 136, "top": 992, "right": 306, "bottom": 1035}, {"text": "Total Item i13", "left": 40, "top": 1031, "right": 206, "bottom": 1057}, {"text": "BOLSA P", "left": 248, "top": 1019, "right": 331, "bottom": 1039}, {"text": "SUBTOTAL", "left": 39, "top": 1090, "right": 133, "bottom": 1114}, {"text": "DESCUENTO", "left": 40, "top": 1112, "right": 146, "bottom": 1135}, {"text": "AHORRO", "left": 40, "top": 1133, "right": 108, "bottom": 1153}, {"text": "VALOR TOTAL", "left": 40, "top": 1150, "right": 167, "bottom": 1178}, {"text": "FORMA PAGO /CONTADO", "left": 39, "top": 1170, "right": 269, "bottom": 1204}, {"text": "TARJETA DEBITO", "left": 41, "top": 1193, "right": 206, "bottom": 1220}, {"text": "DISCRIMINACION", "left": 42, "top": 1271, "right": 207, "bottom": 1297}, {"text": "PRECIO", "left": 410, "top": 450, "right": 490, "bottom": 471}, {"text": "45.450", "left": 423, "top": 495, "right": 498, "bottom": 516}, {"text": "30.000A", "left": 422, "top": 544, "right": 515, "bottom": 563}, {"text": "9.950A", "left": 435, "top": 591, "right": 513, "bottom": 609}, {"text": "9.900A", "left": 433, "top": 638, "right": 510, "bottom": 656}, {"text": "8.090A", "left": 432, "top": 683, "right": 510, "bottom": 702}, {"text": "7.730A", "left": 432, "top": 728, "right": 508, "bottom": 747}, {"text": "4.980A", "left": 430, "top": 770, "right": 505, "bottom": 791}, {"text": "4.270A", "left": 430, "top": 816, "right": 506, "bottom": 835}, {"text": "4.120A", "left": 429, "top": 860, "right": 505, "bottom": 878}, {"text": "4.120A", "left": 428, "top": 902, "right": 504, "bottom": 921}, {"text": "4.120A", "left": 428, "top": 945, "right": 502, "bottom": 962}, {"text": "THRIFA COMPRA BASE.NPUESTOS", "left": 43, "top": 1287, "right": 432, "bottom": 1319}, {"text": "A-IVA19% 87.476 73.608 13.967", "left": 41, "top": 1308, "right": 401, "bottom": 1348}, {"text": "196A", "left": 454, "top": 986, "right": 501, "bottom": 1004}, {"text": "56", "left": 464, "top": 1027, "right": 486, "bottom": 1044}, {"text": "148.030", "left": 399, "top": 1102, "right": 483, "bottom": 1127}, {"text": "13.463", "left": 412, "top": 1126, "right": 483, "bottom": 1144}, {"text": "16.060", "left": 412, "top": 1146, "right": 483, "bottom": 1168}, {"text": "132.980", "left": 399, "top": 1165, "right": 482, "bottom": 1187}, {"text": "RES. DIAN# 18764094333946 VIQ 24 MEStS", "left": 41, "top": 1349, "right": 488, "bottom": 1388}]}];

test('a real reading: the total is the one under the slid column, not the saving', () => {
  const r = readReceipt(itemsOfPages(PHOTO_READ), TODAY);
  assert.equal(r.totalMinor, 13298000);
  assert.equal(r.onDate, '2026-09-26');
});

test('two words joined on one row by another phone still count as two', () => {
  // Another phone (Chrome 155 WebView) joined DESCUENTO and AHORRO on one row,
  // with the column of figures slid a row: the total is still the one to pay.
  const r = readReceipt(photo([
    ['SUBTOTAL', '148.030'],
    ['DESCUENTO AHORRO', '13.463'],
    ['VALOR TOTAL', '16.060'],
    ['FORMA PAGO /CONTADO', '132.980'],
    ['TARJETA DEBITO', null],
  ]), TODAY);
  assert.equal(r.totalMinor, 13298000);
});

test('a total with its tax on one row stays one word', () => {
  const r = readReceipt(photo([
    ['SUBTOTAL', '10.000'],
    ['TOTAL IVA', '1.900'],
    ['TOTAL A PAGAR', '11.900'],
  ]), TODAY);
  assert.equal(r.totalMinor, 1190000);
});

/**
 * Every phone, as far as a test can stand in for one: each box a reader hands
 * back taller or shorter by a few pixels, which moves the usual height and so
 * which pieces would share a row. The photo's reading must not move with it.
 */
function onEveryPhone(page, expected) {
  for (let grow = -8; grow <= 14; grow++) {
    const lines = page.lines.map(l => ({ ...l, top: l.top - Math.floor(grow / 2), bottom: l.bottom + Math.ceil(grow / 2) }));
    const r = readReceiptPhoto([{ ...page, lines }], TODAY);
    assert.equal(r.totalMinor, expected, `boxes ${grow} px taller`);
  }
}

test('the real reading gives the same total on every phone', () => {
  onEveryPhone(PHOTO_READ[0], 13298000);
});

test('the invented receipts give the same total on every phone', () => {
  const after = ['FORMA PAGO CONTADO', 'TARJETA DEBITO'];
  for (const slide of [-30, -15, 0, 15, 30]) onEveryPhone(tiltedPage(ITEMS, SUMMARY_ROWS, after, slide), 6846600);
  onEveryPhone(tiltedPage([['PANADERIA SOL', '']], [['SUBTOTAL', '12.605'], ['IVA', '2.395'], ['TOTAL', '15.000'], ['EFECTIVO', '20.000'], ['CAMBIO', '5.000']], [], 30), 1500000);
});

/** A screenshot of a bank app's movement, invented: big charged figure, the balance before and after. */
function screenshot() {
  return {
    width: 1080, height: 2400, lines: [
      { text: '3:12', left: 70, top: 40, right: 140, bottom: 68 },
      { text: 'Cuenta', left: 107, top: 1312, right: 271, bottom: 1349 },
      { text: '20 de oct, 9:05 a.m.', left: 305, top: 157, right: 772, bottom: 206 },
      { text: 'Taxi Rápido', left: 463, top: 681, right: 640, bottom: 713 },
      { text: '-$23.415,50 O', left: 245, top: 754, right: 839, bottom: 843 },
      { text: '+$1.170,78 Cashback', left: 356, top: 879, right: 725, bottom: 920 },
      { text: '$512.300,10 → $488.884,60', left: 106, top: 1381, right: 605, bottom: 1416 },
      { text: 'Monto del movimiento', left: 110, top: 1599, right: 527, bottom: 1631 },
      { text: '$23.322', left: 821, top: 1596, right: 971, bottom: 1635 },
      { text: '4x1.000', left: 107, top: 1749, right: 258, bottom: 1780 },
      { text: '? $93,50', left: 782, top: 1742, right: 971, bottom: 1784 },
    ],
  };
}

test('a screenshot of a bank app: the charged figure, never the balance (Jose, 2026-10-24)', () => {
  const r = readReceiptPhoto([screenshot()], TODAY);
  // The 23.415,50 charged holds the 4x1000 the screen shows apart (2026-12-02).
  assert.equal(r.totalMinor, 2332200);
  assert.equal(r.gmfMinor, 9350);
  assert.equal(r.totalSure, false);
  assert.equal(r.totalFrom, 'prominent');
  // Without the heights, the minus still says it was the money that went out.
  const flat = readReceipt(itemsOfPage(screenshot(), 1), TODAY);
  assert.equal(flat.totalMinor, 2332200);
  assert.equal(flat.gmfMinor, 9350);
  assert.equal(flat.totalFrom, 'charged');
});

test('a minus is a sign, a dash between digits a date', () => {
  assert.deepEqual(amountsIn('-$17.060,97'), [1706097]);
  assert.deepEqual(amountsIn('2026-10-12'), []);
});

test('a day written with its month and no year is this year\'s', () => {
  const r = readReceiptPhoto([screenshot()], TODAY);
  assert.equal(r.onDate, '2026-10-20');
  const later = readReceipt(itemsOfPage({ width: 720, height: 200, lines: [
    { text: 'Tienda Sol', left: 20, top: 20, right: 300, bottom: 48 },
    { text: '28 de dic, 4:10 p.m.', left: 20, top: 70, right: 300, bottom: 98 },
    { text: 'TOTAL 12.000', left: 20, top: 120, right: 300, bottom: 148 },
  ] }, 1), TODAY);
  assert.equal(later.onDate, '2025-12-28');
});

/**
 * A restaurant's electronic invoice, invented, laid out as the phone's reader
 * handed back a real one (Jose, 2026-10-25): the items' tax column read as
 * boxes of their own ("IVA 19 0", misread "IUA", "TVA"), the heading's
 * "Total" apart, a count closing the list, and item codes of five
 * digits that read as amounts, and the summary's tax a bare figure ("INCL
 * 19% IVA = 4504"). The old reading took the discount for the total.
 */
function invoice() {
  const box = (text, left, top, right, bottom) => ({ text, left, top, right, bottom });
  const lines = [
    box('PARRILLA DEL VALLE SAS', 728, 770, 1146, 812),
    box('NIT. 900.111.222-3', 800, 801, 1073, 840),
    box('RESPONSABLE DE IVA', 802, 874, 1084, 913),
    box('Fecha Generacion Factura 2026-10-20 13:05:10', 473, 1047, 1193, 1088),
    box('#DLV: 51234', 831, 1278, 1015, 1321),
    box('Codigo Descripcion UN Cant Precio/u Imp.', 561, 1308, 1221, 1374),
    box('Total', 1279, 1304, 1366, 1351),
    box('48210', 984, 1346, 1070, 1391),
    box('1 61020 Combo Parrilla 94 1', 526, 1356, 912, 1409),
    box('IUA 19 48210', 1142, 1348, 1351, 1393),
    box('2 62330 Gaseosa 94 1', 501, 1394, 926, 1443),
    box('IVA 19 0', 1141, 1387, 1279, 1429),
    box('3 64410 Papas 94 1', 520, 1429, 922, 1478),
    box('IVA 19 0', 1142, 1426, 1279, 1466),
    box('4 65520 Sin Salsa 94 1', 527, 1464, 1028, 1515),
    box('TVA 19 0', 1144, 1468, 1279, 1508),
    box('5 66710 Sin Cebolla 94 1', 527, 1511, 1006, 1548),
    box('IVA 19 0', 1144, 1503, 1279, 1544),
    box('6 67380 Para Llevar 94 1', 530, 1546, 925, 1584),
    box('IVA 19 0', 1149, 1542, 1282, 1588),
    box('Total Linea Detalles: 6', 494, 1691, 851, 1732),
    box('Descuento 24504', 1099, 1736, 1360, 1795),
    box('SUBTOTAL 23706', 1117, 1767, 1359, 1831),
    box('INCL 19% IVA = 4504', 1019, 1800, 1359, 1867),
    box('TOTAL COP 28210', 1101, 1837, 1362, 1904),
    box('FORMA DE PAGO: Contado', 503, 1877, 840, 1918),
  ];
  return { width: 1800, height: 2400, lines };
}

test('an invoice whose items list a tax column reads the total, not the discount', () => {
  onEveryPhone(invoice(), 2821000);
});

test('the shop is named around its tax number, not by a sticker on the photo', () => {
  const box = (text, top, left = 700) => ({ text, left, top, right: left + 14 * text.length, bottom: top + 40 });
  const page = {
    width: 1800, height: 2400, lines: [
      box('Doblar aqui', 40), box('Cliente', 130), box('ATENCION NO ACEPTE', 420),
      box('INVERSIONES AURORA ANDINA SAS', 770), box('NIT. 900.555.123-4', 810),
      box('HAMBURGUESAS AURORA CENTRO', 850), box('RESPONSABLE DE IVA', 890),
      box('Combo 1 1 25000', 1000, 500), box('TOTAL COP 25000', 1100, 1100),
    ],
  };
  assert.equal(readReceiptPhoto([page], TODAY).shop, 'Hamburguesas Aurora Centro');
  // The legal name alone, when nothing under the tax number is a name; its legal form left out.
  const legalOnly = { ...page, lines: page.lines.filter(l => !l.text.startsWith('HAMBURGUESAS')) };
  assert.equal(readReceiptPhoto([legalOnly], TODAY).shop, 'Inversiones Aurora Andina');
  // A small shop printing its own name above the tax number keeps it.
  const small = { ...page, lines: [box('Doblar aqui', 40), box('PANADERIA EL TRIGAL', 300), box('NIT 71.222.333-1', 340), box('TOTAL 8.500', 600)] };
  assert.equal(readReceiptPhoto([small], TODAY).shop, 'Panaderia El Trigal');
});

/**
 * A pharmacy's thermal receipt, invented in the shape of Jose's of 2026-11-10:
 * its name in a logo of two lines with a dotted picture the reader turns into
 * digits, US-style figures ("$50,000"), and "TOTAL." printed plainly. The app
 * said the photo had no total and took the logo's digits for it.
 */
function pharmacy(words = {}) {
  const L = (text, left, top, right, bottom) => ({ text, left, top, right, bottom });
  const total = words.total ?? 'TOTAL.', sub = words.sub ?? 'SUBTOTAL';
  return {
    width: 1500, height: 2000, lines: [
      L('420793159', 600, 350, 760, 470),
      L('Farmacias', 770, 385, 1040, 430), L('Unidas', 780, 440, 965, 470),
      L('DISTRIBUIDORA FARMACEUTICA UNIDAS S.A.S NIT:900111222-3', 470, 480, 1090, 540),
      L('RESOLUCION N.18700000000001 3/10/2027 RANGO:7281 al', 470, 530, 1170, 600),
      L('100000 ACTIVIDAD ECONOMICA DIAN:4773', 470, 560, 980, 615),
      L('CALLE 1 N° 2 - 3', 460, 695, 840, 720),
      L('FACTURA FPO N° 12143', 465, 765, 845, 790), L('FECHA 10-Nov-2026', 940, 765, 1180, 792),
      L('CLIENTE', 465, 815, 580, 840), L('NIT 222222222', 890, 815, 1140, 840),
      L('CODIGO 6280741', 470, 1155, 700, 1178), L('CANTIDAD', 795, 1155, 905, 1175), L('1 IVA 0 %', 990, 1150, 1200, 1175),
      L('MEDICAMENTO 40 MG - CAJA x 28 TAB', 470, 1200, 1000, 1225),
      L('VLR $50,000.00 DCTO 0.00 SBTAL $ 50,000.00', 470, 1250, 1190, 1278),
      L('Cum 19901873-10 Invima 2026M-0008948 Lote', 470, 1300, 1080, 1325),
      L(sub, 470, 1385, 600, 1405), L('$50,000', 820, 1368, 975, 1400),
      L('IVA.', 470, 1430, 525, 1450), L('$0', 948, 1422, 995, 1447),
      L(total, 470, 1478, 555, 1500), L('$50,000', 820, 1468, 972, 1500),
      L('FORMA DE PAGO', 475, 1545, 700, 1570),
      L('2523127104', 470, 1745, 600, 1765),
      L('CAJERO: ANA', 930, 1880, 1190, 1905),
    ],
  };
}

test('a pharmacy receipt: "TOTAL." and US figures, never the logo read as digits (Jose, 2026-11-10)', () => {
  const r = readReceiptPhoto([pharmacy()], '2026-11-10');
  assert.equal(r.totalMinor, 5000000);
  assert.equal(r.totalSure, true);
  assert.equal(r.onDate, '2026-11-10');
  assert.equal(r.shop, 'Farmacias Unidas');
  onEveryPhone(pharmacy(), 5000000);
});

test('"TOTAI." and "SUBT0TAL", misread by the phone, are still the total and the subtotal', () => {
  const r = readReceiptPhoto([pharmacy({ total: 'TOTAI.', sub: 'SUBT0TAL' })], '2026-11-10');
  assert.equal(r.totalMinor, 5000000);
  assert.equal(r.totalSure, true);
});

test('with the words unreadable, the figure printed more than once - never a bare run of digits', () => {
  const r = readReceiptPhoto([pharmacy({ total: 'IOIAL', sub: 'SUBIOIAL' })], '2026-11-10');
  assert.equal(r.totalMinor, 5000000);
  assert.equal(r.totalSure, false);
  assert.equal(r.totalFrom, 'repeated');
});

test('the 4x1000 a receipt shows apart is taken out of the spending (Jose, 2026-12-02)', () => {
  // Named on its line, the figure on the line under it.
  assert.deepEqual(receiptGmf(['Compra $ 80.320', 'GMF', '$ 320'], 8032000), { spentMinor: 8000000, gmfMinor: 32000 });
  // "Gravamen" and the total printed without it: the total already was the spending.
  assert.deepEqual(receiptGmf(['Valor $ 50.000', 'Gravamen movimientos $ 200', 'Total debitado $ 50.200'], 5000000), { spentMinor: 5000000, gmfMinor: 20000 });
  // No word: two figures, one 0.4 % over the other.
  assert.deepEqual(receiptGmf(['-$ 100.400', 'Valor $ 100.000'], 10040000), { spentMinor: 10000000, gmfMinor: 40000 });
  // A figure too big to be the 4x1000 is not taken for it.
  assert.equal(receiptGmf(['4x1000 $ 5.000', 'TOTAL $ 20.000'], 2000000), null);
  // A receipt with nothing of it.
  assert.equal(receiptGmf(['SUBTOTAL $ 7.479', 'IVA $ 921', 'TOTAL $ 8.400'], 840000), null);
  assert.equal(readReceipt(photo([['Panadería Sol', ''], ['TOTAL', '$ 8.400']]), TODAY).gmfMinor ?? null, null);
});
