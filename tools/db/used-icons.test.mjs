// Only the icons the app's code names are registered at start (the whole
// Ionicons set was ~800 KB of the first file the phone reads). The list is
// generated; this fails when a new icon name was written and the list was not
// generated again:
//
//   node tools/icons/build-used-icons.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

test('the list of icons registered at start is up to date', () => {
  const run = spawnSync(process.execPath, ['tools/icons/build-used-icons.mjs', '--check'], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
});
