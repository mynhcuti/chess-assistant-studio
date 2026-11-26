import type { AnalysisResult, AppConfig, GameReviewReport, MoveReview, ThemeId } from '../core/types';
import { THINKING_STYLES, updateConfig } from '../core/storage';
import {
  analyzeMoveTactics,
  calculateMaterialBalance,
  formatEvalDisplay,
} from '../core/chess-analyzer';
import { TACTICAL_HANDBOOK, detectOpening } from '../core/openings';
import { requestCoachExplanation } from '../core/llm-coach';
import { ReviewModal } from './review-modal';

const HUD_STYLES = `
:host {
  all: initial;
  font-family: 'Segoe UI', Inter, -apple-system, BlinkMacSystemFont, sans-serif;
  color: var(--nc-text);
}

.nc-theme-staunton {
  --nc-bg: #161b22;
  --nc-surface: #1e2530;
  --nc-surface-alt: #252e3b;
  --nc-border: rgba(212, 163, 89, 0.24);
  --nc-border-subtle: rgba(255, 255, 255, 0.08);
  --nc-accent: #d4a359;
  --nc-accent-ink: #14181f;
  --nc-green: #2ea06b;
  --nc-blue: #4b8bf4;
  --nc-danger: #e05a47;
  --nc-text: #edf0f5;
  --nc-muted: #94a0b4;
}

.nc-theme-obsidian {
  --nc-bg: #11151c;
  --nc-surface: #19202b;
  --nc-surface-alt: #212a38;
  --nc-border: rgba(75, 139, 244, 0.28);
  --nc-border-subtle: rgba(255, 255, 255, 0.08);
  --nc-accent: #5e9eff;
  --nc-accent-ink: #0d131c;
  --nc-green: #2ea06b;
  --nc-blue: #5e9eff;
  --nc-danger: #e05a47;
  --nc-text: #eef2f8;
  --nc-muted: #8e9cb2;
}

.nc-theme-ivory {
  --nc-bg: #f6f3ec;
  --nc-surface: #ffffff;
  --nc-surface-alt: #ede7db;
  --nc-border: rgba(138, 98, 44, 0.25);
  --nc-border-subtle: rgba(28, 34, 43, 0.1);
  --nc-accent: #8a622c;
  --nc-accent-ink: #ffffff;
  --nc-green: #1f7a4f;
  --nc-blue: #2962cc;
  --nc-danger: #c43e2c;
  --nc-text: #1c222b;
  --nc-muted: #5c6675;
}

* {
  box-sizing: border-box;
}

.nc-panel {
  position: fixed;
  top: 18px;
  right: 18px;
  width: 348px;
  max-height: calc(100vh - 36px);
  display: flex;
  flex-direction: column;
  background: var(--nc-bg);
  color: var(--nc-text);
  border: 1px solid var(--nc-border);
  border-radius: 14px;
  box-shadow: 0 18px 42px rgba(0, 0, 0, 0.45);
  z-index: 2147483600;
  overflow: hidden;
  font-size: 13px;
  line-height: 1.45;
  user-select: none;
}

.nc-panel.hidden,
.nc-pill.hidden {
  display: none !important;
}

.nc-pill {
  position: fixed;
  bottom: 20px;
  right: 20px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 14px;
  background: var(--nc-bg);
  color: var(--nc-text);
  border: 1px solid var(--nc-border);
  border-radius: 999px;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.42);
  cursor: pointer;
  z-index: 2147483600;
  font-size: 12.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.nc-pill-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--nc-green);
}

.nc-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 11px 14px;
  background: var(--nc-surface);
  border-bottom: 1px solid var(--nc-border-subtle);
  cursor: grab;
}

.nc-header:active {
  cursor: grabbing;
}

.nc-brand {
  display: flex;
  align-items: center;
  gap: 9px;
}

.nc-crown {
  width: 26px;
  height: 26px;
  border-radius: 7px;
  background: var(--nc-surface-alt);
  border: 1px solid var(--nc-border);
  display: grid;
  place-items: center;
  color: var(--nc-accent);
  font-size: 15px;
}

.nc-brand-title {
  font-weight: 700;
  font-size: 13.5px;
  letter-spacing: -0.01em;
}

.nc-brand-sub {
  font-size: 11px;
  color: var(--nc-muted);
}

.nc-win-actions {
  display: flex;
  gap: 5px;
}

.nc-icon-btn {
  width: 26px;
  height: 26px;
  border-radius: 6px;
  border: 1px solid var(--nc-border-subtle);
  background: transparent;
  color: var(--nc-muted);
  cursor: pointer;
  display: grid;
  place-items: center;
  font-size: 13px;
}

.nc-icon-btn:hover {
  background: var(--nc-surface-alt);
  color: var(--nc-text);
}

.nc-eval-strip {
  padding: 11px 14px;
  background: var(--nc-surface);
  border-bottom: 1px solid var(--nc-border-subtle);
}

.nc-eval-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 7px;
}

.nc-eval-score {
  font-size: 18px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.nc-eval-verdict {
  font-size: 12px;
  color: var(--nc-muted);
}

.nc-gauge-track {
  height: 7px;
  border-radius: 99px;
  background: #262c36;
  overflow: hidden;
  border: 1px solid var(--nc-border-subtle);
}

.nc-gauge-fill {
  height: 100%;
  background: #edf0f5;
  transition: width 260ms cubic-bezier(0.22, 1, 0.36, 1);
}

.nc-meta-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 7px;
  font-size: 11.5px;
  color: var(--nc-muted);
}

.nc-tabs {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  padding: 6px 10px 0;
  gap: 4px;
  background: var(--nc-bg);
  border-bottom: 1px solid var(--nc-border-subtle);
}

.nc-tab {
  padding: 7px 6px;
  border: none;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--nc-muted);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.nc-tab.active {
  color: var(--nc-accent);
  border-bottom-color: var(--nc-accent);
}

.nc-body {
  padding: 12px 14px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: 410px;
}

.nc-card {
  padding: 11px 12px;
  border-radius: 10px;
  background: var(--nc-surface);
  border: 1px solid var(--nc-border-subtle);
}

.nc-opening-box {
  padding: 9px 11px;
  border-radius: 9px;
  background: var(--nc-surface-alt);
  border-left: 3px solid var(--nc-accent);
}

.nc-opening-title {
  font-weight: 600;
  font-size: 12px;
}

.nc-opening-plan {
  font-size: 11.5px;
  color: var(--nc-muted);
  margin-top: 2px;
}

.nc-blunder-alert {
  padding: 9px 11px;
  border-radius: 9px;
  background: rgba(224, 90, 71, 0.14);
  border: 1px solid rgba(224, 90, 71, 0.4);
  color: var(--nc-text);
  font-size: 12px;
}

.nc-badge-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 5px;
}

.nc-badge {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 99px;
  font-size: 11px;
  font-weight: 600;
  background: var(--nc-surface-alt);
  color: var(--nc-accent);
}

.nc-move-headline {
  font-size: 15px;
  font-weight: 700;
  margin: 2px 0 4px;
  font-variant-numeric: tabular-nums;
}

.nc-move-desc {
  font-size: 12px;
  color: var(--nc-muted);
  user-select: text;
}

.nc-pv-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.nc-pv-item {
  display: grid;
  grid-template-columns: 20px 52px 1fr;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  border-radius: 7px;
  background: var(--nc-surface);
  border: 1px solid var(--nc-border-subtle);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
}

.nc-pv-rank {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 10.5px;
  font-weight: 700;
  color: #fff;
}

.nc-pv-score {
  font-weight: 700;
}

.nc-pv-seq {
  color: var(--nc-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.nc-btn-row {
  display: flex;
  gap: 7px;
  margin-top: 8px;
}

.nc-btn {
  flex: 1;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--nc-border-subtle);
  background: var(--nc-surface-alt);
  color: var(--nc-text);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.nc-btn-primary {
  background: var(--nc-accent);
  color: var(--nc-accent-ink);
  border-color: transparent;
}

.nc-btn:hover {
  filter: brightness(1.06);
}

.nc-coach-output {
  margin-top: 8px;
  padding: 9px 10px;
  border-radius: 8px;
  background: var(--nc-bg);
  border: 1px solid var(--nc-border-subtle);
  font-size: 12px;
  white-space: pre-line;
  user-select: text;
}

.nc-style-option {
  padding: 9px 11px;
  border-radius: 9px;
  background: var(--nc-surface);
  border: 1px solid var(--nc-border-subtle);
  cursor: pointer;
}

.nc-style-option.selected {
  border-color: var(--nc-accent);
  background: var(--nc-surface-alt);
}

.nc-style-name {
  font-weight: 600;
  font-size: 12.5px;
  display: flex;
  justify-content: space-between;
}

.nc-style-desc {
  font-size: 11.5px;
  color: var(--nc-muted);
  margin-top: 3px;
}

.nc-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 14px;
  background: var(--nc-surface);
  border-top: 1px solid var(--nc-border-subtle);
  font-size: 11px;
  color: var(--nc-muted);
}

.nc-hotkeys {
  font-variant-numeric: tabular-nums;
}
`;

