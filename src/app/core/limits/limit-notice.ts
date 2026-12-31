/**
 * The words and the tap of a limit's phone notification (plans, part 3).
 *
 * Kept apart from the service so the texts can be checked without a phone:
 * the line folded, the lines opened with their bar, and where a tap goes.
 * Every figure comes in whole pesos with its sign ("$ 293.506"), never with
 * the ",00" a notification has no room for.
 */

import { formatMoney } from '../database/money';

/** What the notification's tap carries back to the app. */
export const LIMIT_NOTICE_KIND = 'limitNotice';
export const LIMIT_CHANNEL = 'limits';

/** How many dots the bar has: one for each 10 %. */
const BAR_DOTS = 10;

export type Words = (key: string, values?: Record<string, string | number>) => string;

export interface LimitFigures {
  id: number;
  name: string;
  spentMinor: number;
  amountMinor: number;
  remainingMinor: number;
  overMinor: number;
  percent: number;
  daysLeft: number;
}

export interface TotalFigures {
  spentMinor: number;
  amountMinor: number;
  overMinor: number;
  percent: number;
  passedCount: number;
}

export interface LimitNoticeText {
  title: string;
  /** The one line shown while the notification is folded. */
  body: string;
  /** The lines shown when it is opened: the bar first. */
  largeBody: string;
  /** The limit the tap opens, or null for Presupuestos (the total). */
  limitId: number | null;
}

/** "$ 293.506": whole pesos, the sign, no ",00". */
export function noticeMoney(minor: number): string {
  return formatMoney(minor, 'COP', { shown: true }).replace(/[.,]00$/, '');
}

/** "●●●●●●●●○○ 80 %": one filled dot per whole 10 %, never more than ten. */
export function progressBar(percent: number): string {
  const filled = Math.max(0, Math.min(BAR_DOTS, Math.floor(percent / 10)));
  return `${'●'.repeat(filled)}${'○'.repeat(BAR_DOTS - filled)}  ${percent} %`;
}

/** A limit at 80 %: what is left, of how much, for how many days. */
export function closeNotice(l: LimitFigures, t: Words): LimitNoticeText {
  const spent = noticeMoney(l.spentMinor);
  const amount = noticeMoney(l.amountMinor);
  const left = noticeMoney(l.remainingMinor);
  const body = t('plans.notify.close.body', { left, amount, count: l.daysLeft });
  return {
    title: t('plans.notify.close.title', { name: l.name, percent: l.percent }),
    body,
    largeBody: [progressBar(l.percent), t('plans.notify.spentOf', { spent, amount }), t('plans.notify.close.left', { left, count: l.daysLeft })].join('\n'),
    limitId: l.id,
  };
}

/** A limit gone past: spent of how much, and by how much over. */
export function passedNotice(l: LimitFigures, t: Words): LimitNoticeText {
  const spent = noticeMoney(l.spentMinor);
  const amount = noticeMoney(l.amountMinor);
  const over = noticeMoney(l.overMinor);
  return {
    title: t('plans.notify.passed.title', { name: l.name }),
    body: t('plans.notify.passed.body', { spent, amount, over }),
    largeBody: [progressBar(l.percent), t('plans.notify.spentOf', { spent, amount }), t('plans.notify.over', { over })].join('\n'),
    limitId: l.id,
  };
}

/** The total of every limit gone past. */
export function totalNotice(total: TotalFigures, t: Words): LimitNoticeText {
  const spent = noticeMoney(total.spentMinor);
  const amount = noticeMoney(total.amountMinor);
  const over = noticeMoney(total.overMinor);
  return {
    title: t('plans.notify.total.title'),
    body: t('plans.notify.total.body', { over, count: total.passedCount }),
    largeBody: [progressBar(total.percent), t('plans.notify.spentOf', { spent, amount }), t('plans.notify.total.body', { over, count: total.passedCount })].join('\n'),
    limitId: null,
  };
}

/** Where a tap on the notification goes: the limit's own page, or Presupuestos. */
export function noticeRoute(extra: unknown): string[] | null {
  const e = extra as { kind?: string; limitId?: number | null } | undefined;
  if (e?.kind !== LIMIT_NOTICE_KIND) return null;
  return typeof e.limitId === 'number' && e.limitId > 0 ? ['/plans', String(e.limitId)] : ['/plans'];
}
