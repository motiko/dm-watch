import { keepMessengersAwake } from '../extension/keep-awake';
import { serveKeptMessages } from '../extension/kept-service';
import { serveSelfReload } from '../extension/self-reload';
import { serveTranslation } from '../extension/translation-service';

/**
 * The background worker runs auto-translation's Telegram bot (see
 * docs/adr/0005), which sends the Translated Chats' new messages, and only
 * those, to Telegram, and stores Kept Messages (docs/adr/0007, docs/adr/0008).
 */
export default defineBackground(() => {
  serveTranslation();
  // Kept Messages, to recover deleted ones: stored on this computer, sent nowhere unless the user asks.
  serveKeptMessages();
  keepMessengersAwake();
  // New builds load on their own (unpacked only).
  serveSelfReload();

  chrome.action.onClicked.addListener(() => void chrome.runtime.openOptionsPage());
});