export class HudWidget {
  private hostEl: HTMLDivElement;
  private shadow: ShadowRoot;
  private panelEl!: HTMLDivElement;
  private pillEl!: HTMLDivElement;
  private reviewModal!: ReviewModal;

  private activeTab: 'analysis' | 'styles' | 'handbook' = 'analysis';
  private minimized = false;
  private coachHintRevealed = false;
  private lastResult: AnalysisResult | null = null;
  private lastUserEval: number | null = null;
  private blunderDelta: number | null = null;
  private statusMessage = 'Đang chờ bàn cờ...';
  private userColor: 'w' | 'b' = 'w';
  private sideOverride: 'w' | 'b' | null = null;
  private config: AppConfig;

  private readonly onReanalyze: () => void;
  private readonly onPlayMove: (uci: string) => void;
  private readonly onRevealHintChange: (revealed: boolean) => void;
  private readonly onRequestGameReview?: () => void;
  private readonly onReviewSelectMove?: (move: MoveReview) => void;

  constructor(params: {
    config: AppConfig;
    onReanalyze: () => void;
    onPlayMove: (uci: string) => void;
    onRevealHintChange: (revealed: boolean) => void;
    onRequestGameReview?: () => void;
    onReviewSelectMove?: (move: MoveReview) => void;
  }) {
    this.config = params.config;
    this.onReanalyze = params.onReanalyze;
    this.onPlayMove = params.onPlayMove;
    this.onRevealHintChange = params.onRevealHintChange;
    this.onRequestGameReview = params.onRequestGameReview;
    this.onReviewSelectMove = params.onReviewSelectMove;

    document.getElementById('novachess-shadow-host')?.remove();
    this.hostEl = document.createElement('div');
    this.hostEl.id = 'novachess-shadow-host';
    document.documentElement.appendChild(this.hostEl);

    this.shadow = this.hostEl.attachShadow({ mode: 'open' });
    this.mountDom();
    this.reviewModal = new ReviewModal(this.panelEl);
    this.applyVisibility();
  }

