/**
 * The Message Probe for Telegram Web K (see GLOSSARY.md and docs/adr/0008),
 * in the page's own world.
 *
 * Telegram Web K puts its event hub on the page (`window.rootScope`), also in
 * its public build: `history_multiappend` for each new message in any Chat,
 * `message_edit`, and `history_delete` with the ids of deleted ones. The probe
 * listens to those, asks its managers for names and group sizes, and has
 * `window.appDownloadManager` fetch a message's file.
 *
 * Read from Telegram Web K's source (github.com/morethanwords/tweb) on 2026-12-22.
 */
import { maxMediaBytes, telegramChatId, type KeptMessage } from '../core/kept/kept-message';
import { createProbeTap, emitFromProbe, serveProbe, type MessageTap, type ProbeOptions, type SeenMessage, type TapEvents } from '../core/kept/probe-channel';

const channel = 'dm-watch-telegram';

/** Telegram's own account, which sends login codes: never kept. */
const servicePeerId = 777000;
export const defaultGroupLimit = 200;
/** How long a group's size is remembered before it is asked again. */
const sizeKnownMs = 60 * 60 * 1000;
/** Files of messages handed over, kept in the page for their download. */
const filesKept = 2000;

/** The parts of a Telegram Web K message the probe reads. Peer ids: a user's is positive, a group's or channel's negative. */
export interface TelegramMessage {
  _?: string;
  mid?: number;
  peerId?: number;
  fromId?: number;
  /** Seconds since the epoch. */
  date?: number;
  message?: string;
  /** Set when the Chat deletes its messages by itself after some time (seconds). */
  ttl_period?: number;
  pFlags?: { out?: boolean; is_outgoing?: boolean; is_scheduled?: boolean; ephemeral?: boolean; sponsored?: boolean };
  media?: TelegramMedia;
}

interface TelegramMedia {
  _?: string;
  photo?: TelegramFile;
  document?: TelegramFile;
  /** A photo or video that can be seen once, or for some seconds. */
  ttl_seconds?: number;
  geo?: { lat?: number; long?: number };
  title?: string;
  address?: string;
  first_name?: string;
  last_name?: string;
  phone_number?: string;
  poll?: { question?: string | { text?: string } };
}

export interface TelegramFile {
  _?: string;
  type?: string;
  mime_type?: string;
  file_name?: string;
  size?: number | string;
  sizes?: { _?: string; type?: string; w?: number; h?: number; size?: number; sizes?: number[] }[];
}

/** A user, group or channel as Telegram Web K holds it. */
export interface TelegramPeer {
  _?: string;
  first_name?: string;
  last_name?: string;
  title?: string;
  participants_count?: number;
  pFlags?: { bot?: boolean; self?: boolean; deleted?: boolean; broadcast?: boolean; support?: boolean };
}

type Listener = (payload: never) => void;

/** The parts of `window.rootScope` the probe uses. */
export interface RootScope {
  myId?: number;
  addEventListener(name: string, listener: Listener): void;
  removeEventListener(name: string, listener: Listener): void;
  managers?: {
    appPeersManager: { getPeer(peerId: number): Promise<TelegramPeer | undefined> };
    appProfileManager: { getChatFull(chatId: number): Promise<{ participants_count?: number } | undefined> };
  };
}

export interface DownloadManager {
  downloadMedia(options: { media: TelegramFile; thumb?: unknown }): Promise<Blob>;
  /** Drops the page's own copy of a finished download. */
  forgetDownload?(options: { media: TelegramFile; thumb?: unknown }): void;
}

/** What it takes to download a message's file. */
export interface FileToGet {
  media: TelegramFile;
  thumb?: unknown;
  mimeType: string;
}

export const telegramKey = (peerId: number, mid: number) => `${telegramChatId(peerId)}:${mid}`;

const text = (value: unknown) => (typeof value === 'string' && value !== '' ? value : undefined);

function nameOf(peer: TelegramPeer | undefined, peerId: number): string {
  if (peer?.pFlags?.deleted) return 'Deleted Account';
  return text(peer?.title) ?? text([peer?.first_name, peer?.last_name].filter(Boolean).join(' ')) ?? `Telegram ${peerId}`;
}

/** A photo's largest size that is a file (not an inline preview), and its bytes. */
function largestSize(photo: TelegramFile): { thumb: unknown; size: number } | undefined {
  const area = (size: { w?: number; h?: number }) => (size.w ?? 0) * (size.h ?? 0);
  const files = (photo.sizes ?? []).filter((size) => size._ === 'photoSize' || size._ === 'photoSizeProgressive');
  const best = files.sort((a, b) => area(b) - area(a))[0];
  return best && { thumb: best, size: best.size ?? Math.max(0, ...(best.sizes ?? [])) };
}

