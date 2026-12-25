let native = null; const pages = new Set();
function desk() {
  if (native) return native;
  native = chrome.runtime.connectNative("smooth_fullscreen");
  native.onMessage.addListener(m => { for (const p of pages) p.postMessage(m); });
  native.onDisconnect.addListener(() => { console.log(chrome.runtime.lastError?.message); native = null; for (const p of pages) p.postMessage({ op: "no" }); });
  return native;
}
// The last video is gone: so is the desktop's part, until there is one again.
function leave() { native?.disconnect(); native = null; }
chrome.runtime.onConnect.addListener(p => { pages.add(p); p.onDisconnect.addListener(() => { pages.delete(p); if (!pages.size) leave(); }); p.onMessage.addListener(m => desk().postMessage(m)); });
