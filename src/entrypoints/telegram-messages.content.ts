import { installTelegramProbe } from '../telegram-web/telegram-probe';

/**
 * The Message Probe in Telegram Web K's own world. It does nothing until the
 * content script starts it. See `telegram-probe.ts` and docs/adr/0008.
 */
export default defineContentScript({
  matches: ['https://web.telegram.org/k/*'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    installTelegramProbe(window);
  },
});
