import { expect, test } from 'vitest';
import { keepMessengersAwake, type TabsApi } from './keep-awake';

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

test('messenger tabs are kept from being discarded, now and when one loads; a tab gone meanwhile does no harm', async () => {
  const open = [{ id: 1, autoDiscardable: true }, { id: 2, autoDiscardable: false }, { id: 3, autoDiscardable: true }];
  const updated: number[] = [];
  let loaded!: (tabId: number, change: { status?: string }) => void;
  const tabs: TabsApi = {
    query: async () => open,
    async update(id, change) {
      updated.push(id);
      if (id === 1) throw new Error('No tab with id: 1');
      open.find((tab) => tab.id === id)!.autoDiscardable = change.autoDiscardable;
    },
    onUpdated: { addListener: (listener) => void (loaded = listener) },
  };
  keepMessengersAwake(tabs);
  await settle();
  expect(updated).toEqual([1, 3]);
  open.push({ id: 4, autoDiscardable: true });
  loaded(4, { status: 'loading' });
  await settle();
  expect(updated).toEqual([1, 3]);
  loaded(4, { status: 'complete' });
  await settle();
  expect(updated).toEqual([1, 3, 1, 4]);
});
