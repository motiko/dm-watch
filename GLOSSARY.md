# DM Watch

A personal Chrome extension that works on top of WhatsApp Web and Telegram Web. It recovers messages deleted there, and translates WhatsApp Chats both ways through a Telegram bot.

## Language

**Chat**:
A single WhatsApp conversation thread with one contact or one group, as listed in WhatsApp Web's sidebar.
_Avoid_: Conversation, thread

**Translated Chat**:
A Chat the user chose for auto-translation, with the language its contact writes in: its new incoming messages are translated and sent to the Translation Bot, and the user's replies to them are translated into that language and sent to it. There can be several.
_Avoid_: Target chat, watched chat

**Translation Bot**:
The user's own Telegram bot, and the Telegram chat linked to it, through which the user reads the Translated Chat's messages in their language and answers them.
_Avoid_: Telegram chat (ambiguous with a WhatsApp Chat), relay

**Transcriber**:
The speech-to-text service, with the user's own key, that turns voice notes into text before they are translated: a Translated Chat's voice notes for the user, and the user's voice notes to the Translation Bot for the Chat.
_Avoid_: Speech recogniser, STT (in prose)

**Audio Probe**:
The small part of the extension that runs in WhatsApp Web's own page world and hands the Chat Watcher a voice note's audio.
_Avoid_: Hook, injector

**Kept Message**:
An incoming message, from any WhatsApp Chat or a kept Telegram one (private chats and small groups), that the extension stored as WhatsApp Web or Telegram Web received it, media included, so it can be recovered if its sender deletes it. Kept for 3 days unless it is deleted.
_Avoid_: Cached message, backup, log

**Recovered Message**:
A Kept Message whose sender deleted it for everyone. Shown under its "This message was deleted" bubble (on Telegram there is no such bubble) and listed on the options page, until the user removes it.
_Avoid_: Deleted message (that is WhatsApp's empty bubble), restored message

**Message Probe**:
The part of the extension that runs in WhatsApp Web's own page world and reads its message store: it hands over every new incoming message, decrypts its media, and says when one is deleted. Telegram Web has one of its own, which listens to Telegram Web's events.
_Avoid_: Hook, spy

**Chat Watcher**:
The part of the extension in WhatsApp Web that notices new messages in the Translated Chats, switching WhatsApp Web to one when its Chat list row shows something new, and types the Translation Bot's replies into them.
_Avoid_: Listener, observer
