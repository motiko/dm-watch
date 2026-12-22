import { expect, test } from 'vitest';
import type { ProbeOptions, TapEvents } from '../core/kept/probe-channel';
import { createMessageKeeper } from './message-keeper';

const settle = () => new Promise((resolve) => setTimeout(resolve, 40));

function setup(problems: string[] = []) {
  const starts: ProbeOptions[] = [];
  const sent: string[] = [];
  const statuses: boolean[] = [];
  let events!: TapEvents;
  const keeper = createMessageKeeper({
    statusKey: 'unused',
    retryMs: 1,
    setStatus: (status) => void statuses.push(status.ok),
    tap(given) {
      events = given;
      return {
        async start(options = {}) { starts.push(options); return problems.shift(); },
        async stop() { sent.push('stop'); },
        async media(key) { if (key === 'bad') throw new Error('gone'); return new Blob(['x']); },
      };
    },
    async send(request) {
      const { type, media } = request as { type: string; media?: { failed?: string } };
      // Storing a message takes longer than marking one deleted.
      if (type === 'kept/seen') await new Promise((resolve) => setTimeout(resolve, 10));
      sent.push(media ? `${type} ${media.failed ?? 'file'}` : type);
      return { ok: true, want: ['good', 'bad'] } as never;
    },
  });
  return { keeper, starts, sent, statuses, events: () => events };
}

test('stores a message before marking it deleted, and sends its media or why there is none', async () => {
  const { sent, events } = setup();
  events().seen([]);
  events().deleted([]);
  await settle();
  expect(sent.filter((type) => type !== 'kept/media file' && type !== 'kept/media gone')).toEqual(['kept/seen', 'kept/deleted']);
  expect(sent).toEqual(expect.arrayContaining(['kept/media file', 'kept/media gone']));
});

test('tries again until the page is ready, and restarts only when an option changed', async () => {
  const { keeper, starts, sent, statuses } = setup(['not yet']);
  keeper.setKeeping(true, { groupLimit: 200 });
  await settle();
  expect([starts.length, statuses]).toEqual([2, [false, true]]);
  keeper.setKeeping(true, { groupLimit: 200 });
  await settle();
  expect(starts.length).toBe(2);
  keeper.setKeeping(true, { groupLimit: 5 });
  await settle();
  expect([starts.at(-1), sent]).toEqual([{ groupLimit: 5 }, ['stop']]);
  keeper.setKeeping(false, { groupLimit: 5 });
  expect(statuses.at(-1)).toBe(false);
});
