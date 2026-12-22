# Chat Records are removed; the toolbar button opens the settings

Making Chat Records (images and PDFs of a Chat, ADR-0002 to ADR-0004) was the extension's first job. In December 2026 WhatsApp Web got its own "Export chat", and the user decided to remove Chat Records.

- **What is lost.** WhatsApp's export is reported to hold text only; a Chat Record showed the Chat as WhatsApp Web did, photos included. The code is in git history, up to the commit before this one.
- **What is gained.** The `debugger` and `clipboardWrite` permissions, `pdf-lib` and most of the code that depended on WhatsApp Web's layout.
- **The toolbar button** opens the settings page, from any tab, with the deleted messages first. It used to open the Chat Record panel, on WhatsApp Web only.
- **Telegram Web** has no export of its own; the Telegram Desktop app does.

Supersedes ADR-0002, ADR-0003 and ADR-0004, and the parts of ADR-0007 about hiding recovered boxes from Chat Records.
