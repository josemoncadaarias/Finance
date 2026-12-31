/**
 * Puts every channel of `channels.ts` on the phone when the app starts, and
 * again in the app's language when it changes, then takes the plugin's own
 * "Default" channel out. Quiet on failure: a channel not made now is made by
 * its service before its first notice, as before.
 */

import { effect, inject, Injectable, untracked } from '@angular/core';
import { LocalNotifications } from '@capacitor/local-notifications';

import { DEVICE } from '../device/device';
import { I18nService } from '../i18n/i18n.service';
import type { TranslationKey } from '../i18n/translations';
import { CHANNELS, channelOptions, PLUGIN_DEFAULT_CHANNEL } from './channels';

@Injectable({ providedIn: 'root' })
export class NotificationChannelsService {
  private readonly i18n = inject(I18nService);

  private readonly watch = effect(() => {
    this.i18n.language();
    // Channels are Android's; other platforms have none to list.
    if (DEVICE.platform !== 'android') return;
    untracked(() => void this.setUp());
  });

  private async setUp(): Promise<void> {
    const t = (key: TranslationKey) => this.i18n.t(key);
    for (const spec of CHANNELS) {
      await LocalNotifications.createChannel(channelOptions(spec.id, t)).catch(() => undefined);
    }
    await LocalNotifications.deleteChannel({ id: PLUGIN_DEFAULT_CHANNEL }).catch(() => undefined);
  }
}
