import { DEFAULT_CONFIG } from '../core/storage';

let creatingOffscreen: Promise<void> | null = null;

async function ensureOffscreenDocument(): Promise<void> {
  if (!chrome.offscreen) return;

  if (chrome.offscreen.hasDocument && (await chrome.offscreen.hasDocument())) {
    return;
  }

  if (creatingOffscreen) {
    await creatingOffscreen;
    return;
  }

  creatingOffscreen = chrome.offscreen
    .createDocument({
      url: 'offscreen.html',
      reasons: [chrome.offscreen.Reason.WORKERS],
      justification: 'Chạy Web Worker Stockfish WASM để phân tích thế cờ thời gian thực.',
    })
    .catch((err: Error) => {
      if (!err?.message?.includes('Only a single offscreen document')) {
        throw err;
      }
    })
    .finally(() => {
      creatingOffscreen = null;
    });

  await creatingOffscreen;
}

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get();
  if (Object.keys(existing).length === 0) {
    await chrome.storage.local.set(DEFAULT_CONFIG);
  }
  ensureOffscreenDocument().catch(() => {});
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.target === 'novachess_offscreen') return false;

  if (msg?.target === 'novachess_sw_progress') {
    if (typeof msg.tabId === 'number') {
      chrome.tabs
        .sendMessage(msg.tabId, {
          type: 'ANALYSIS_PROGRESS',
          requestId: msg.requestId,
          result: msg.result,
        })
        .catch(() => {});
    }
    return false;
  }

  if (msg?.type === 'PING_ENGINE') {
    (async () => {
      try {
        await ensureOffscreenDocument();
        const res = await chrome.runtime.sendMessage({
          target: 'novachess_offscreen',
          type: 'OFFSCREEN_PING',
          variant: msg.variant,
        });
        sendResponse(res ?? { success: true });
      } catch (err) {
        sendResponse({
          success: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })();
    return true;
  }

  if (msg?.type === 'ANALYZE_POSITION') {
    (async () => {
      try {
        await ensureOffscreenDocument();
        const res = await chrome.runtime.sendMessage({
          target: 'novachess_offscreen',
          type: 'OFFSCREEN_ANALYZE',
          fen: msg.fen,
          config: msg.config,
          requestId: msg.requestId,
          tabId: sender.tab?.id,
        });
        sendResponse(res);
      } catch (err) {
        sendResponse({
          success: false,
          fallbackToIframe: true,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })();
    return true;
  }

  if (msg?.type === 'STOP_ANALYSIS') {
    chrome.runtime
      .sendMessage({ target: 'novachess_offscreen', type: 'OFFSCREEN_STOP' })
      .catch(() => {});
    sendResponse({ success: true });
    return false;
  }

  if (msg?.type === 'LLM_HTTP_FETCH') {
    (async () => {
      try {
        const res = await fetch(String(msg.url), {
          method: msg.method ?? 'GET',
          headers: msg.headers ?? {},
          body: msg.body,
        });
        const bodyText = await res.text();
        sendResponse({
          ok: res.ok,
          status: res.status,
          bodyText,
        });
      } catch (err) {
        sendResponse({
          ok: false,
          status: 0,
          bodyText: '',
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })();
    return true;
  }

  return false;
});
