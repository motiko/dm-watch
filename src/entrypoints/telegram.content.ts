import { telegramStatusKey } from '../extension/kept-store';
import { createMessageKeeper } from '../extension/message-keeper';
import { createSettingsStore } from '../extension/settings';
import { createTelegramTap } from '../telegram-web/telegram-probe';

/**
 * Telegram Web K: keeps messages, to recover deleted ones (docs/adr/0008).
 * Telegram removes a deleted message's bubble, so Recovered Messages are
 * shown on the options page only.
 */
export default defineContentScript({
  matches: ['https://web.telegram.org/k/*'],
  main() {
    const keeper = createMessageKeeper({ tap: (events) => createTelegramTap(window, events), statusKey: telegramStatusKey });
    createSettingsStore().watch(({ keepMessages, keepOwnMessages, telegramGroupLimit }) =>
      keeper.setKeeping(keepMessages, { keepOwn: keepOwnMessages, groupLimit: telegramGroupLimit }),
    );
  },
});
