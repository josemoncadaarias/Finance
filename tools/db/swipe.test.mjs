// When a finger throws a notice away: the saved banner and the toast.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { thrown, cancelledFarEnough } from '../../src/app/core/ui/swipe.ts';

test('far enough aside or up throws it away', () => {
  assert.equal(thrown(-71, 0, 1000), true);
  assert.equal(thrown(71, 0, 1000), true);
  assert.equal(thrown(0, -31, 1000), true);
  assert.equal(thrown(-60, 0, 1000), false, 'a slow 60px is not enough');
  assert.equal(thrown(0, 40, 1000), false, 'the banner is not swiped down');
  assert.equal(thrown(0, 40, 1000, true), true, 'the toast is');
});

test('a quick short flick counts, a tiny one does not', () => {
  assert.equal(thrown(-40, 0, 60), true);
  assert.equal(thrown(-20, 0, 10), false, 'under 25px is a tap that slipped');
  assert.equal(thrown(-40, 0, 400), false, 'slow');
  assert.equal(thrown(0, 30, 40), false, 'down is no flick for the banner');
  assert.equal(thrown(0, -28, 30), true);
});

test('a touch Android takes away mid-swipe still throws it past 50px', () => {
  assert.equal(cancelledFarEnough(-55, 0), true);
  assert.equal(cancelledFarEnough(-40, 0), false);
  assert.equal(cancelledFarEnough(0, 35), false);
  assert.equal(cancelledFarEnough(0, 35, true), true);
});
