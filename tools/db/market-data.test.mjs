/**
 * The IPC and the DTF the phone fetches from the Banco de la Republica, and
 * how the tax simulator reads them (Jose, 2026-12-09: "no puedo estar
 * mandando actualizaciones todos los días para poner valores").
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { dtfDue, ipcDue, parseDtf } from '../../src/app/core/inflation/ipc-client.ts';
import { depositRateFor, inflationaryFor } from '../../src/app/core/tax/defaults.ts';

const friday = (y, m, d) => Date.UTC(y, m - 1, d, 5);

test('the DTF answer is read into weeks dated by their Friday, and a broken one is an error', () => {
  const weeks = parseDtf({ SERIES: [
    { id: 67, data: [[friday(2026, 12, 4), 11.35]] },
    { id: 65, data: [[friday(2026, 12, 4), 10.7], [friday(2026, 11, 27), 10.73], [friday(2026, 12, 11), 10.76], [friday(2026, 12, 18), 0]] },
  ] });
  assert.deepEqual(weeks, [
    { date: '2026-11-27', ratePct: 10.73 },
    { date: '2026-12-04', ratePct: 10.7 },
    { date: '2026-12-11', ratePct: 10.76 },
  ], 'oldest first, the CDT series and a zero left out');
  assert.throws(() => parseDtf({ SERIES: [{ id: 67, data: [] }] }));
  assert.throws(() => parseDtf(''));
});

test('the week in force runs from the Monday before its Friday', () => {
  const weeks = [
    { date: '2026-11-27', ratePct: 10.73 },
    { date: '2026-12-04', ratePct: 10.7 },
    { date: '2026-12-11', ratePct: 10.76 },
  ];
  // 3 December is inside 30 Nov - 6 Dec: the 10,70% of the press.
  const third = depositRateFor(2026, new Date(2026, 11, 3), weeks);
  assert.equal(third.ratePct, 10.7);
  assert.equal(third.source, 'DTF 10,70% (BanRep, 30 nov al 6 dic 2026)');
  assert.equal(third.sourceEn, 'DTF 10.70% (BanRep, 30 Nov to 6 Dec 2026)');
  // 9 December: the week of the 11th, already published.
  assert.equal(depositRateFor(2026, new Date(2026, 11, 9), weeks).ratePct, 10.76);
  // Nothing fetched: what the app shipped with.
  assert.equal(depositRateFor(2026, new Date(2026, 11, 9), []).ratePct, 10.70);
  // The estimate moves with it.
  const months = [{ month: '2025-11', index_scaled: 15187 }, { month: '2026-11', index_scaled: 16191 }];
  assert.equal(inflationaryFor(2026, new Date(2026, 11, 9), months, weeks).value, Math.round((6.61 / 10.76) * 1_000_000));
});

test('the phone asks only while something newer may exist', () => {
  assert.equal(ipcDue('2026-08', '2026-12-09'), true);
  assert.equal(ipcDue('2026-11', '2026-12-09'), false, 'November is the newest there can be');
  assert.equal(ipcDue('2026-10', '2026-12-03'), true, 'November may come out any day: ask once a day until it does');
  assert.equal(ipcDue('2026-10', '2026-11-20'), false, 'October is the newest there can be in November');
  assert.equal(dtfDue('', '2026-12-09'), true);
  assert.equal(dtfDue('2026-12-11', '2026-12-09'), false, 'the next week is already on record');
  assert.equal(dtfDue('2026-12-11', '2026-12-12'), true);
});

test('Android trusts the intermediate the Banco de la Republica does not send, for that host only', () => {
  const root = new URL('../../android/app/src/main/', import.meta.url);
  const manifest = readFileSync(new URL('AndroidManifest.xml', root), 'utf8');
  assert.match(manifest, /android:networkSecurityConfig="@xml\/network_security_config"/);
  const config = readFileSync(new URL('res/xml/network_security_config.xml', root), 'utf8');
  assert.match(config, /<domain includeSubdomains="false">suameca\.banrep\.gov\.co<\/domain>/);
  assert.match(config, /<certificates src="system" \/>/);
  assert.match(config, /@raw\/geotrust_ev_rsa_ca_g2/);
  assert.doesNotMatch(config, /<base-config/, 'every other host keeps Android\'s defaults');
  const pem = readFileSync(new URL('res/raw/geotrust_ev_rsa_ca_g2.pem', root), 'utf8');
  assert.match(pem, /^-----BEGIN CERTIFICATE-----/);
});
