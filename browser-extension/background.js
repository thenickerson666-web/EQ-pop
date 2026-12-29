// A click on the icon starts listening to this tab, a second click on the same tab stops
async function current() {
  const [doc] = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  return doc ? Number(new URL(doc.documentUrl).hash.slice(1)) : null;
}

async function mark(tabId, on) {
  try {
    await chrome.action.setBadgeText({ tabId, text: on ? 'ON' : '' });
    if (on) await chrome.action.setBadgeBackgroundColor({ tabId, color: '#b51d14' });
  } catch {
    // the tab is already closed
  }
}

chrome.action.onClicked.addListener(async (tab) => {
  const listening = await current();
  if (listening !== null) {
    await chrome.offscreen.closeDocument();
    await mark(listening, false);
    if (listening === tab.id) return;
  }
  try {
    const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
    await chrome.offscreen.createDocument({
      url: `offscreen.html#${tab.id}`,
      reasons: ['USER_MEDIA'],
      justification: 'Read the sound of the chosen tab',
    });
    await chrome.runtime.sendMessage({ type: 'listen', streamId });
    await mark(tab.id, true);
  } catch (e) {
    console.error('Не получилось взять звук вкладки:', e.message);
  }
});

chrome.runtime.onMessage.addListener((m) => {
  if (m.type === 'ended') current().then(async (tabId) => {
    if (tabId === null) return;
    await chrome.offscreen.closeDocument();
    await mark(tabId, false);
  });
});
