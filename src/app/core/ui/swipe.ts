/**
 * Whether a finger let go of a notice far or fast enough to throw it away:
 * 70px aside or 30px up, or a quick short flick (at least 25px, faster than
 * 0.4 px a millisecond), as on a phone's own notices. `down` also lets a
 * notice that may be swiped down go that way (the toast). Pure, so the saved
 * banner and the toast answer the same and a test holds it.
 */
export function thrown(dx: number, dy: number, ms: number, down = false): boolean {
  if (dy < -30 || (down && dy > 30) || Math.abs(dx) > 70) return true;
  const time = Math.max(1, ms);
  const fast = (d: number) => Math.abs(d) >= 25 && Math.abs(d) / time > 0.4;
  if (Math.abs(dx) > Math.abs(dy)) return fast(dx);
  return (dy < 0 || down) && fast(dy);
}

/**
 * When Android takes the touch away mid-swipe (its back gesture starts at
 * the screen's edges, where a swipe to the left begins), a swipe already
 * this far still throws the notice away.
 */
export function cancelledFarEnough(dx: number, dy: number, down = false): boolean {
  return dy < -30 || (down && dy > 30) || Math.abs(dx) > 50;
}
