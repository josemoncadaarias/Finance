// Every notification channel the app posts to is made at start (2026-12-31).
//   node --import ./tools/db/register-ts.mjs --test tools/db/notification-channels.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CHANNELS, channelOptions, PLUGIN_DEFAULT_CHANNEL } from '../../src/app/core/notifications/channels.ts';
import { SPANISH } from '../../src/app/core/i18n/translations.ts';
import { ENGLISH } from '../../src/app/core/i18n/translations-en.ts';
import { LIMIT_CHANNEL } from '../../src/app/core/limits/limit-notice.ts';

const SERVICES = [
  'src/app/core/reminders/reminders.service.ts',
  'src/app/core/summary/month-summary.service.ts',
  'src/app/core/summary/year-summary.service.ts',
  'src/app/core/cards/card-due.service.ts',
  'src/app/core/stocks/stock-alerts.service.ts',
  'src/app/core/proposals/review-evening.service.ts',
];

test('every channel has its words in both languages and a single id', () => {
  const ids = CHANNELS.map(one => one.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(!ids.includes(PLUGIN_DEFAULT_CHANNEL));
  for (const one of CHANNELS) {
    for (const key of [one.name, one.about]) {
      assert.ok(SPANISH[key], `${key} in Spanish`);
      assert.ok(ENGLISH[key], `${key} in English`);
    }
  }
});

test('every service posts to a channel made at start, with the same settings', () => {
  const ids = new Set(CHANNELS.map(one => one.id));
  assert.ok(ids.has(LIMIT_CHANNEL));
  for (const file of SERVICES) {
    const source = readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
    const id = /const CHANNEL = '([^']+)'/.exec(source)?.[1];
    assert.ok(id && ids.has(id), `${file}: ${id}`);
    assert.match(source, /createChannel\(channelOptions\(CHANNEL,/, `${file} takes the shared settings`);
  }
});

test('the options carry the translated words and the importance', () => {
  const options = channelOptions('limits', key => `<${key}>`);
  assert.deepEqual(options, { id: 'limits', name: '<plans.channel>', description: '<plans.channel.about>', importance: 3, visibility: 0 });
  assert.equal(channelOptions('reminders', key => key).vibration, true);
  assert.throws(() => channelOptions('nope', key => key));
});
