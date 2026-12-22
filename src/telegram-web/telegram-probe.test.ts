import { describe, expect, test } from 'vitest';
import type { Deletion } from '../core/kept/kept-message';
import type { SeenMessage } from '../core/kept/probe-channel';
import { createTelegramTap, installTelegramProbe, readContent, watchTelegram, type RootScope, type TelegramMessage, type TelegramPeer } from './telegram-probe';

const me = 1;
const peers: Record<number, TelegramPeer> = {
  1: { _: 'user', first_name: 'Me', pFlags: { self: true } },
  10: { _: 'user', first_name: 'Joy', last_name: 'B', pFlags: {} },
  11: { _: 'user', first_name: 'Alert Bot', pFlags: { bot: true } },
  777000: { _: 'user', first_name: 'Telegram', pFlags: {} },
  [-20]: { _: 'chat', title: 'Family', participants_count: 5, pFlags: {} },
  [-21]: { _: 'channel', title: 'Big Group', participants_count: 5000, pFlags: {} },
  [-22]: { _: 'channel', title: 'News', participants_count: 3, pFlags: { broadcast: true } },
  [-23]: { _: 'channel', title: 'Asked Group', pFlags: {} },
  [-24]: { _: 'channel', title: 'Unknown Size', pFlags: {} },
};

/** Telegram Web's `rootScope`, with a slow answer for names. */
function fakeScope(waitMs = 1) {
  const listeners = new Map<string, Set<(payload: never) => void>>();
  const asked: number[] = [];
  const scope: RootScope = {
    myId: me,
    addEventListener: (name, listener) => void listeners.set(name, (listeners.get(name) ?? new Set()).add(listener)),
    removeEventListener: (name, listener) => void listeners.get(name)?.delete(listener),
    managers: {
      appPeersManager: { getPeer: (id) => new Promise((resolve) => setTimeout(() => resolve(peers[id]), waitMs)) },
      appProfileManager: {
        async getChatFull(id) {
          asked.push(id);
          return id === 23 ? { participants_count: 12 } : {};
        },
      },
    },
  };
  const fire = (name: string, payload: unknown) => listeners.get(name)?.forEach((listener) => listener(payload as never));
  return { scope, fire, asked, listening: () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0) };
}

const message = (mid: number, extra: Partial<TelegramMessage> = {}): TelegramMessage => ({
  _: 'message', mid, peerId: 10, fromId: 10, date: 1_797_000_000, message: `text ${mid}`, pFlags: {}, ...extra,
});
const settle = () => new Promise((resolve) => setTimeout(resolve, 80));

function setup(options: Parameters<typeof watchTelegram>[2] = {}) {
  const fake = fakeScope();
  const log: string[] = [];
  const seen: SeenMessage[] = [];
  const watch = watchTelegram(
    fake.scope,
    {
      seen: (one) => { seen.push(one); log.push(`seen ${one.message.key}`); },
      deleted: ({ chatId, keys, at }) => void log.push(`deleted ${chatId} ${keys.join(' ')} ${at}`),
    },
    { now: () => 99, ...options },
  );
  return { ...fake, log, seen, watch };
}

describe('the Telegram probe', () => {
  test('hands over a message, its edit and its deletion in that order, though names take a while', async () => {
    const { fire, log, seen } = setup();
    fire('history_multiappend', message(5));
    fire('message_edit', { storageKey: '10_history', message: message(5, { message: 'edited' }) });
    fire('history_delete', { peerId: 10, msgs: new Set([5, 6]) });
    await settle();
    expect(log).toEqual(['seen tg:10:5', 'seen tg:10:5', 'deleted tg:10 tg:10:5 tg:10:6 99']);
    expect(seen[0]!.message).toEqual({ key: 'tg:10:5', chatId: 'tg:10', chatName: 'Joy B', sender: 'Joy B', sentAt: 1_797_000_000_000, type: 'chat', text: 'text 5' });
    expect(seen[1]!.message.text).toBe('edited');
  });

  test('keeps people and small groups; not bots, channels, big groups or login codes', async () => {
    const { fire, seen, asked } = setup();
    for (const peerId of [10, 11, 777000, -20, -21, -22, -23, -23, -24]) fire('history_multiappend', message(7, { peerId, fromId: peerId < 0 ? 10 : peerId }));
    await settle();
    expect(seen.map((one) => `${one.message.sender} in ${one.message.chatName}`)).toEqual(['Joy B in Joy B', 'Joy B in Family', 'Joy B in Asked Group', 'Joy B in Asked Group']);
    expect(asked).toEqual([23, 24]); // a size is asked for once, and only when it isn't known
  });

  test('the group limit can be changed, and 0 keeps no groups', async () => {
    const big = setup({ groupLimit: 5000 });
    big.fire('history_multiappend', message(7, { peerId: -21 }));
    const none = setup({ groupLimit: 0 });
    none.fire('history_multiappend', message(7, { peerId: -20 }));
    await settle();
    expect(big.log).toEqual(['seen tg:-21:7']);
    expect(none.log).toEqual([]);
  });

  test('skips service, scheduled, unsent and own messages; own ones are kept for testing', async () => {
    const extras: Partial<TelegramMessage>[] = [{ _: 'messageService' }, { pFlags: { is_scheduled: true } }, { mid: 7.0001 }, { pFlags: { out: true } }];
    const usual = setup();
    const testing = setup({ keepOwn: true });
    for (const extra of extras) for (const { fire } of [usual, testing]) fire('history_multiappend', message(7, extra));
    await settle();
    expect(usual.log).toEqual([]);
    expect(testing.seen.map((one) => one.message.sender)).toEqual(['You']);
  });

  test('one unanswered question does not hold up the messages after it', async () => {
    const { scope, fire, log } = setup({ askWaitMs: 10 });
    const getPeer = scope.managers!.appPeersManager.getPeer;
    scope.managers!.appPeersManager.getPeer = (id) => (id === -20 ? new Promise(() => {}) : getPeer(id));
    fire('history_multiappend', message(1, { peerId: -20 }));
    fire('history_multiappend', message(2));
    await settle();
    expect(log).toEqual(['seen tg:10:2']);
  });

  test('stops listening', async () => {
    const { watch, fire, log, listening } = setup();
    fire('history_multiappend', message(5));
    watch.stop();
    await settle();
    expect(log).toEqual([]);
    expect(listening()).toBe(0);
  });

  test('says when the auto-delete timer will remove a message', async () => {
    const { fire, seen } = setup();
    fire('history_multiappend', message(5, { ttl_period: 60 }));
    await settle();
    expect(seen[0]!.message.expiresAt).toBe(1_797_000_060_000);
  });
});

