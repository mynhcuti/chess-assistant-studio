import type { AnalysisResult, AppConfig } from '../core/types';

export class EngineClient {
  private pendingCancel: (() => void) | null = null;
  private fallbackFrame: HTMLIFrameElement | null = null;
  private frameReady = false;

  async analyze(fen: string, config: Partial<AppConfig>): Promise<AnalysisResult> {
    this.stop();

    try {
      return await this.analyzeViaServiceWorker(fen, config);
    } catch (err) {
      if (err instanceof Error && err.message === 'Cancelled') {
        throw err;
      }
      // Dự phòng sang Iframe ẩn nếu Service Worker tạm ngưng hoặc mất kết nối
      return await this.analyzeViaHiddenIframe(fen, config);
    }
  }

  stop(): void {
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
  ): Promise<AnalysisResult> {
    return new Promise<AnalysisResult>((resolve, reject) => {
      let cancelled = false;
      this.pendingCancel = () => {
        cancelled = true;
        reject(new Error('Cancelled'));
      };

      chrome.runtime.sendMessage(
        { type: 'ANALYZE_POSITION', fen, config },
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
  ): Promise<AnalysisResult> {
    const frame = this.ensureFallbackIframe();
    const reqId = `nc_${Math.random().toString(36).slice(2, 10)}`;

    return new Promise<AnalysisResult>((resolve, reject) => {
      let settled = false;

      const onMessage = (ev: MessageEvent) => {
        if (ev.data?.target !== 'novachess_content') return;
        if (ev.data?.type === 'OFFSCREEN_READY') {
          this.frameReady = true;
          return;
        }
        if (ev.data?.id !== reqId) return;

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
        setTimeout(postJob, 300);
      }

      setTimeout(() => {
        if (!settled) {
          settled = true;
          window.removeEventListener('message', onMessage);
          reject(new Error('Quá thời gian phản hồi từ động cơ dự phòng.'));
        }
      }, (config.movetime ?? 1400) + 4500);
    });
  }
}
