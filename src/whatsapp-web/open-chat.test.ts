import { afterEach, expect, test } from 'vitest';
import { messageScroller, openChatName, PageNotRecognisedError } from './open-chat';
import { loadSnapshot } from './testing/load-snapshot';
import groupChat from './fixtures/group-chat.html?raw';

afterEach(() => document.querySelectorAll('iframe').forEach((frame) => frame.remove()));

test('reads the open Chat\'s name, and finds what scrolls its messages', async () => {
  const doc = await loadSnapshot(groupChat);
  expect(openChatName(doc)).toBe('Group Chat B');
  expect(messageScroller(doc).querySelector('[data-id]')).not.toBeNull();
});

test('without an open Chat there is no name, and looking for its messages says what is missing', async () => {
  const doc = await loadSnapshot('<!doctype html><html><body><p>Not a Chat</p></body></html>');
  expect(openChatName(doc)).toBeUndefined();
  expect(() => messageScroller(doc)).toThrow(PageNotRecognisedError);
});
