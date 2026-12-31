/**
 * A share of the total as the chart writes it, before its "%": rounded to a
 * whole number, and "<1" for a share above zero that would round to nothing.
 * "0 %" beside a category that has spending read as nothing spent there (6 of
 * 21 categories in one of Jose's months; review of 2026-12-31).
 */
export function shareLabel(minor: number, total: number): string {
  if (total <= 0 || minor <= 0) return '0';
  const share = minor / total * 100;
  return share < 0.5 ? '<1' : String(Math.round(share));
}
