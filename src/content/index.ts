import { BoardObserver, createPlatformAdapter } from '../adapters/board-observer';
import { EngineClient } from '../engine/engine-client';
import { getConfig, subscribeConfig, updateConfig } from '../core/storage';
import { clearCoachCache } from '../core/llm-coach';
import type { AnalysisResult, AppConfig, MoveReview } from '../core/types';
import { BoardOverlay } from '../ui/board-overlay';
import { HudWidget } from '../ui/hud-widget';
import { executeHumanMove } from '../ui/human-mover';
import { GameReviewEngine } from '../core/game-review-engine';

async function bootNovaChess(): Promise<void> {
  // Tránh khởi tạo trùng lặp nếu script được nạp nhiều lần
  if ((window as unknown as Record<string, boolean>).__NOVACHESS_ACTIVE__) return;
  (window as unknown as Record<string, boolean>).__NOVACHESS_ACTIVE__ = true;

  let config: AppConfig = await getConfig();
  const adapter = createPlatformAdapter();
  const observer = new BoardObserver(adapter);
  const engine = new EngineClient();
  const overlay = new BoardOverlay();

  let currentJobId = 0;
  let lastResult: AnalysisResult | null = null;
  let autoMoveInProgress = false;
  let isReviewingGame = false;
  const reviewEngine = new GameReviewEngine(engine);

  const triggerAnalysis = async (forcedFen?: string) => {
    const boardEl = observer.getBoardElement();
    if (!boardEl) {
      hud.setStatus('Đang tìm bàn cờ trên trang...');
      return;
    }

    overlay.attach(boardEl);

    if (!config.enabled) {
      engine.stop();
      overlay.hideAll();
      hud.setStatus('Đã tạm tắt');
      return;
    }

    const fen = forcedFen ?? observer.getCurrentFen();
    if (!fen) {
      hud.setStatus('Chưa đọc được trạng thái quân cờ...');
      return;
    }

    const jobId = ++currentJobId;
    const detectedColorBefore = adapter.getUserColor(boardEl);
    hud.setDetectedUserColor(detectedColorBefore);

    const fenTurn = (fen.trim().split(/\s+/)[1] as 'w' | 'b') || 'w';
    const isMyTurnNow = fenTurn === hud.getEffectiveUserColor();

    // Xóa ngay mũi tên cũ khi sang lượt đối phương để không gây nhầm lẫn
    if (!isMyTurnNow) {
      overlay.clearArrows();
      hud.setStatus('Đang chờ đối phương...');
    } else {
      hud.setStatus('Đang phân tích nước đi...');
    }

    // Lượt đối phương chỉ cần quét siêu nhẹ (~40 ms) để cập nhật Eval Bar & giữ Stockfish luôn rảnh cho lượt bạn
    const effectiveConfig: AppConfig = isMyTurnNow
      ? config
      : {
          ...config,
          depth: Math.min(10, config.depth),
          movetime: 160,
          multiPv: 1,
        };

    const renderSnapshot = (result: AnalysisResult, isPartial: boolean) => {
      if (jobId !== currentJobId || !config.enabled) return;
      lastResult = result;
      const flipped = adapter.isFlipped(boardEl);
      const detectedUserColor = adapter.getUserColor(boardEl);
      hud.presentAnalysis(result, detectedUserColor, isPartial);

      const effectiveSide = hud.getEffectiveUserColor();
      const isMyTurn = result.turn === effectiveSide;
      const allowArrows =
        isMyTurn && (config.operationMode !== 'coach' || hud.isCoachHintRevealed());

      overlay.render(result, config, flipped, allowArrows);
    };

    try {
      const result = await engine.analyze(
        fen,
        effectiveConfig,
        isMyTurnNow ? (partial) => renderSnapshot(partial, true) : undefined,
      );
      if (jobId !== currentJobId || !config.enabled) return;

      renderSnapshot(result, false);

      const effectiveSide = hud.getEffectiveUserColor();
      const isMyTurn = result.turn === effectiveSide;
      const latestFen = observer.getCurrentFen();

      if (
        isMyTurn &&
        config.operationMode === 'auto' &&
        !autoMoveInProgress &&
        (!latestFen || latestFen.split(' ')[0] === result.fen.split(' ')[0])
      ) {
        autoMoveInProgress = true;
        try {
          await executeHumanMove({
            adapter,
            boardEl,
            uci: result.bestMove,
            turn: result.turn,
            delayMin: config.delayMin,
            delayMax: config.delayMax,
          });
        } finally {
          autoMoveInProgress = false;
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'Cancelled') return;
      hud.setStatus(err instanceof Error ? err.message : 'Lỗi phân tích');
    }
  };

  const hud = new HudWidget({
    config,
    onReanalyze: () => observer.forceCheck(),
    onPlayMove: async (uci: string) => {
      const boardEl = observer.getBoardElement();
      if (!boardEl || !lastResult) return;
      await executeHumanMove({
        adapter,
        boardEl,
        uci,
        turn: lastResult.turn,
        delayMin: 80,
        delayMax: 180,
        immediate: true,
      });
    },
    onRevealHintChange: (revealed: boolean) => {
      overlay.refreshWithConfig(config, revealed);
    },
    onRequestGameReview: async () => {
      const history = adapter.scrapeMoveHistory ? adapter.scrapeMoveHistory() : [];
      if (history.length === 0) {
        hud.setStatus('Chưa có nước đi nào để đánh giá.');
        return;
      }
      isReviewingGame = true;
      hud.setStatus('Đang đánh giá toàn bộ ván đấu...');
      try {
        const report = await reviewEngine.analyzeGame({
          sanMoves: history,
          config,
          onProgress: (p) => {
            hud.setStatus(`Đang review: ${p.percent}% (${p.currentSan})`);
          },
        });
        hud.showGameReview(report);
      } catch (err) {
        isReviewingGame = false;
        hud.setStatus(err instanceof Error ? err.message : 'Lỗi khi review ván');
      }
    },
    onReviewSelectMove: (move: MoveReview) => {
      const flipped = adapter.isFlipped(observer.getBoardElement() || document.body);
      overlay.renderSingleMoveReview(move, flipped);
    },
  });

  hud.setPlatformLabel(adapter.platform);

  observer.onPositionChange(({ fen, boardEl, isNewGame }) => {
    overlay.attach(boardEl);
    if (isNewGame) {
      isReviewingGame = false;
      reviewEngine.cancel();
      clearCoachCache();
      hud.resetForNewGame();
    }
    if (isReviewingGame && hud.isReviewModalOpen()) {
      return;
    }
    isReviewingGame = false;
    triggerAnalysis(fen);
  });

  observer.start();

  // Theo dõi thay đổi cấu hình thời gian thực
  subscribeConfig((nextCfg) => {
    const prevVariant = config.engineVariant;
    const prevDepth = config.depth;
    const prevMovetime = config.movetime;
    const prevStyle = config.thinkingStyle;
    const prevMultiPv = config.multiPv;
    const prevEnabled = config.enabled;

    config = nextCfg;
    hud.syncConfig(config);

    if (!config.enabled) {
      engine.stop();
      overlay.hideAll();
      return;
    }

    if (
      !prevEnabled ||
      prevVariant !== config.engineVariant ||
      prevDepth !== config.depth ||
      prevMovetime !== config.movetime ||
      prevStyle !== config.thinkingStyle ||
      prevMultiPv !== config.multiPv
    ) {
      observer.forceCheck();
    } else if (lastResult) {
      const effectiveSide = hud.getEffectiveUserColor();
      const isMyTurn = lastResult.turn === effectiveSide;
      const allowArrows =
        isMyTurn && (config.operationMode !== 'coach' || hud.isCoachHintRevealed());
      overlay.refreshWithConfig(config, allowArrows);
    }
  });

  // Phím tắt nhanh cho người chơi: Alt+A (Bật/tắt mũi tên), Alt+H (Ẩn/hiện bảng), Alt+Space (Đi ngay)
  window.addEventListener('keydown', (ev: KeyboardEvent) => {
    const tag = (ev.target as HTMLElement)?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || (ev.target as HTMLElement)?.isContentEditable) {
      return;
    }

    if (ev.altKey && ev.code === 'KeyA') {
      ev.preventDefault();
      updateConfig({ showArrows: !config.showArrows });
    } else if (ev.altKey && ev.code === 'KeyH') {
      ev.preventDefault();
      hud.toggleVisibility();
    } else if (ev.altKey && ev.code === 'Space') {
      ev.preventDefault();
      const boardEl = observer.getBoardElement();
      if (boardEl && lastResult && lastResult.turn === hud.getEffectiveUserColor()) {
        executeHumanMove({
          adapter,
          boardEl,
          uci: lastResult.bestMove,
          turn: lastResult.turn,
          delayMin: 60,
          delayMax: 150,
          immediate: true,
        });
      }
    }
  });

  // Nhận lệnh từ cửa sổ Popup
  chrome.runtime?.onMessage?.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'PING_TAB') {
      const boardEl = observer.getBoardElement();
      sendResponse({
        alive: true,
        platform: adapter.platform,
        hasBoard: Boolean(boardEl),
        fen: observer.getCurrentFen(),
      });
      return false;
    }
    if (msg?.type === 'REANALYZE') {
      observer.forceCheck();
      sendResponse({ ok: true });
      return false;
    }
    if (msg?.type === 'SHOW_HUD') {
      updateConfig({ showHud: true });
      sendResponse({ ok: true });
      return false;
    }
    return false;
  });

  // Theo dõi chuyển trang SPA (Chess.com / Lichess đổi ván không tải lại trang)
  let lastHref = window.location.href;
  setInterval(() => {
    if (window.location.href !== lastHref) {
      lastHref = window.location.href;
      clearCoachCache();
      setTimeout(() => observer.forceCheck(), 350);
    }
  }, 900);
}

bootNovaChess().catch((err) => {
  console.warn('[NovaChess] Không thể khởi tạo:', err);
});
