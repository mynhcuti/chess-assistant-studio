import { StockfishRunner } from '../engine/stockfish-runner';

const runner = new StockfishRunner();

// Ngăn chặn lỗi WASM unreachable làm treo tài liệu ngầm
window.addEventListener('error', (ev) => {
  if (String(ev?.message || ev?.error?.message || '').includes('unreachable')) {
    ev.preventDefault();
  }
});

window.addEventListener('unhandledrejection', (ev) => {
  if (String(ev?.reason?.message || ev?.reason || '').includes('unreachable')) {
    ev.preventDefault();
  }
});

// 1. Kênh chính: Giao tiếp với Background Service Worker
chrome.runtime?.onMessage?.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== 'novachess_offscreen') return false;

  if (msg.type === 'OFFSCREEN_PING') {
    runner
      .ensureReady(msg.variant)
      .then(() => sendResponse({ success: true, engineName: runner.getEngineName() }))
      .catch((err: Error) => sendResponse({ success: false, error: err.message }));
    return true;
  }

  if (msg.type === 'OFFSCREEN_ANALYZE') {
    const onProgress =
      typeof msg.tabId === 'number' && msg.requestId
        ? (partial: unknown) => {
            chrome.runtime
              .sendMessage({
                target: 'novachess_sw_progress',
                tabId: msg.tabId,
                requestId: msg.requestId,
                result: partial,
              })
              .catch(() => {});
          }
        : undefined;

    runner
      .analyze(msg.fen, msg.config, onProgress)
      .then((result) => sendResponse({ success: true, result }))
      .catch((err: Error) => sendResponse({ success: false, error: err.message }));
    return true;
  }

  if (msg.type === 'OFFSCREEN_STOP') {
    runner.stop('Cancelled');
    sendResponse({ success: true });
    return false;
  }

  return false;
});

// 2. Kênh dự phòng: Giao tiếp trực tiếp với Iframe ẩn của Content Script
window.addEventListener('message', async (ev: MessageEvent) => {
  const data = ev.data;
  if (data?.target !== 'novachess_offscreen') return;

  if (data.type === 'OFFSCREEN_ANALYZE') {
    const sourceWin = ev.source as WindowProxy | null;
    try {
      const result = await runner.analyze(data.fen, data.config, (partial) => {
        sourceWin?.postMessage(
          { target: 'novachess_content', type: 'OFFSCREEN_PROGRESS', id: data.id, result: partial },
          '*',
        );
      });
      sourceWin?.postMessage(
        { target: 'novachess_content', id: data.id, success: true, result },
        '*',
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      sourceWin?.postMessage(
        { target: 'novachess_content', id: data.id, success: false, error: message },
        '*',
      );
    }
  } else if (data.type === 'OFFSCREEN_STOP') {
    runner.stop('Cancelled');
  }
});

try {
  if (window.parent && window.parent !== window) {
    window.parent.postMessage({ target: 'novachess_content', type: 'OFFSCREEN_READY' }, '*');
  }
} catch {
  // Ignore cross-origin frame check
}
