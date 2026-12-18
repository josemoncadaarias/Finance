// One answer shared by everybody asking about the same data at once
// (performance, 2026-12-10).
//
//   node --import ./tools/db/register-ts.mjs --test tools/db/shared-read.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';

import { SharedRead, SHARED_FOR_MS } from '../../src/app/core/perf/shared-read.ts';

test('the same key at about the same time reads once', async () => {
  let now = 0, reads = 0;
  const shared = new SharedRead(() => now);
  const read = async () => ++reads;
  assert.equal(await shared.get('v1', read), 1);
  now += 100;
  assert.equal(await shared.get('v1', read), 1);
  assert.equal(reads, 1);
});

test('another version, or an answer too old, reads again', async () => {
  let now = 0, reads = 0;
  const shared = new SharedRead(() => now);
  const read = async () => ++reads;
  await shared.get('v1', read);
  assert.equal(await shared.get('v2', read), 2);
  now += SHARED_FOR_MS;
  assert.equal(await shared.get('v2', read), 3);
});

test('a failed read is not kept', async () => {
  const shared = new SharedRead(() => 0);
  await assert.rejects(shared.get('v1', async () => { throw new Error('no'); }));
  assert.equal(await shared.get('v1', async () => 'ok'), 'ok');
});

test('two asking while the first read is under way share it', async () => {
  let reads = 0;
  const shared = new SharedRead(() => 0);
  const read = () => new Promise(resolve => setTimeout(() => resolve(++reads), 10));
  const [a, b] = await Promise.all([shared.get('v1', read), shared.get('v1', read)]);
  assert.deepEqual([a, b, reads], [1, 1, 1]);
});
