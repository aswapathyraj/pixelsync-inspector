import { ChromeContentClient, ChromeContentScriptInjector } from '@/background/content-client';
import { SessionManager } from '@/background/session-manager';
import { createActionInvokedSignal } from '@/core/contracts/messages';
import { restrictStorageToTrustedContexts } from '@/infrastructure/storage/storage-access';

// Settings remain available only to extension pages and this service worker.
void restrictStorageToTrustedContexts(chrome.storage.local).catch(() => undefined);

const sessionManager = new SessionManager({
  runtimeId: chrome.runtime.id,
  tabs: chrome.tabs,
  injector: new ChromeContentScriptInjector(),
  contentClient: new ChromeContentClient(),
});

chrome.runtime.onConnect.addListener((port) => {
  sessionManager.handlePanelPort(port);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const reply = sessionManager.handleRuntimeMessage(message, sender);
  if (reply === null) {
    return undefined;
  }
  sendResponse(reply);
  return false;
});

chrome.tabs.onActivated.addListener((activeInfo) => {
  sessionManager.handleTabActivated(activeInfo);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  sessionManager.handleTabUpdated(tabId, changeInfo);
});

chrome.tabs.onRemoved.addListener((tabId) => {
  sessionManager.handleTabRemoved(tabId);
});

chrome.action.onClicked.addListener((tab) => {
  if (tab.id === undefined) {
    return;
  }
  void openPanelAndSignal(tab.id);
});

async function openPanelAndSignal(tabId: number): Promise<void> {
  try {
    await chrome.sidePanel.open({ tabId });
  } catch {
    // The side panel cannot be opened on some surfaces; Chrome surfaces its own error UI.
    return;
  }
  try {
    // If a panel is already open, this makes it reconnect; if not, there is no receiver to notify.
    await chrome.runtime.sendMessage(createActionInvokedSignal());
  } catch {
    // No open panel is listening yet; a newly opened panel connects automatically on mount.
  }
}