  private mountDom(): void {
    const style = document.createElement('style');
    style.textContent = HUD_STYLES;

    this.panelEl = document.createElement('div');
    this.panelEl.className = `nc-panel nc-theme-${this.config.theme}`;
    this.panelEl.innerHTML = `
      <header class="nc-header" data-nc-drag>
        <div class="nc-brand">
          <div class="nc-crown">♔</div>
          <div>
            <div class="nc-brand-title">NovaChess Studio</div>
            <div class="nc-brand-sub" data-nc-platform>Trợ lý chiến thuật</div>
          </div>
        </div>
        <div class="nc-win-actions">
          <button class="nc-icon-btn" data-nc-game-review title="Đánh giá ván cờ (Game Review)">📊</button>
          <button class="nc-icon-btn" data-nc-refresh title="Quét lại bàn cờ">↻</button>
          <button class="nc-icon-btn" data-nc-minimize title="Thu gọn thành nhãn nổi">–</button>
          <button class="nc-icon-btn" data-nc-close title="Ẩn bảng (Alt+H để bật lại)">✕</button>
        </div>
      </header>

      <section class="nc-eval-strip">
        <div class="nc-eval-top">
          <span class="nc-eval-score" data-nc-score>0.00</span>
          <span class="nc-eval-verdict" data-nc-verdict>Đang chờ nước đi</span>
        </div>
        <div class="nc-gauge-track">
          <div class="nc-gauge-fill" data-nc-gauge style="width:50%"></div>
        </div>
        <div class="nc-meta-bar">
          <span data-nc-material>Lực lượng cân bằng</span>
          <span data-nc-side-switch style="cursor:pointer;text-decoration:underline;" title="Bấm để đổi phe phân tích">Phe bạn: Trắng</span>
        </div>
      </section>

      <nav class="nc-tabs">
        <button class="nc-tab active" data-tab="analysis">Phân tích</button>
        <button class="nc-tab" data-tab="styles">Phong cách</button>
        <button class="nc-tab" data-tab="handbook">Cẩm nang</button>
      </nav>

      <main class="nc-body" data-nc-body></main>

      <footer class="nc-footer">
        <span data-nc-status>Sẵn sàng</span>
        <span class="nc-hotkeys" title="Phím tắt bàn phím">Alt+A Mũi tên · Alt+H Ẩn</span>
      </footer>
    `;

    this.pillEl = document.createElement('div');
    this.pillEl.className = `nc-pill nc-theme-${this.config.theme} hidden`;
    this.pillEl.innerHTML = `
      <span class="nc-pill-dot"></span>
      <span data-nc-pill-text>NovaChess</span>
    `;

    this.shadow.append(style, this.panelEl, this.pillEl);
    this.bindEvents();
    this.renderBody();
  }

