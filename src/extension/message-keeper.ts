/**
 * The content script's side of keeping messages, the same for every
 * messenger (docs/adr/0007, docs/adr/0008): starts the page's Message Probe
 * while keeping is on, and passes what it hands over to the background
 * worker, media one file at a time.
 */
import type { MessageTap, ProbeOptions, TapEvents } from '../core/kept/probe-channel';
import type { ProbeStatus } from './kept-store';
import type { KeptDeletedRequest, KeptMediaRequest, KeptSeenRequest } from './messages';

/** Asks the background worker; rejects unless it answers `ok`. */
export async function sendKept<T extends { ok?: boolean; error?: string }>(request: object): Promise<T> {
  const answer = (await chrome.runtime.sendMessage(request)) as T | undefined;
  if (!answer?.ok) throw new Error(answer?.error ?? 'the extension did not answer');
  return answer;
}

/** A blob's bytes as base64, for a runtime message (JSON only). */
export async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export interface MessageKeeper {
  /** Keeps messages while `on`; changed options restart the probe. */
  setKeeping(on: boolean, options?: ProbeOptions): void;
}

export function createMessageKeeper(deps: {
  tap(events: TapEvents): MessageTap;
  /** Where in `chrome.storage.local` the options page reads whether the probe works. */
  statusKey: string;
  send?: typeof sendKept;
  setStatus?: (status: Omit<ProbeStatus, 'at'>) => void;
  retryMs?: number;
}): MessageKeeper {
  const send = deps.send ?? sendKept;
  const status = deps.setStatus ?? ((value) => void chrome.storage.local.set({ [deps.statusKey]: { ...value, at: Date.now() } }));
  const mediaQueue: string[] = [];
  let fetching = false;
  async function fetchMedia() {
    if (fetching) return;
    fetching = true;
    try {
      for (let key = mediaQueue.shift(); key !== undefined; key = mediaQueue.shift()) {
        let media: KeptMediaRequest['media'];
        try {
          const blob = await tap.media(key);
          media = { base64: await blobToBase64(blob), mimeType: blob.type || 'application/octet-stream' };
        } catch (error) {
          media = { failed: error instanceof Error ? error.message : String(error) };
        }
        const request: KeptMediaRequest = { type: 'kept/media', key, media };
        await send(request).catch(() => {});
      }
    } finally {
      fetching = false;
    }
  }
  // In order, so a deletion is never handled before the message it deletes is stored.
  let handing: Promise<unknown> = Promise.resolve();
  const inOrder = (work: () => Promise<unknown>) => void (handing = handing.then(work).catch(() => {}));
  const tap = deps.tap({
    seen(seen) {
      const request: KeptSeenRequest = { type: 'kept/seen', seen };
      inOrder(async () => {
        const { want } = await send<{ ok: boolean; want?: string[] }>(request);
        for (const key of want ?? []) if (!mediaQueue.includes(key)) mediaQueue.push(key);
        void fetchMedia();
      });
    },
    deleted(deletions) {
      const request: KeptDeletedRequest = { type: 'kept/deleted', deletions };
      inOrder(() => send(request));
    },
  });

  let keeping = false;
  let options: ProbeOptions = {};
  let retry: ReturnType<typeof setTimeout> | undefined;
  async function start() {
    clearTimeout(retry);
    if (!keeping) return;
    const problem = await tap.start(options);
    if (!keeping) return;
    status(problem ? { ok: false, detail: problem } : { ok: true });
    // The page loads its message store some seconds after itself.
    if (problem) retry = setTimeout(() => void start(), deps.retryMs ?? 5_000);
  }

  return {
    setKeeping(on, next = {}) {
      const same = JSON.stringify(next) === JSON.stringify(options);
      if (on === keeping && same) return;
      const restart = on && keeping;
      keeping = on;
      options = next;
      if (restart) void tap.stop().then(() => start());
      else if (on) void start();
      else {
        clearTimeout(retry);
        void tap.stop();
        status({ ok: false, detail: 'keeping is off' });
      }
    },
  };
}