/** How a document is kept, as the message types of `KeptMessage`. */
function documentType(file: TelegramFile): string {
  const mime = file.mime_type ?? '';
  if (file.type === 'voice') return 'ptt';
  if (file.type === 'audio') return 'audio';
  // Animated stickers are no pictures: a video, or Telegram's own format.
  if (file.type === 'sticker') return mime.startsWith('image/') ? 'sticker' : mime.startsWith('video/') ? 'video' : 'document';
  if (mime.startsWith('video/') && ['video', 'round', 'gif'].includes(file.type ?? '')) return 'video';
  return 'document';
}

/** What a message holds besides its Chat and sender. */
export function readContent(message: TelegramMessage): Pick<KeptMessage, 'type' | 'text' | 'media'> & { file?: FileToGet; noMedia?: string } {
  const media = message.media;
  const caption = text(message.message);
  const withText = (type: string, value: string | undefined) => ({ type, ...(value !== undefined ? { text: value } : {}) });
  const photo = media?._ === 'messageMediaPhoto' ? media.photo : undefined;
  const document = media?._ === 'messageMediaDocument' ? media.document : undefined;
  if (media && (media._ === 'messageMediaPhoto' || media._ === 'messageMediaDocument')) {
    const best = photo && largestSize(photo);
    const size = photo ? (best?.size ?? 0) : Number(document?.size ?? 0);
    const mimeType = photo ? 'image/jpeg' : (text(document?.mime_type) ?? 'application/octet-stream');
    const type = media._ === 'messageMediaPhoto' ? 'image' : document ? documentType(document) : 'document';
    const kept = { ...withText(type, caption), media: { mimeType, size, ...(text(document?.file_name) ? { fileName: document!.file_name! } : {}) } };
    if (media.ttl_seconds) return { ...kept, noMedia: 'view-once media is not kept' };
    if (size > maxMediaBytes) return { ...kept, noMedia: `too large to keep (${Math.round(size / 1024 / 1024)} MB)` };
    if (photo && best) return { ...kept, file: { media: photo, thumb: best.thumb, mimeType } };
    if (document) return { ...kept, file: { media: document, mimeType } };
    return { ...kept, noMedia: 'Telegram Web had no file for it' };
  }
  if (media?.geo) {
    const place = [media.title, media.address].filter(Boolean).join(', ');
    const at = `${media.geo.lat}, ${media.geo.long}`;
    return withText('location', place ? `${place} (${at})` : at);
  }
  if (media?._ === 'messageMediaContact') return withText('vcard', text([media.first_name, media.last_name, media.phone_number].filter(Boolean).join(' ')));
  if (media?._ === 'messageMediaPoll') {
    const question = media.poll?.question;
    return withText('poll_creation', text(typeof question === 'string' ? question : question?.text));
  }
  return withText('chat', caption);
}

export interface TelegramWatch {
  stop(): void;
}