  private bindEvents(): void {
    this.panelEl.querySelector('[data-nc-game-review]')?.addEventListener('click', () => {
      this.onRequestGameReview?.();
    });

    this.panelEl.querySelector('[data-nc-refresh]')?.addEventListener('click', () => {
      this.setStatus('Đang quét lại bàn cờ...');
      this.onReanalyze();
    });

    this.panelEl.querySelector('[data-nc-minimize]')?.addEventListener('click', () => {
      this.minimized = true;
      this.applyVisibility();
    });

    this.panelEl.querySelector('[data-nc-close]')?.addEventListener('click', () => {
      updateConfig({ showHud: false });
    });

    this.pillEl.addEventListener('click', () => {
      this.minimized = false;
      this.applyVisibility();
    });

    this.panelEl.querySelector('[data-nc-side-switch]')?.addEventListener('click', () => {
      const activeSide = this.getEffectiveUserColor();
      this.sideOverride = activeSide === 'w' ? 'b' : 'w';
      this.updateHeaderEval();
      this.renderBody();
    });

    this.panelEl.querySelectorAll<HTMLButtonElement>('.nc-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.panelEl.querySelectorAll('.nc-tab').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.activeTab = (btn.dataset.tab as 'analysis' | 'styles' | 'handbook') || 'analysis';
        this.renderBody();
      });
    });

    // Kéo thả mượt mà
    const handle = this.panelEl.querySelector<HTMLElement>('[data-nc-drag]');
    if (handle) {
      let dragging = false;
      let startX = 0;
      let startY = 0;
      let origLeft = 0;
      let origTop = 0;

      handle.addEventListener('mousedown', (ev: MouseEvent) => {
        if ((ev.target as HTMLElement)?.closest('button')) return;
        dragging = true;
        const rect = this.panelEl.getBoundingClientRect();
        startX = ev.clientX;
        startY = ev.clientY;
        origLeft = rect.left;
        origTop = rect.top;
        this.panelEl.style.right = 'auto';

        const onMove = (me: MouseEvent) => {
          if (!dragging) return;
          const nextLeft = Math.max(
            8,
            Math.min(window.innerWidth - rect.width - 8, origLeft + (me.clientX - startX)),
          );
          const nextTop = Math.max(
            8,
            Math.min(window.innerHeight - 60, origTop + (me.clientY - startY)),
          );
          this.panelEl.style.left = `${nextLeft}px`;
          this.panelEl.style.top = `${nextTop}px`;
        };

        const onUp = () => {
          dragging = false;
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
        };

        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      });
    }
  }

  getEffectiveUserColor(): 'w' | 'b' {
    return this.sideOverride ?? this.userColor;
  }

  setDetectedUserColor(color: 'w' | 'b'): void {
    this.userColor = color;
  }

  showGameReview(report: GameReviewReport): void {
    this.minimized = false;
    this.applyVisibility();
    this.reviewModal.show({
      report,
      userColor: this.getEffectiveUserColor(),
      onSelectMove: (m) => this.onReviewSelectMove?.(m),
      onClose: () => {
        this.onReanalyze();
      },
    });
  }

  isReviewModalOpen(): boolean {
    return Boolean(this.panelEl.querySelector('.nc-review-modal-wrap'));
  }

  isCoachHintRevealed(): boolean {
    return this.coachHintRevealed;
  }

  setPlatformLabel(platform: string): void {
    const el = this.panelEl.querySelector('[data-nc-platform]');
    if (el) el.textContent = `Đang kết nối ${platform}`;
  }

  setStatus(text: string): void {
    this.statusMessage = text;
    const el = this.panelEl.querySelector('[data-nc-status]');
    if (el) el.textContent = text;
  }

  toggleVisibility(): void {
    const nextShow = !this.config.showHud;
    if (nextShow) this.minimized = false;
    updateConfig({ showHud: nextShow });
  }

  syncConfig(nextConfig: AppConfig): void {
    const prevTheme: ThemeId = this.config.theme;
    this.config = nextConfig;

    if (prevTheme !== nextConfig.theme) {
      this.panelEl.className = `nc-panel nc-theme-${nextConfig.theme}`;
      this.pillEl.className = `nc-pill nc-theme-${nextConfig.theme}`;
    }

    this.applyVisibility();
    this.renderBody();
  }

  resetForNewGame(): void {
    this.lastResult = null;
    this.lastUserEval = null;
    this.blunderDelta = null;
    this.coachHintRevealed = false;
    this.sideOverride = null;
    this.setStatus('Ván mới đã bắt đầu');
    this.renderBody();
  }

  presentAnalysis(
    result: AnalysisResult,
    detectedUserColor: 'w' | 'b',
    isPartial = false,
  ): void {
    this.userColor = detectedUserColor;
    const effectiveSide = this.getEffectiveUserColor();
    const isMyTurn = result.turn === effectiveSide;
    const isNewPosition = this.lastResult?.fen !== result.fen;

    // Tính toán sụt giảm điểm để cảnh báo Nước đi sai lầm (Blunder) khi tới lượt mình hoặc vừa đi xong
    const currentSideEval = effectiveSide === 'w' ? result.whiteEval : -result.whiteEval;
    if (!isPartial) {
      if (!isMyTurn) {
        // Mình vừa thực hiện nước đi xong -> so sánh với đánh giá trước đó
        if (
          this.lastUserEval !== null &&
          Math.abs(this.lastUserEval) < 50 &&
          Math.abs(currentSideEval) < 50
        ) {
          const drop = this.lastUserEval - currentSideEval;
          this.blunderDelta = drop >= 1.4 ? Math.round(drop * 100) / 100 : null;
        }
      } else {
        this.lastUserEval = currentSideEval;
      }
    }
    if (isMyTurn && isNewPosition) {
      this.coachHintRevealed = false;
    }

    this.lastResult = result;
    this.updateHeaderEval();

    const pillText = this.pillEl.querySelector('[data-nc-pill-text]');
    if (pillText) {
      const { badge } = formatEvalDisplay(result.whiteEval, result.whiteMateIn);
      pillText.textContent = isMyTurn
        ? `${result.bestMoveSan} (${badge})`
        : `Đợi đối thủ (${badge})`;
    }

    this.setStatus(
      isMyTurn
        ? isPartial
          ? `Độ sâu d${result.depthReached} · Đang tính sâu thêm...`
          : `Độ sâu d${result.depthReached} · Tới lượt bạn`
        : `Độ sâu d${result.depthReached} · Lượt đối phương`,
    );
    this.renderBody();
  }

  private applyVisibility(): void {
    if (!this.config.showHud || !this.config.enabled) {
      this.panelEl.classList.add('hidden');
      this.pillEl.classList.add('hidden');
      return;
    }
    if (this.minimized) {
      this.panelEl.classList.add('hidden');
      this.pillEl.classList.remove('hidden');
    } else {
      this.panelEl.classList.remove('hidden');
      this.pillEl.classList.add('hidden');
    }
  }

  private updateHeaderEval(): void {
    const scoreEl = this.panelEl.querySelector('[data-nc-score]');
    const verdictEl = this.panelEl.querySelector('[data-nc-verdict]');
    const gaugeEl = this.panelEl.querySelector<HTMLElement>('[data-nc-gauge]');
    const matEl = this.panelEl.querySelector('[data-nc-material]');
    const sideEl = this.panelEl.querySelector('[data-nc-side-switch]');

    const side = this.getEffectiveUserColor();
    if (sideEl) {
      sideEl.textContent = `Phe bạn: ${side === 'w' ? 'Trắng ♔' : 'Đen ♚'}`;
    }

    if (!this.lastResult) return;

    const { badge, verdict, whitePercent } = formatEvalDisplay(
      this.lastResult.whiteEval,
      this.lastResult.whiteMateIn,
    );
    if (scoreEl) scoreEl.textContent = badge;
    if (verdictEl) verdictEl.textContent = verdict;
    if (gaugeEl) gaugeEl.style.width = `${whitePercent}%`;

    const mat = calculateMaterialBalance(this.lastResult.fen);
    if (matEl && mat) matEl.textContent = mat.summaryText;
  }

  private renderBody(): void {
    const body = this.panelEl.querySelector<HTMLElement>('[data-nc-body]');
    if (!body) return;

    if (this.activeTab === 'styles') {
      this.renderStylesTab(body);
      return;
    }
    if (this.activeTab === 'handbook') {
      this.renderHandbookTab(body);
      return;
    }
    this.renderAnalysisTab(body);
  }

  private renderAnalysisTab(container: HTMLElement): void {
    if (!this.config.enabled) {
      container.innerHTML = `
        <div class="nc-card">
          <div class="nc-move-headline">Trợ lý đang tạm tắt</div>
          <div class="nc-move-desc">Bật lại công tắc trong biểu tượng tiện ích NovaChess để tiếp tục phân tích.</div>
        </div>`;
      return;
    }

    if (!this.lastResult) {
      container.innerHTML = `
        <div class="nc-card">
          <div class="nc-move-headline">Đang nhận diện bàn cờ</div>
          <div class="nc-move-desc">${this.statusMessage}</div>
        </div>`;
      return;
    }

    const res = this.lastResult;
    const effectiveSide = this.getEffectiveUserColor();
    const isMyTurn = res.turn === effectiveSide;
    const opening = detectOpening(res.fen);
    const tactic = analyzeMoveTactics(res.fen, res.bestMove, res.whiteEval, res.whiteMateIn);
    const primaryColor = this.config.primaryArrowColor || '#2ea06b';

    const sections: string[] = [];

    if (opening) {
      sections.push(`
        <div class="nc-opening-box">
          <div class="nc-opening-title">${opening.eco} · ${opening.viName}</div>
          <div class="nc-opening-plan">${opening.plan}</div>
        </div>
      `);
    }

    if (this.blunderDelta !== null) {
      sections.push(`
        <div class="nc-blunder-alert">
          <strong>Cảnh báo sụt giảm thế trận (-${this.blunderDelta} điểm):</strong>
          Nước đi vừa rồi làm suy yếu vị trí của bạn. Hãy quan sát kỹ mũi tên đỏ chỉ đòn phản kích của đối phương.
        </div>
      `);
    }

    // Chế độ Huấn luyện (Coach): ẩn gợi ý trước khi người chơi bấm xem
    if (isMyTurn && this.config.operationMode === 'coach' && !this.coachHintRevealed) {
      sections.push(`
        <div class="nc-card">
          <div class="nc-badge-row">
            <span class="nc-badge">Chế độ tự tư duy</span>
          </div>
          <div class="nc-move-headline">Hãy tự chọn nước đi của bạn</div>
          <div class="nc-move-desc">
            Động cơ đã tìm thấy biến <strong style="color:var(--nc-accent)">${tactic.badge.toLowerCase()}</strong>.
            Thử tự tìm nước đi trên bàn cờ trước khi mở gợi ý.
          </div>
          <div class="nc-btn-row">
            <button class="nc-btn nc-btn-primary" data-nc-reveal-hint>Mở gợi ý nước này</button>
          </div>
        </div>
      `);
      container.innerHTML = sections.join('');
      container.querySelector('[data-nc-reveal-hint]')?.addEventListener('click', () => {
        this.coachHintRevealed = true;
        this.onRevealHintChange(true);
        this.renderBody();
      });
      return;
    }

    // Thẻ đề xuất chính
    sections.push(`
      <div class="nc-card">
        <div class="nc-badge-row">
          <span class="nc-badge" style="color:${tactic.accentColor}">${
            isMyTurn ? tactic.badge : 'Dự đoán nước đối phương'
          }</span>
          <span style="font-size:11px;color:var(--nc-muted)">d${res.depthReached}</span>
        </div>
        <div class="nc-move-headline">${tactic.headline}</div>
        <div class="nc-move-desc">${tactic.explanation}</div>
        ${
          res.ponderSan
            ? `<div class="nc-move-desc" style="margin-top:5px;">↳ Phản ứng dự kiến tiếp theo: <strong>${res.ponderSan}</strong></div>`
            : ''
        }
        <div class="nc-btn-row">
          ${
            isMyTurn
              ? `<button class="nc-btn" data-nc-play-now title="Thực hiện nước gợi ý (Alt+Space)">Đi nước ${res.bestMoveSan}</button>`
              : ''
          }
          <button class="nc-btn nc-btn-primary" data-nc-ask-ai>Giải thích chiến thuật AI</button>
        </div>
        <div class="nc-coach-output" data-nc-ai-box style="display:none;"></div>
      </div>
    `);

    // Danh sách Multi-PV (Top 3 biến)
    if (res.lines.length > 0) {
      const rankColors = [primaryColor, '#4b8bf4', '#d4a359'];
      const pvItems = res.lines
        .slice(0, Math.max(1, this.config.multiPv))
        .map((line, idx) => {
          const { badge } = formatEvalDisplay(line.whiteEval, line.whiteMateIn);
          return `
            <div class="nc-pv-item">
              <span class="nc-pv-rank" style="background:${rankColors[idx] ?? '#4b8bf4'}">${idx + 1}</span>
              <span class="nc-pv-score">${badge}</span>
              <span class="nc-pv-seq" title="${line.pvSan.join(' ')}">${line.pvSan.join(' ')}</span>
            </div>`;
        })
        .join('');

      sections.push(`
        <div>
          <div style="font-size:11.5px;color:var(--nc-muted);margin-bottom:5px;">Các biến dẫn đầu từ Stockfish</div>
          <div class="nc-pv-list">${pvItems}</div>
        </div>
      `);
    }

    container.innerHTML = sections.join('');

    container.querySelector('[data-nc-play-now]')?.addEventListener('click', () => {
      this.onPlayMove(res.bestMove);
    });

    const aiBtn = container.querySelector<HTMLButtonElement>('[data-nc-ask-ai]');
    const aiBox = container.querySelector<HTMLElement>('[data-nc-ai-box]');
    if (aiBtn && aiBox) {
      aiBtn.addEventListener('click', async () => {
        aiBox.style.display = 'block';
        aiBox.textContent = 'Đang tham vấn Huấn luyện viên AI...';
        aiBtn.disabled = true;
        try {
          const { badge } = formatEvalDisplay(res.whiteEval, res.whiteMateIn);
          const text = await requestCoachExplanation({
            fen: res.fen,
            bestMoveSan: res.bestMoveSan,
            ponderSan: res.ponderSan,
            evalBadge: badge,
            userColor: effectiveSide,
            lines: res.lines,
            tactic,
            opening,
            provider: this.config.llmProvider,
            apiKey: this.config.llmApiKey,
            endpoint: this.config.llmEndpoint,
            model: this.config.llmModel,
          });
          aiBox.textContent = text;
        } catch (err) {
          aiBox.textContent = err instanceof Error ? err.message : String(err);
        } finally {
          aiBtn.disabled = false;
        }
      });
    }
  }

  private renderStylesTab(container: HTMLElement): void {
    const items = Object.values(THINKING_STYLES)
      .map((st) => {
        const selected = st.id === this.config.thinkingStyle;
        return `
          <div class="nc-style-option ${selected ? 'selected' : ''}" data-style-id="${st.id}">
            <div class="nc-style-name">
              <span>${st.label}</span>
              ${selected ? '<span style="color:var(--nc-accent)">Đang dùng</span>' : ''}
            </div>
            <div class="nc-style-desc">${st.description}</div>
          </div>`;
      })
      .join('');

    container.innerHTML = items;
    container.querySelectorAll<HTMLElement>('[data-style-id]').forEach((el) => {
      el.addEventListener('click', async () => {
        const id = el.dataset.styleId as AppConfig['thinkingStyle'];
        await updateConfig({ thinkingStyle: id });
        this.onReanalyze();
      });
    });
  }

  private renderHandbookTab(container: HTMLElement): void {
    container.innerHTML = TACTICAL_HANDBOOK.map(
      (item) => `
        <div class="nc-card">
          <div class="nc-badge-row">
            <strong>${item.title}</strong>
            <span class="nc-badge">${item.badge}</span>
          </div>
          <div class="nc-move-desc">${item.summary}</div>
          <div class="nc-move-desc" style="margin-top:5px;color:var(--nc-accent);">Mẹo: ${item.tip}</div>
        </div>`,
    ).join('');
  }
}
