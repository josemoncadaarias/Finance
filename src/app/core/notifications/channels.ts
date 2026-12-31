/**
 * Every notification channel the app's own notices use, in one place, so the
 * phone's settings list them all from the first launch (Jose, 2026-12-31:
 * "Topes de gasto" only showed up after the first cap's notice, and a
 * nameless "Default" sat beside it). Each service still creates its own
 * channel before it posts - from these same settings, since the first
 * creation of a channel fixes its importance and a second one cannot change
 * it. Pure: no Angular, no plugin, so the tests read it.
 *
 * The native side keeps three of its own (listener_guard, movements_alert,
 * stock_moves, created in Java); stock_moves is here too because the web side
 * posts to it as well, with the same importance the Java side uses.
 */

import type { TranslationKey } from '../i18n/translations';

export interface ChannelSpec {
  id: string;
  /** Translation keys of its name and of the line under it in the phone's settings. */
  name: TranslationKey;
  about: TranslationKey;
  /** Android's importance: 3 makes a sound, 4 also shows on top of the screen. */
  importance: 3 | 4;
  vibration?: boolean;
}

export const CHANNELS: readonly ChannelSpec[] = [
  { id: 'reminders', name: 'reminder.channel', about: 'reminder.channel.about', importance: 4, vibration: true },
  { id: 'card_due', name: 'cardDue.channel', about: 'cardDue.channel.about', importance: 4, vibration: true },
  { id: 'limits', name: 'plans.channel', about: 'plans.channel.about', importance: 3 },
  { id: 'review_evening', name: 'evening.channel', about: 'evening.channel.about', importance: 4, vibration: true },
  { id: 'month_summary', name: 'summary.channel', about: 'summary.channel.about', importance: 3 },
  { id: 'year_summary', name: 'yearSummary.channel', about: 'yearSummary.channel.about', importance: 3 },
  { id: 'stock_moves', name: 'stocks.alerts.channel', about: 'stocks.alerts.channel.about', importance: 4 },
];

/**
 * The channel the notifications plugin makes for itself on every launch,
 * named "Default". No notice of the app's posts to it - every one names its
 * own channel - so it is taken out again once the app's own are in place.
 */
export const PLUGIN_DEFAULT_CHANNEL = 'default';

/** What `LocalNotifications.createChannel` takes for one channel, in the app's language. */
export function channelOptions(id: string, t: (key: TranslationKey) => string): {
  id: string; name: string; description: string; importance: 3 | 4; visibility: 0; vibration?: boolean;
} {
  const spec = CHANNELS.find(one => one.id === id);
  if (!spec) throw new Error(`Unknown notification channel: ${id}`);
  return {
    id: spec.id, name: t(spec.name), description: t(spec.about), importance: spec.importance, visibility: 0,
    ...(spec.vibration ? { vibration: true } : {}),
  };
}
