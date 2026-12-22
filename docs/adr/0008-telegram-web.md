# Deleted Telegram messages are recovered the same way, from Telegram Web K's own events

The user wants deleted messages recovered on Telegram as on WhatsApp (ADR-0007). The extension, called WhatsApp Assistant until then, was renamed DM Watch.

Decisions, as the user chose them on 2026-12-22:

- **Telegram Web K (`/k/`), in the always-on browser.** K puts its event hub (`window.rootScope`) and downloads (`window.appDownloadManager`) on the page in its public build too. A probe in the page's world (`src/telegram-web/telegram-probe.ts`) listens to `history_multiappend` (each new message, in any Chat), `message_edit` and `history_delete`. Rejected: Telegram Web A, where no such hook was found; a separate Telegram client (another login with full access, and a server to run).
- **Private chats and small groups.** Groups of up to 200 members by default (`telegramGroupLimit`; 0 keeps none). Channels, bots and Telegram's service account (login codes) are never kept, and neither is a group whose size can't be told. Big groups would fill the disk, and their admins and spam bots delete all the time.
- **One store for both.** Kept Messages, the 3 days, the 40 MB cap, the options page and sending to the user's Telegram chat are ADR-0007's. A Telegram message's key is `tg:<peer>:<message id>`, as message ids are only unique per Chat, and `tg:` can't start a WhatsApp key.
- **Not shown in place.** Telegram removes a deleted message's bubble and leaves nothing to put a box under.

Unlike the WhatsApp probe, this one calls the page's functions: `getPeer` for names, `getChatFull` for a group's size when Telegram Web doesn't know it, and `downloadMedia` for files (Telegram's file protocol needs the page's own session).

Accepted costs:

- **It can break with any Telegram Web update.** The options page says whether the probe works.
- **Telegram doesn't say who deleted a message.** One the user deletes on another device, or a history the user clears, looks the same as one its sender deleted. Messages with an auto-delete timer say when they go, so going then doesn't count.
- **Only what Telegram Web saw while it was open.** Secret chats never reach Telegram Web.
- **Only the account the tab shows**, if several are logged in.
