# DM Watch

(Called WhatsApp Assistant until December 2026.)

A personal Chrome extension for [WhatsApp Web](https://web.whatsapp.com) and
[Telegram Web K](https://web.telegram.org/k/) (see [GLOSSARY.md](GLOSSARY.md) and [docs/adr/](docs/adr/)):

- [Recovers deleted messages](#recover-deleted-messages) on both.
- [Translates WhatsApp Chats](#auto-translation-through-telegram) both ways through a Telegram bot.
- [Hides profile pics](#hide-profile-pics) on WhatsApp Web.

The toolbar button opens the settings, with the deleted messages first. It once also made images of Chats (Chat
Records); that was [removed](docs/adr/0009-chat-records-removed.md) when WhatsApp Web got its own export.

## Requirements

- Node 24 and npm
- Google Chrome (or Chromium)
- For tests: Playwright's Chromium build. `npm install` pins `playwright` to the version that
  matches the browser build; if it is missing, run `npx playwright install chromium`.

## Build

```sh
npm install
npm run build        # writes the unpacked extension to .output/chrome-mv3
```

`npm run watch` rebuilds on every change to `src/`. The unpacked extension loaded in your Chrome
picks up each new build by itself within a few seconds: it reloads, then reloads WhatsApp Web's tabs
so they run the new content script. Each build writes `build-id.txt` next to the manifest, which the running extension compares
with its own (`src/extension/self-reload.ts`). If Chrome has put the extension's worker to sleep, it
notices within a minute. Text typed but not sent in WhatsApp Web's message box may be lost.

`npm run dev` starts WXT's dev mode instead (rebuilds and reloads on change in a separate Chrome
profile, where you'd have to log in to WhatsApp Web again).

## Load it unpacked in Chrome

1. Run `npm run build`.
2. Open `chrome://extensions` and switch on **Developer mode** (top right).
3. Click **Load unpacked** and pick the `.output/chrome-mv3` folder in this repo.
4. Open or reload https://web.whatsapp.com.
5. After rebuilding, click the reload icon on the extension's card, then reload WhatsApp Web.

## Hide profile pics

Open a contact's or group's info on WhatsApp Web (click the Chat header) and choose **Hide Profile
Pic**, just below **Add to favourites**: that person's (or group's) photo is hidden everywhere it
appears (Chat list, Chat header, next to messages, contact info), at every size, in every open
WhatsApp Web tab and, through Chrome sync, on your other computers; it stays hidden across restarts,
also after they change it. Its space stays empty,
so nothing moves. The same option, now **Show Profile Pic**, brings it back. The options page (click the toolbar button, under **WhatsApp
Web**) says how many are hidden and can show them all again.

WhatsApp Web gives no contact id, so a person is known by the name it shows for them. Each photo seen
next to that name (in the Chat list, a Chat header or contact info) is remembered by its file name and
hidden, so a new photo is hidden as soon as it shows next to their name, and then everywhere, also
next to their messages in groups. Two Chats with the same name in the Chat list teach nothing new;
renaming a contact makes them a different person. Contacts without a photo get no option.

Hidden profile pics are kept in `chrome.storage.sync`, so they follow you to every computer where you
are signed in to Chrome with sync on (without sync they stay on this one). Chrome syncs them only
between copies of the extension with the same id; an unpacked extension's id comes from the folder it
was loaded from, so load it from the same path on each computer. Up to 5 photos are kept per person.

## Recover deleted messages

This section is about WhatsApp; [Telegram](#telegram) is below.

When a contact deletes a message for everyone, WhatsApp Web shows "This message was deleted". The
extension keeps a copy of every message you receive in every Chat while WhatsApp Web is open, so it
can show you what the deleted message said or sent (see
[ADR-0007](docs/adr/0007-recovering-deleted-messages.md)).

- It is on by default. On the options page, under **Deleted messages**, you can turn off **Keep
  messages to recover deleted ones**. The same card says whether it is working.
- Each incoming message is kept as it arrives, bot replies included, with its photo, video, voice
  note, audio, sticker or document. If it is edited, the latest text is kept and the first version is
  shown with it. Media is downloaded from WhatsApp's media server and decrypted on your computer.
  Messages that aren't deleted are dropped 3 days after they were sent (WhatsApp allows deleting for
  everyone for about 2 days).
- A deleted message shows **under its "This message was deleted" bubble**, in an orange box marked
  **Recovered**.
- The **Deleted messages** card lists every recovered message, newest deletion first: Chat, sender,
  when it was sent and deleted, its text or media, and **Download** and **Remove**. The card also
  shows how much is kept. **Show all kept messages**, below the list, opens every kept message,
  deleted or not, grouped by Chat and newest first, with the same previews and buttons.
- **Send deleted messages to my Telegram chat**, on the same card, sends each newly recovered message,
  with its media, to the Telegram chat linked under Auto-translation. Turn it on in one browser only,
  the one that is always open (such as an always-on Mac), so each one arrives once; messages deleted
  over a day before are not sent.
- Some messages can't be recovered: ones sent and deleted while WhatsApp Web was closed or before
  this feature existed, your own messages (unless **Testing: keep my own messages too** is on), view-once media, and files over 40 MB (only their type is
  shown). A message's media can also be missing if WhatsApp's server no longer had it.
- It reads WhatsApp Web's internal message store, so a WhatsApp Web update can break it. The
  options page then says "Not keeping messages" with the reason. Auto-translation
  doesn't depend on it.

### Telegram

The same works on [Telegram Web K](https://web.telegram.org/k/) (the `/k/` version, not `/a/`), while it is open and
logged in (see [ADR-0008](docs/adr/0008-telegram-web.md)):

- Messages in **private chats and small groups** are kept: groups of up to 200 members, a limit you can change under
  **Deleted messages** (0 keeps no groups). Channels, bots and Telegram's login codes are never kept.
- Telegram removes a deleted message without a trace, so recovered ones show **only on the options page**, and in your
  Telegram chat if **Send deleted messages to my Telegram chat** is on.
- Telegram doesn't say who deleted a message. One you delete yourself on another device is listed too; one removed by a
  chat's auto-delete timer isn't.

## Auto-translation through Telegram

Chosen Chats, the **Translated Chats**, can be translated both ways through your own Telegram bot
(see [ADR-0005](docs/adr/0005-auto-translation-through-a-telegram-bot.md)): their new messages arrive
in Telegram in your language, under the Chat's name (the original below it if you choose). To answer, reply
(swipe left) to a message in Telegram: it is translated into that Chat's language and sent straight
away. A message that isn't a reply goes to the Chat that last wrote or that you last answered (with
several Chats and neither, the bot asks you to reply instead). The bot answers with the Chat it went
to, what was sent and a back-translation; replying to that answer goes to the same Chat.

Set it up on the extension's options page (right-click the toolbar icon > **Options**, or
`chrome://extensions` > Details > Extension options):

1. **Your language**, and the **Translated Chats**: type each Chat's name as in the Chat list (or
   click **Load Chat names from WhatsApp Web** with WhatsApp Web open, then pick from the name field),
   choose the language its contact writes in, and click **Add**.
2. **Translator**: Google Translate (free, no key) or an LLM through any OpenAI-compatible API with
   your own key (OpenRouter by default). **Test translator** tries it, and for an LLM asks Chrome
   for access to that API's site.
3. **Telegram bot**: create one with [@BotFather](https://t.me/BotFather) (`/newbot`), paste its
   token, click **Link my Telegram** and press Start in the bot (or send it the code shown). Only
   that Telegram chat is obeyed. Use a bot of its own (not Kolja's): two programs reading one bot
   take each other's messages.
4. **Voice messages** (optional): a speech-to-text API with your own key (any OpenAI-compatible
   `/audio/transcriptions`, OpenAI by default) and **Test transcription**, which also asks Chrome for
   access to its site. See below.
5. Tick **Auto-translation is on**.

Keep WhatsApp Web open in a Chrome tab; it can be in the background or minimised. WhatsApp Web switches Chats only
when it must. A single new text message in a Translated Chat is read from the Chat list, without
opening the Chat (so it isn't marked as read). Several messages at once, or a photo or voice note,
open the Chat, and WhatsApp Web stays there; opening a Chat may mark its messages as read. A reply
from Telegram opens its Chat, sends, and goes back to the Chat you had open. In test mode your own
messages are forwarded only while their Chat is open (they raise no unread count). Telegram shows only the translation of each message; tick
**Show the original text** (under Advanced) to see the original below it. Only messages that arrive after a Chat was added
are forwarded, never its history, and only while it shows its newest messages (not while you have
scrolled it up). Photos and stickers are
announced, not forwarded.

**Voice notes** (see [ADR-0006](docs/adr/0006-voice-notes.md)), with a transcription service set up: a voice
note from a Translated Chat opens its Chat, and arrives in Telegram as "🎤 Voice note 0:23 — transcribing…",
edited into its translation a few seconds later. If its audio isn't in the page yet, the extension presses play,
silently, and stops it again; the contact then sees it as played. Untick **Play voice notes…** to never do
that (such voice notes are then only announced). Tick **Also send the original voice note** to get the
recording in Telegram too. A voice note you send to the bot is transcribed in your language and sent to
the Chat as translated text; the bot's answer starts with what it heard. Voice notes over 5 minutes are
not transcribed. Without a transcription service, voice notes are only announced. A reply isn't sent if WhatsApp Web's message box
already holds something you typed; the bot says why. In Telegram, `/pause` and `/resume` turn it
off and on, `/status` shows the settings.

## Tests

```sh
npm test             # Vitest in browser mode (headless Playwright Chromium), runs once
npm run test:watch   # re-runs on change
npm run compile      # TypeScript type check
```

The tests cover:

- **Hiding profile pics** (`src/whatsapp-web/avatars.test.ts`, `hidden-people.test.ts`): hiding a photo
  hides it at every size (including contact info's SVG photo) and where it is added later, without
  moving anything, and no other; Hide/Show Profile Pic sits after contact info's first option, hides
  all of that person's photos, keeps hiding them after they change their photo, shows old and new
  again, is added again each time the panel opens and is left out for a contact without a photo;
  against the Chat snapshots with a Chat list row, header, message photo and contact info panel added
  (images blocked, so nothing is fetched). Which new photos are learned (`settings.test.ts`).
- **Settings** (`src/extension/settings.test.ts`): defaults, hiding and showing people, learning their photos, and watching,
  moving older settings from `chrome.storage.local` to `chrome.storage.sync`, through in-memory stand-ins.
- **Auto-translation** (`src/core/translation/*.test.ts`): the Translation Bot (pairing, replies and
  which Chat they go to, forwarding each new message once, history never forwarded, settings from
  before several Chats) with fake Telegram, translator and WhatsApp; the Chat Watcher (when it
  switches Chats, also among several, sends in order)
  with a scripted Chats Page; which messages count as new; the translators against canned answers.
  The real Telegram and translator calls, the background poll loop and the options page have no
  automated tests; see the auto-translation smoke checklist below.
- **WhatsApp Web adapter** (`src/whatsapp-web/*.test.ts`): run against page snapshots in
  `src/whatsapp-web/fixtures/`, rendered in a real 1280x800 frame (also one that runs no animation frames, as in a background
  tab). **These snapshots are currently
  synthetic** (hand-written to resemble WhatsApp Web); see
  [the fixtures README](src/whatsapp-web/fixtures/README.md) for how to replace them with real,
  scrubbed ones.

## Code layout

| Path | Module |
| --- | --- |
| `src/core/translation/` | **Auto-translation**: the Translation Bot (`translation-bot.ts`: pairing, commands, replies, forwarding), the Chat Watcher (`chat-watcher.ts`) and its **Chats Page** interface, which messages are new (`new-messages.ts`), the translators (Google, LLM), a Telegram Bot API client, settings and bot state (`store.ts`). No Chrome or WhatsApp knowledge. |
| `src/whatsapp-web/` | **WhatsApp Web adapter**: the only code that knows WhatsApp Web's page. All selectors are in `selectors.ts`; reading divider labels ("Today", weekdays, locale dates) is in `divider-dates.ts`; the Chat list, reading messages and the message box for auto-translation are in `chats-page.ts`. |
| `src/extension/` | Chrome-side pieces: messages to the background worker, keeping messages (`message-keeper.ts`), keeping the tabs awake (`keep-awake.ts`), picking up new builds (`self-reload.ts`) and auto-translation's background side (`translation-service.ts`: Telegram polling, reaching the WhatsApp Web tab) |
| `src/extension/settings.ts`, `src/entrypoints/options/` | Settings (hidden profile pics, keeping deleted messages) in `chrome.storage.sync`, and the options page that sets them |
| `src/whatsapp-web/hidden-people.ts`, `avatars.ts`, `contact-info.ts` | Hidden profile pics: hiding the chosen people's photos, learning their new ones by name, and the Hide/Show Profile Pic option in contact info |
| `src/core/kept/`, `src/whatsapp-web/message-probe.ts`, `media-crypto.ts`, `recovered-messages.ts`, `src/extension/kept-store.ts`, `kept-service.ts`, `src/entrypoints/options/recovered.ts` | **Kept and Recovered Messages**: the Message Probe in WhatsApp Web's page world (its message store, media decryption), storing them in IndexedDB, showing Recovered Messages under their bubbles and on the options page |
| `src/entrypoints/` | WXT entry points: content script (wiring), background worker (toolbar button, kept messages, auto-translation) and the options page (auto-translation settings and hidden profile pics) |

## Permissions and privacy

- `host_permissions`: `https://web.whatsapp.com/*`; `https://api.telegram.org/*` and
  `https://translate.googleapis.com/*` for auto-translation.
- `optional_host_permissions`: `https://*/*`, of which the options page asks for just the LLM API's
  site (only if you choose an LLM translator) and the transcription API's site (only if you set one up).
- A second content script runs in WhatsApp Web's own page world (the Audio Probe), to get voice notes'
  audio; it reads only audio the page made and sends nothing anywhere itself.
- A third content script runs in WhatsApp Web's page world, the Message Probe, to recover deleted
  messages. It reads WhatsApp Web's message store and downloads incoming media from WhatsApp's own
  media server (`mmg.whatsapp.net`), as WhatsApp Web does. It sends nothing anywhere else.
- `unlimitedStorage`: Kept Messages and their media, in the extension's IndexedDB on this computer.
- `alarms`: restarts the Telegram bot's polling every minute after Chrome stopped the background worker.
- `storage`: `chrome.storage.local` for the auto-translation
  settings (including the bot token and LLM key, in the clear) and the bot's state.
  `chrome.storage.sync` for whose profile pics are hidden (their names and photo file names), synced
  through your Google account if Chrome sync is on.

**Recover deleted messages**, while it is on (the default), stores every message you receive in any
Chat, with its media, in the extension's IndexedDB on this computer: for 3 days, or until you remove it
once its sender has deleted it. It is sent nowhere, unless you turn on **Send deleted messages to my
Telegram chat**: then each recovered message, with its media, goes through Telegram's Bot API to your
linked Telegram chat.

Auto-translation, when on, sends the
Translated Chat's new incoming messages and your replies (text only, with the sender's name in a
group) to Telegram and to the translator you chose (Google, or your LLM provider), and, with a
transcription service set up, their voice notes and yours to that service (and to Telegram, if you
chose to forward the recordings); nothing from other Chats. It stores the ids of the Translated Chat's messages it has handled (not their text).

## Manual smoke checklist (recover deleted messages, [ADR-0007](docs/adr/0007-recovering-deleted-messages.md))

1. Reload WhatsApp Web. Within a few seconds, the options page's **Deleted messages** card says
   "Keeping messages in WhatsApp Web", and its count of kept messages goes up.
2. From another phone, send yourself a text, then delete it for everyone. In WhatsApp Web, under
   "This message was deleted", an orange **Recovered** box shows the text. The options page lists it.
3. Do the same with a photo, a voice note and a document: the box shows the photo, a player for the
   voice note, and a link to the document. **Download** on the options page saves each one.
4. Send and delete a message in a Chat that isn't open: it is listed on the options page, and its
   box appears once you open the Chat.
5. **Remove** a recovered message on the options page: its box goes away in WhatsApp Web.
6. Turn off **Keep messages to recover deleted ones**: the card says "Not keeping messages: keeping is
   off", and new messages are not kept (the count stays the same).

## Manual smoke checklist (auto-translation)

Needs a logged-in WhatsApp Web, a Telegram bot and a second WhatsApp account (or a friend) to write in the Translated Chat.
Without one, tick **Test mode** on the options page and add your "Message yourself" Chat: your own messages there are then
forwarded too (marked "you (test mode)"), while what the bot sends from Telegram is never forwarded back.

- [ ] Options page: **Load Chat names from WhatsApp Web** fills the name field's suggestions; add two Chats with different languages. **Test translator** shows a translation.
- [ ] Paste the bot token: "Bot @… found". **Link my Telegram**, press Start in the bot: it answers "Linked", and the page says linked.
- [ ] Sending the code from a second Telegram account before that links nothing; five wrong messages void the code.
- [ ] Tick **Auto-translation is on** with the Translated Chat open: its existing messages are not forwarded.
- [ ] A new message in it arrives in Telegram within seconds, translated, with the original below.
- [ ] Open another Chat; a new message in the Translated Chat switches WhatsApp Web to it and arrives in Telegram. Also with the WhatsApp tab in the background for 10+ minutes, and in a minimised window.
- [ ] With news in both Translated Chats at once, WhatsApp Web opens one, then the other, and both arrive in Telegram under their names. It doesn't keep switching between them afterwards.
- [ ] Swipe-reply to a message from each: each reply goes to its own Chat in its language. A plain message goes to the Chat you last answered (or that last wrote); the bot's answer names it.
- [ ] Write to the bot: WhatsApp Web switches to the Translated Chat, the translation appears there as your message, and the bot answers "Sent" with a back-translation. Several messages quickly arrive in order. A multi-line message keeps its lines.
- [ ] Type something in the Translated Chat's message box without sending, then write to the bot: it is not sent, and the bot says why.
- [ ] A photo and a long message with "Read more" from the contact: the photo is announced, the long one arrives in full.
- [ ] A group as a Translated Chat: forwarded messages name their sender.
- [ ] Voice messages: set up transcription; **Test transcription** says it works.
- [ ] Open a Chat with a voice note you don't mind marking as played; **Diagnose a voice note** shows `result.kind: "audio"` (if not, send the diagnosis to fix the voice selectors).
- [ ] A voice note from the contact: Telegram shows "transcribing…", then its translation. You don't hear it play. With **Play voice notes…** off, a voice note never played before is only announced.
- [ ] With **Also send the original voice note** on, the recording follows in Telegram; swipe-replying to it goes to its Chat.
- [ ] Send the bot a voice note: the contact gets the translated text; the bot's answer starts with what it heard. Without a transcription service, the bot says where to set one up.
- [ ] `/pause` stops both ways (the options page shows it off), `/resume` starts again.
- [ ] Close WhatsApp Web and write to the bot: "WhatsApp Web is not open in Chrome".
- [ ] If anything fails to switch, read or send, fix the selectors in `src/whatsapp-web/selectors.ts` (the auto-translation ones are unverified) and add a scrubbed real snapshot.

