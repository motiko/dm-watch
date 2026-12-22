import { selectors } from './selectors';

/** WhatsApp Web's page doesn't look the way the extension expects (it may have changed). */
export class PageNotRecognisedError extends Error {
  constructor(what: string) {
    super(`WhatsApp Web's page was not recognised: ${what}`);
    this.name = 'PageNotRecognisedError';
  }
}

/** The open Chat's name, from its header; undefined when no Chat is open. */
export function openChatName(doc: Document): string | undefined {
  const spans = Array.from(doc.querySelectorAll(`${selectors.chatHeader} ${selectors.chatHeaderText}`));
  return spans.map((span) => span.textContent?.trim() ?? '').find((text) => text !== '');
}

/**
 * The element that scrolls the message list. WhatsApp Web gives it only a
 * generated class name, so it is found as the tallest scrolling element in
 * the conversation pane (the message box can scroll too, but is short).
 */
export function messageScroller(doc: Document): HTMLElement {
  const pane = doc.querySelector(selectors.conversationPane);
  if (!pane) throw new PageNotRecognisedError(`the conversation pane (${selectors.conversationPane}) is missing`);
  const view = doc.defaultView!;
  let tallest: HTMLElement | undefined;
  for (const element of pane.querySelectorAll<HTMLElement>('*')) {
    const { overflowY } = view.getComputedStyle(element);
    if (overflowY !== 'auto' && overflowY !== 'scroll') continue;
    if (!tallest || element.clientHeight > tallest.clientHeight) tallest = element;
  }
  if (!tallest) throw new PageNotRecognisedError('the scrolling container of the message list is missing');
  return tallest;
}
