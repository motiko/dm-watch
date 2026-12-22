/**
 * How a Message Probe (in a messenger page's own world) and the content
 * script talk: `window.postMessage`, on a channel of the messenger's own.
 * The probe side is `serveProbe`, the content script's side the Message Tap
 * (`createProbeTap`). See docs/adr/0007 and docs/adr/0008.
 */
import type { Deletion, KeptMessage } from './kept-message';

export interface ProbeOptions {
  /** Keep the user's own messages too (testing). */
  keepOwn?: boolean;
  /** Telegram: groups with more members than this are not kept. */
  groupLimit?: number;
}

export interface SeenMessage {
  message: KeptMessage;
  hasMedia: boolean;
  noMedia?: string;
}

type Request = { kind: 'start'; id: number; options: ProbeOptions } | { kind: 'stop'; id: number } | { kind: 'media'; id: number; key: string };

/** Probe → content script, unasked. */
export type ProbeEvent = { kind: 'seen'; seen: SeenMessage[] } | { kind: 'deleted'; deletions: Deletion[] };

export function emitFromProbe(win: Window, channel: string, event: ProbeEvent): void {
  win.postMessage({ channel, to: 'tap', event }, '*');
}

export interface ProbeHandlers {
  /** Starts listening; returns why it can't (yet). */
  start(options: ProbeOptions): string | undefined;
  stop(): void;
  media(key: string): Promise<Blob>;
}

/** Answers the content script's requests, in the page's world. */
export function serveProbe(win: Window, channel: string, probe: ProbeHandlers): void {
  win.addEventListener('message', (event) => {
    const data = event.data as { channel?: string; to?: string; request?: Request } | undefined;
    if (event.origin !== win.origin || data?.channel !== channel || data.to !== 'probe' || !data.request) return;
    const request = data.request;
    const answer = (body: Record<string, unknown>) => win.postMessage({ channel, to: 'tap', id: request.id, ...body }, '*');
    switch (request.kind) {
      case 'start': {
        const problem = probe.start(request.options ?? {});
        answer(problem ? { problem } : { started: true });
        return;
      }
      case 'stop':
        probe.stop();
        answer({});
        return;
      case 'media':
        probe.media(request.key).then(
          (blob) => answer({ blob }),
          (error: unknown) => answer({ error: error instanceof Error ? error.message : String(error) }),
        );
        return;
    }
  });
}

type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never;

/** The content script's side of the Message Probe. */
export interface MessageTap {
  /** Starts the probe (keeping the user's own messages too, if `keepOwn`); resolves with why it couldn't (the page not loaded yet, or changed), or undefined. */
  start(options?: ProbeOptions): Promise<string | undefined>;
  stop(): Promise<void>;
  /** A message's media, downloaded and decrypted. */
  media(key: string): Promise<Blob>;
}

export interface TapEvents {
  seen(seen: SeenMessage[]): void;
  deleted(deletions: Deletion[]): void;
}

export function createProbeTap(win: Window, channel: string, events: TapEvents, options: { answerWaitMs?: number; site: string }): MessageTap {
  const answerWaitMs = options.answerWaitMs ?? 2_000;
  let nextId = 1;

  win.addEventListener('message', (event: MessageEvent) => {
    const data = event.data as { channel?: string; to?: string; event?: ProbeEvent } | undefined;
    if (event.origin !== win.origin || data?.channel !== channel || data.to !== 'tap' || !data.event) return;
    if (data.event.kind === 'seen') events.seen(data.event.seen);
    else if (data.event.kind === 'deleted') events.deleted(data.event.deletions);
  });

  function ask(request: WithoutId<Request>, waitMs = answerWaitMs): Promise<Record<string, unknown> | undefined> {
    const id = nextId++;
    return new Promise((resolve) => {
      const done = (value: Record<string, unknown> | undefined) => {
        win.removeEventListener('message', listen);
        win.clearTimeout(timer);
        resolve(value);
      };
      const listen = (event: MessageEvent) => {
        const data = event.data as { channel?: string; to?: string; id?: number } | undefined;
        if (event.origin === win.origin && data?.channel === channel && data.to === 'tap' && data.id === id) done(data as Record<string, unknown>);
      };
      win.addEventListener('message', listen);
      const timer = win.setTimeout(() => done(undefined), waitMs);
      win.postMessage({ channel, to: 'probe', request: { ...request, id } }, '*');
    });
  }

  return {
    async start(start = {}) {
      const answer = await ask({ kind: 'start', options: start });
      if (!answer) return `the Message Probe in ${options.site} did not answer; reload ${options.site}`;
      return answer.started ? undefined : String(answer.problem ?? 'the Message Probe did not start');
    },
    async stop() {
      await ask({ kind: 'stop' });
    },
    async media(key) {
      const answer = await ask({ kind: 'media', key }, 120_000);
      const blob = answer?.blob;
      if (blob && typeof (blob as Blob).arrayBuffer === 'function') return blob as Blob;
      throw new Error(answer?.error ? String(answer.error) : 'the Message Probe did not answer');
    },
  };
}
