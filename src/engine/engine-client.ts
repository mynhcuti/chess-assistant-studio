import type { AnalysisResult, AppConfig } from '../core/types';

export class EngineClient {
  private pendingCancel: (() => void) | null = null;
  private activeRequestId: string | null = null;
  private activeProgressCb: ((partial: AnalysisResult) => void) | null = null;
  private fallbackFrame: HTMLIFrameElement | null = null;
  private frameReady = false;

  constructor() {
    if (globalThis.chrome?.runtime?.onMessage) {
      chrome.runtime.onMessage.addListener((msg) => {
        if (
          msg?.type === 'ANALYSIS_PROGRESS' &&
          msg.requestId &&
          msg.requestId === this.activeRequestId &&
          msg.result &&
          this.activeProgressCb
        ) {
          this.activeProgressCb(msg.result as AnalysisResult);
        }
        return false;
      });
    }
  }

  async analyze(
    fen: string,
    config: Partial<AppConfig>,
    onProgress?: (partial: AnalysisResult) => void,
  ): Promise<AnalysisResult> {
    // Hủy Promise cũ cục bộ (StockfishRunner ở Offscreen sẽ tự dừng job trước đó ngay lập tức)
    if (this.pendingCancel) {
      this.pendingCancel();
      this.pendingCancel = null;
    }

    const requestId = `nc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    this.activeRequestId = requestId;
    this.activeProgressCb = onProgress ?? null;

    try {
      return await this.analyzeViaServiceWorker(fen, config, requestId);
    } catch (err) {
      if (err instanceof Error && err.message === 'Cancelled') {
        throw err;
      }
      // Dự phòng sang Iframe ẩn nếu Service Worker tạm ngưng hoặc mất kết nối
      return await this.analyzeViaHiddenIframe(fen, config, requestId, onProgress);
    } finally {
      if (this.activeRequestId === requestId) {
        this.activeRequestId = null;
        this.activeProgressCb = null;
      }
    }
  }

  stop(): void {
    this.activeRequestId = null;
    this.activeProgressCb = null;
    if (this.pendingCancel) {
      this.pendingCancel();
      this.pendingCancel = null;
    }
    try {
      chrome.runtime?.sendMessage?.({ type: 'STOP_ANALYSIS' })?.catch?.(() => {});
    } catch {
      // Ignore
    }
    try {
      this.fallbackFrame?.contentWindow?.postMessage(
        { target: 'novachess_offscreen', type: 'OFFSCREEN_STOP' },
        '*',
      );
    } catch {
      // Ignore
    }
  }

  private analyzeViaServiceWorker(
    fen: string,
    config: Partial<AppConfig>,
    requestId: string,
  ): Promise<AnalysisResult> {
    return new Promise<AnalysisResult>((resolve, reject) => {
      let cancelled = false;
      this.pendingCancel = () => {
        cancelled = true;
        reject(new Error('Cancelled'));
      };

      chrome.runtime.sendMessage(
        { type: 'ANALYZE_POSITION', fen, config, requestId },
        (response) => {
          if (cancelled) return;
          this.pendingCancel = null;

          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          if (!response || !response.success) {
            reject(new Error(response?.error || 'Không nhận được kết quả từ động cơ.'));
            return;
          }
          resolve(response.result as AnalysisResult);
        },
      );
    });
  }

  private ensureFallbackIframe(): HTMLIFrameElement {
    if (this.fallbackFrame && this.fallbackFrame.isConnected) {
      return this.fallbackFrame;
    }
    const frame = document.createElement('iframe');
    frame.id = 'novachess-offscreen-bridge';
    frame.src = chrome.runtime.getURL('offscreen.html');
    frame.style.cssText =
      'position:fixed;top:-9999px;left:-9999px;width:1px;height:1px;border:0;opacity:0;pointer-events:none;';
    frame.addEventListener('load', () => {
      this.frameReady = true;
    });
    (document.body || document.documentElement).appendChild(frame);
    this.fallbackFrame = frame;
    return frame;
  }

  private analyzeViaHiddenIframe(
    fen: string,
    config: Partial<AppConfig>,
    reqId: string,
    onProgress?: (partial: AnalysisResult) => void,
  ): Promise<AnalysisResult> {
    const frame = this.ensureFallbackIframe();

    return new Promise<AnalysisResult>((resolve, reject) => {
      let settled = false;

      const onMessage = (ev: MessageEvent) => {
        if (ev.data?.target !== 'novachess_content') return;
        if (ev.data?.type === 'OFFSCREEN_READY') {
          this.frameReady = true;
          return;
        }
        if (ev.data?.id !== reqId) return;

        if (ev.data?.type === 'OFFSCREEN_PROGRESS') {
          if (!settled && ev.data.result && onProgress) {
            onProgress(ev.data.result as AnalysisResult);
          }
          return;
        }

        settled = true;
        window.removeEventListener('message', onMessage);
        this.pendingCancel = null;

        if (ev.data.success) {
          resolve(ev.data.result as AnalysisResult);
        } else {
          reject(new Error(ev.data.error || 'Lỗi tính toán trên Iframe dự phòng.'));
        }
      };

      this.pendingCancel = () => {
        settled = true;
        window.removeEventListener('message', onMessage);
        reject(new Error('Cancelled'));
      };

      window.addEventListener('message', onMessage);

      const postJob = () => {
        if (settled) return;
        frame.contentWindow?.postMessage(
          { target: 'novachess_offscreen', type: 'OFFSCREEN_ANALYZE', id: reqId, fen, config },
          '*',
        );
      };

      if (this.frameReady) {
        postJob();
      } else {
        frame.addEventListener('load', postJob, { once: true });
        setTimeout(postJob, 250);
      }

      setTimeout(() => {
        if (!settled) {
          settled = true;
          window.removeEventListener('message', onMessage);
          reject(new Error('Quá thời gian phản hồi từ động cơ dự phòng.'));
        }
      }, (config.movetime ?? 550) + 4500);
    });
  }
}