/** Hands over the new messages of the Chats that are kept, their edits, and deletions, in the order they came. */
export function watchTelegram(
  scope: RootScope,
  events: { seen(seen: SeenMessage & { file?: FileToGet }): void; deleted(event: { chatId: string; keys: string[]; at: number }): void },
  options: ProbeOptions & { now?: () => number; askWaitMs?: number } = {},
): TelegramWatch {
  const now = options.now ?? Date.now;
  const groupLimit = options.groupLimit ?? defaultGroupLimit;
  const sizes = new Map<number, { size: number | undefined; at: number }>();
  let stopped = false;

  /** An answer from Telegram Web's managers, or undefined if it fails or takes too long (the messages after it wait). */
  function ask<T>(question: () => Promise<T> | undefined): Promise<T | undefined> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<undefined>((resolve) => (timer = setTimeout(() => resolve(undefined), options.askWaitMs ?? 10_000)));
    return Promise.race([Promise.resolve().then(question).catch(() => undefined), late]).finally(() => clearTimeout(timer));
  }
  const peer = (peerId: number) => ask(() => scope.managers?.appPeersManager.getPeer(peerId));

  async function groupSize(peerId: number, group: TelegramPeer): Promise<number | undefined> {
    if (typeof group.participants_count === 'number') return group.participants_count;
    const known = sizes.get(peerId);
    if (known && now() - known.at < sizeKnownMs) return known.size;
    const size = (await ask(() => scope.managers?.appProfileManager.getChatFull(-peerId)))?.participants_count;
    sizes.set(peerId, { size, at: now() });
    return size;
  }

  /** Whether a Chat's messages are kept: people, and groups up to the limit. A group whose size can't be told is not. */
  async function isKept(peerId: number, chat: TelegramPeer | undefined): Promise<boolean> {
    if (!chat || peerId === servicePeerId) return false;
    if (chat._ === 'user') return !chat.pFlags?.bot && !chat.pFlags?.support;
    if ((chat._ !== 'chat' && chat._ !== 'channel') || chat.pFlags?.broadcast || groupLimit <= 0) return false;
    const size = await groupSize(peerId, chat);
    return size !== undefined && size <= groupLimit;
  }

  async function read(message: TelegramMessage | undefined): Promise<void> {
    const { mid, peerId, pFlags = {} } = message ?? {};
    // A message being sent has a temporary, fractional id.
    if (!message || message._ !== 'message' || !peerId || !mid || !Number.isInteger(mid)) return;
    if (pFlags.is_outgoing || pFlags.is_scheduled || pFlags.ephemeral || pFlags.sponsored) return;
    const own = pFlags.out === true || peerId === scope.myId;
    if (own && !options.keepOwn) return;
    const chat = await peer(peerId);
    if (!(await isKept(peerId, chat))) return;
    const chatName = nameOf(chat, peerId);
    const fromId = message.fromId ?? peerId;
    const sender = own ? 'You' : fromId === peerId ? chatName : nameOf(await peer(fromId), fromId);
    const { file, noMedia, ...content } = readContent(message);
    const sentAt = (message.date ?? 0) * 1000;
    const kept: KeptMessage = {
      key: telegramKey(peerId, mid),
      chatId: telegramChatId(peerId),
      chatName,
      sender,
      sentAt,
      ...content,
      ...(message.ttl_period ? { expiresAt: sentAt + message.ttl_period * 1000 } : {}),
    };
    if (!stopped) events.seen({ message: kept, hasMedia: !!file, ...(noMedia ? { noMedia } : {}), ...(file ? { file } : {}) });
  }

  // One after the other: a message is handed over before its deletion, though names are asked for in between.
  let line: Promise<unknown> = Promise.resolve();
  const next = (work: () => unknown) => void (line = line.then(() => (stopped ? undefined : work())).catch(() => {}));

  const listeners: [string, (payload: never) => void][] = [
    ['history_multiappend', (message: TelegramMessage) => next(() => read(message))],
    // The user's own, once sent from this page.
    ['message_sent', (sent: { message?: TelegramMessage }) => next(() => read(sent?.message))],
    ['message_edit', (edit: { message?: TelegramMessage; storageKey?: string }) => next(() => (edit?.storageKey?.endsWith('_scheduled') ? undefined : read(edit?.message)))],
    [
      'history_delete',
      (gone: { peerId?: number; msgs?: Iterable<number> }) => {
        const at = now();
        const { peerId } = gone ?? {};
        const mids = [...(gone?.msgs ?? [])].filter((mid) => Number.isInteger(mid));
        if (peerId && mids.length) next(() => events.deleted({ chatId: telegramChatId(peerId), keys: mids.map((mid) => telegramKey(peerId, mid)), at }));
      },
    ],
  ];
  for (const [name, listener] of listeners) scope.addEventListener(name, listener);
  return {
    stop() {
      stopped = true;
      for (const [name, listener] of listeners) scope.removeEventListener(name, listener);
    },
  };
}

/** Runs in the page's world (a MAIN-world content script). Waits for `start` from the content script. */
export function installTelegramProbe(win: Window & typeof globalThis): void {
  const page = win as unknown as { __dmWatchTelegramProbe?: boolean; rootScope?: RootScope; appDownloadManager?: DownloadManager };
  if (page.__dmWatchTelegramProbe) return;
  page.__dmWatchTelegramProbe = true;
  const files = new Map<string, FileToGet>();
  let watch: TelegramWatch | undefined;

  serveProbe(win, channel, {
    start(options) {
      if (watch) return undefined;
      const scope = page.rootScope;
      if (!scope) return 'Telegram Web has not loaded yet';
      if (typeof scope.addEventListener !== 'function') return 'Telegram Web has no message events where the extension looks for them';
      if (!scope.managers || !scope.myId) return 'Telegram Web is not logged in yet';
      watch = watchTelegram(
        scope,
        {
          seen({ file, ...seen }) {
            if (file) {
              files.set(seen.message.key, file);
              if (files.size > filesKept) files.delete(files.keys().next().value!);
            }
            emitFromProbe(win, channel, { kind: 'seen', seen: [seen] });
          },
          deleted({ chatId, keys, at }) {
            emitFromProbe(win, channel, { kind: 'deleted', deletions: keys.map((key) => ({ key, chatId, at })) });
          },
        },
        options,
      );
      return undefined;
    },
    stop() {
      watch?.stop();
      watch = undefined;
    },
    async media(key) {
      const file = files.get(key);
      if (!file) throw new Error('its file is no longer known (Telegram Web was reloaded)');
      const manager = page.appDownloadManager;
      if (!manager) throw new Error('Telegram Web has no downloads where the extension looks for them');
      const { mimeType, ...options } = file;
      const blob = await manager.downloadMedia(options);
      manager.forgetDownload?.(options);
      files.delete(key);
      if (blob.size > maxMediaBytes) throw new Error('too large to keep');
      return new win.Blob([blob], { type: mimeType });
    },
  });
}

/** The content script's side of the Telegram probe. */
export function createTelegramTap(win: Window, events: TapEvents, options: { answerWaitMs?: number } = {}): MessageTap {
  return createProbeTap(win, channel, events, { ...options, site: 'Telegram Web' });
}
