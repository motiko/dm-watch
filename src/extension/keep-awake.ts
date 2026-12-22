/**
 * Keeps Chrome from discarding (putting to sleep) the messengers' tabs to
 * save memory: messages that come, and are deleted, while a tab is discarded
 * can't be kept (docs/adr/0007, docs/adr/0008). Chrome forgets this per tab,
 * so it is set again whenever one loads.
 */
const messengerUrls = ['https://web.whatsapp.com/*', 'https://web.telegram.org/k/*'];

/** The parts of `chrome.tabs` it uses. */
export interface TabsApi {
  query(query: { url: string[] }): Promise<{ id?: number; autoDiscardable?: boolean }[]>;
  update(tabId: number, change: { autoDiscardable: boolean }): Promise<unknown>;
  onUpdated: { addListener(listener: (tabId: number, change: { status?: string }) => void): void };
}

export function keepMessengersAwake(tabs: TabsApi = chrome.tabs as unknown as TabsApi): void {
  const apply = async () => {
    for (const tab of await tabs.query({ url: messengerUrls })) {
      if (tab.id !== undefined && tab.autoDiscardable !== false) await tabs.update(tab.id, { autoDiscardable: false }).catch(() => {});
    }
  };
  tabs.onUpdated.addListener((_tabId, change) => {
    if (change.status === 'complete') void apply().catch(() => {});
  });
  void apply().catch(() => {});
}