describe('what a Telegram message holds', () => {
  const doc = (document: object, extra: object = {}) => readContent(message(1, { message: '', media: { _: 'messageMediaDocument', document, ...extra } }));

  test('a photo, in its largest size, with its caption', () => {
    const large = { _: 'photoSizeProgressive', type: 'y', w: 1280, h: 960, sizes: [10, 200] };
    const photo = { _: 'photo', sizes: [{ _: 'photoStrippedSize', type: 'i' }, large, { _: 'photoSize', type: 'm', w: 320, h: 240, size: 5 }] };
    expect(readContent(message(1, { media: { _: 'messageMediaPhoto', photo } }))).toEqual({
      type: 'image', text: 'text 1', media: { mimeType: 'image/jpeg', size: 200 }, file: { media: photo, thumb: large, mimeType: 'image/jpeg' },
    });
  });

  test('voice notes, videos, stickers and files', () => {
    expect(doc({ type: 'voice', mime_type: 'audio/ogg', size: 5 }).type).toBe('ptt');
    expect(doc({ type: 'round', mime_type: 'video/mp4', size: 5 }).type).toBe('video');
    expect(doc({ type: 'sticker', mime_type: 'image/webp', size: 5 }).type).toBe('sticker');
    expect(doc({ type: 'sticker', mime_type: 'application/x-tgsticker', size: 5 }).type).toBe('document');
    expect(doc({ type: 'pdf', mime_type: 'application/pdf', file_name: 'a.pdf', size: '5' })).toMatchObject({ type: 'document', media: { fileName: 'a.pdf', size: 5 } });
  });

  test('view-once and very large files are only described', () => {
    expect(doc({ type: 'video', mime_type: 'video/mp4', size: 5 }, { ttl_seconds: 10 })).toMatchObject({ noMedia: 'view-once media is not kept' });
    const large = doc({ type: 'video', mime_type: 'video/mp4', size: 50 * 1024 * 1024 });
    expect(large.noMedia).toBe('too large to keep (50 MB)');
    expect(large.file).toBeUndefined();
  });

  test('a link preview is its text; a place, a contact and a poll are put in words', () => {
    expect(readContent(message(1, { media: { _: 'messageMediaWebPage' } }))).toEqual({ type: 'chat', text: 'text 1' });
    expect(readContent(message(1, { media: { _: 'messageMediaVenue', geo: { lat: 1, long: 2 }, title: 'Cafe' } }))).toEqual({ type: 'location', text: 'Cafe (1, 2)' });
    expect(readContent(message(1, { media: { _: 'messageMediaContact', first_name: 'Al', phone_number: '+1' } }))).toEqual({ type: 'vcard', text: 'Al +1' });
    expect(readContent(message(1, { media: { _: 'messageMediaPoll', poll: { question: { text: 'When?' } } } }))).toEqual({ type: 'poll_creation', text: 'When?' });
  });
});

test('across the page: starts once Telegram Web is ready, hands messages over and downloads their files', async () => {
  const page = window as unknown as { rootScope?: RootScope; appDownloadManager?: unknown };
  installTelegramProbe(window);
  const seen: SeenMessage[] = [];
  const deleted: Deletion[] = [];
  const tap = createTelegramTap(window, { seen: (some) => void seen.push(...some), deleted: (some) => void deleted.push(...some) });
  expect(await tap.start()).toBe('Telegram Web has not loaded yet');

  const { scope, fire } = fakeScope();
  page.rootScope = scope;
  const forgotten: unknown[] = [];
  page.appDownloadManager = { downloadMedia: async () => new Blob(['voice']), forgetDownload: (options: unknown) => void forgotten.push(options) };
  expect(await tap.start({ groupLimit: 200 })).toBeUndefined();
  fire('history_multiappend', message(5, { media: { _: 'messageMediaDocument', document: { type: 'voice', mime_type: 'audio/ogg', size: 5 } } }));
  fire('history_delete', { peerId: 10, msgs: new Set([5]) });
  await settle();
  expect(seen).toMatchObject([{ hasMedia: true, message: { key: 'tg:10:5', type: 'ptt' } }]);
  expect(seen[0]).not.toHaveProperty('file');
  expect(deleted).toEqual([{ key: 'tg:10:5', chatId: 'tg:10', at: expect.any(Number) }]);
  const blob = await tap.media('tg:10:5');
  expect([blob.type, await blob.text(), forgotten.length]).toEqual(['audio/ogg', 'voice', 1]);
  await expect(tap.media('tg:10:5')).rejects.toThrow('no longer known');
  await tap.stop();
});
