import type { GameReviewReport, MoveReview } from '../core/types';
import { CLASSIFICATION_META } from '../core/move-classifier';

export class ReviewModal {
  private hostEl: HTMLElement;
  private modalEl: HTMLElement | null = null;
  private currentMoveIndex = 0;
  private report: GameReviewReport | null = null;
  private onSelectMove?: (move: MoveReview) => void;
  private onClose?: () => void;

  constructor(hostEl: HTMLElement) {
    this.hostEl = hostEl;
  }

  show(params: {
    report: GameReviewReport;
    userColor: 'w' | 'b';
    onSelectMove?: (move: MoveReview) => void;
    onClose?: () => void;
  }): void {
    this.report = params.report;
    this.currentMoveIndex = 0;
    this.onSelectMove = params.onSelectMove;
    this.onClose = params.onClose;

    this.destroy();
    this.render(params.userColor);
    if (params.report.moves.length > 0) {
      this.selectMove(0);
    }
  }

  destroy(): void {
    this.modalEl?.remove();
    this.modalEl = null;
  }

  private selectMove(index: number): void {
    if (!this.report || !this.modalEl) return;
    const moves = this.report.moves;
    if (index < 0 || index >= moves.length) return;

    this.currentMoveIndex = index;
    const move = moves[index];

    // Highlight nút nước đi trong danh sách
    this.modalEl.querySelectorAll<HTMLElement>('.nc-rev-ply-btn').forEach((btn) => {
      btn.classList.toggle('active', parseInt(btn.dataset.plyIndex ?? '-1', 10) === index);
    });

    // Cập nhật thẻ chi tiết nước đi
    const detailBox = this.modalEl.querySelector<HTMLElement>('[data-nc-move-detail]');
    if (detailBox) {
      const meta = CLASSIFICATION_META[move.classification];
      detailBox.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
          <div style="display:flex;align-items:center;gap:8px;">
            <span style="display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:6px;background:${meta.color};color:#fff;font-weight:700;font-size:13px;">${meta.symbol}</span>
            <strong style="font-size:14px;">${move.moveNumber}.${move.turn === 'b' ? '..' : ''} ${move.san}</strong>
            <span style="font-size:12px;color:${meta.color};font-weight:600;">${meta.labelVi}</span>
          </div>
          <span style="font-size:12px;color:var(--nc-muted);">${move.evalAfter >= 0 ? '+' : ''}${move.evalAfter.toFixed(2)}</span>
        </div>
        <div style="font-size:12px;color:var(--nc-text);margin-bottom:8px;line-height:1.45;">${move.explanation}</div>
        <div style="display:flex;gap:12px;font-size:11.5px;color:var(--nc-muted);background:var(--nc-bg);padding:7px 10px;border-radius:6px;">
          <span>Nước đã đi: <strong>${move.san}</strong></span>
          <span>Nước tối ưu: <strong style="color:var(--nc-accent);">${move.bestMoveSan}</strong></span>
          <span>Cơ hội thắng: <strong>${Math.round(move.winChanceAfter)}%</strong></span>
        </div>
      `;
    }

    this.onSelectMove?.(move);
  }

  private render(userColor: 'w' | 'b'): void {
    if (!this.report) return;
    const rep = this.report;

    const modal = document.createElement('div');
    modal.className = 'nc-review-modal-wrap';
    modal.style.cssText = `
      position: absolute;
      inset: 0;
      background: rgba(10, 14, 20, 0.88);
      backdrop-filter: blur(8px);
      z-index: 2147483640;
      display: flex;
      flex-direction: column;
      padding: 12px 14px;
      overflow-y: auto;
      font-size: 13px;
      color: var(--nc-text);
      animation: nc-fade-in 180ms ease-out;
    `;

    // Biểu đồ thế trận SVG Eval Timeline
    const chartSvg = this.generateEvalSvgChart(rep.evalTimeline);

    modal.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;padding-bottom:10px;border-bottom:1px solid var(--nc-border-subtle);">
        <div style="display:flex;align-items:center;gap:8px;">
          <span style="font-size:18px;">👑</span>
          <div>
            <strong style="font-size:14px;">Đánh giá ván đấu (Game Review)</strong>
            <div style="font-size:11px;color:var(--nc-muted);">${rep.opening ? `${rep.opening.eco} · ${rep.opening.viName}` : `${rep.totalPlies} nước đi`}</div>
          </div>
        </div>
        <button class="nc-icon-btn" data-nc-review-close title="Đóng review">✕</button>
      </div>

      <!-- Thẻ so sánh độ chính xác 2 bên -->
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px;">
        <div style="background:var(--nc-surface);border:1px solid var(--nc-border-subtle);border-radius:10px;padding:10px 12px;text-align:center;">
          <div style="font-size:11px;color:var(--nc-muted);margin-bottom:2px;">Trắng ♔ ${userColor === 'w' ? '(Bạn)' : ''}</div>
          <div style="font-size:24px;font-weight:800;color:#edf0f5;font-variant-numeric:tabular-nums;">${rep.white.accuracy}%</div>
          <div style="font-size:11px;color:var(--nc-accent);font-weight:600;">~${rep.white.estimatedElo} Elo</div>
        </div>
        <div style="background:var(--nc-surface);border:1px solid var(--nc-border-subtle);border-radius:10px;padding:10px 12px;text-align:center;">
          <div style="font-size:11px;color:var(--nc-muted);margin-bottom:2px;">Đen ♚ ${userColor === 'b' ? '(Bạn)' : ''}</div>
          <div style="font-size:24px;font-weight:800;color:#edf0f5;font-variant-numeric:tabular-nums;">${rep.black.accuracy}%</div>
          <div style="font-size:11px;color:var(--nc-accent);font-weight:600;">~${rep.black.estimatedElo} Elo</div>
        </div>
      </div>

      <!-- Đồ thị thế trận (Eval Timeline Chart) -->
      <div style="background:var(--nc-surface);border:1px solid var(--nc-border-subtle);border-radius:10px;padding:10px;margin-top:10px;">
        <div style="font-size:11px;font-weight:600;color:var(--nc-muted);margin-bottom:6px;">Diễn biến thế cờ qua các nước</div>
        ${chartSvg}
      </div>

      <!-- Bảng thống kê các loại nước đi -->
      <div style="background:var(--nc-surface);border:1px solid var(--nc-border-subtle);border-radius:10px;padding:10px;margin-top:10px;">
        <div style="display:grid;grid-template-columns:1fr auto 1fr;gap:6px;font-size:11.5px;font-variant-numeric:tabular-nums;">
          ${this.renderStatRows(rep)}
        </div>
      </div>

      <!-- Thẻ chi tiết nước đang chọn -->
      <div style="background:var(--nc-surface-alt);border:1px solid var(--nc-border);border-radius:10px;padding:10px 12px;margin-top:10px;" data-nc-move-detail></div>

      <!-- Thanh điều hướng và danh sách nước đi -->
      <div style="display:flex;align-items:center;justify-content:space-between;margin-top:10px;gap:6px;">
        <button class="nc-btn" data-nc-nav="prev">← Nước trước</button>
        <button class="nc-btn nc-btn-primary" data-nc-nav="next">Nước kế tiếp →</button>
      </div>

      <!-- Danh sách tất cả các nước đi -->
      <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:10px;max-height:160px;overflow-y:auto;background:var(--nc-surface);padding:8px;border-radius:8px;border:1px solid var(--nc-border-subtle);">
        ${rep.moves
          .map((m, idx) => {
            const meta = CLASSIFICATION_META[m.classification];
            return `
              <button class="nc-rev-ply-btn" data-ply-index="${idx}" style="display:inline-flex;align-items:center;gap:3px;padding:3px 7px;border-radius:5px;border:1px solid var(--nc-border-subtle);background:var(--nc-bg);color:var(--nc-text);font-size:11px;cursor:pointer;font-variant-numeric:tabular-nums;">
                <span style="color:${meta.color};font-weight:700;">${meta.symbol}</span>
                <span>${m.turn === 'w' ? `${m.moveNumber}.` : ''}${m.san}</span>
              </button>`;
          })
          .join('')}
      </div>
    `;

    this.modalEl = modal;
    this.hostEl.appendChild(modal);

    // Gắn sự kiện
    modal.querySelector('[data-nc-review-close]')?.addEventListener('click', () => {
      this.destroy();
      this.onClose?.();
    });

    modal.querySelector('[data-nc-nav="prev"]')?.addEventListener('click', () => {
      this.selectMove(Math.max(0, this.currentMoveIndex - 1));
    });

    modal.querySelector('[data-nc-nav="next"]')?.addEventListener('click', () => {
      if (this.report) {
        this.selectMove(Math.min(this.report.moves.length - 1, this.currentMoveIndex + 1));
      }
    });

    modal.querySelectorAll<HTMLElement>('.nc-rev-ply-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.plyIndex ?? '0', 10);
        this.selectMove(idx);
      });
    });
  }

  private renderStatRows(rep: GameReviewReport): string {
    const keys: Array<keyof typeof CLASSIFICATION_META> = [
      'brilliant',
      'great',
      'best',
      'excellent',
      'good',
      'book',
      'inaccuracy',
      'mistake',
      'missed_win',
      'blunder',
    ];

    return keys
      .map((k) => {
        const meta = CLASSIFICATION_META[k];
        const wCount = rep.white.classifications[k] ?? 0;
        const bCount = rep.black.classifications[k] ?? 0;
        if (wCount === 0 && bCount === 0) return '';
        return `
          <div style="text-align:right;font-weight:700;color:${wCount > 0 ? '#edf0f5' : 'var(--nc-muted)'};">${wCount}</div>
          <div style="display:flex;align-items:center;justify-content:center;gap:4px;color:${meta.color};font-weight:600;">
            <span>${meta.symbol}</span>
            <span>${meta.labelVi}</span>
          </div>
          <div style="text-align:left;font-weight:700;color:${bCount > 0 ? '#edf0f5' : 'var(--nc-muted)'};">${bCount}</div>
        `;
      })
      .filter(Boolean)
      .join('');
  }

  private generateEvalSvgChart(
    timeline: Array<{ ply: number; whiteEval: number; whiteMateIn: number | null }>,
  ): string {
    if (timeline.length < 2) return '';
    const w = 310;
    const h = 70;
    const midY = h / 2;

    const points = timeline.map((pt, i) => {
      const x = (i / (timeline.length - 1)) * w;
      let score = pt.whiteEval;
      if (pt.whiteMateIn !== null) {
        score = pt.whiteMateIn > 0 ? 10 : -10;
      }
      const clamped = Math.max(-6, Math.min(6, score));
      // Eval dương -> y nhỏ hơn midY (lên trên), âm -> y lớn hơn midY (xuống dưới)
      const y = midY - (clamped / 6) * (midY - 4);
      return { x, y };
    });

    const pathData = points
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
      .join(' ');

    const areaWhite = `${pathData} L ${w} 0 L 0 0 Z`;
    const areaBlack = `${pathData} L ${w} ${h} L 0 ${h} Z`;

    return `
      <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:70px;background:#161b22;border-radius:6px;overflow:hidden;">
        <rect x="0" y="0" width="${w}" height="${h}" fill="#1c222b"/>
        <!-- Vùng ưu thế Trắng (phía trên) -->
        <path d="${areaWhite}" fill="rgba(237, 240, 245, 0.12)"/>
        <!-- Vùng ưu thế Đen (phía dưới) -->
        <path d="${areaBlack}" fill="rgba(20, 24, 32, 0.35)"/>
        <!-- Đường trung bình (cân bằng 0.0) -->
        <line x1="0" y1="${midY}" x2="${w}" y2="${midY}" stroke="rgba(255,255,255,0.18)" stroke-dasharray="3 3"/>
        <!-- Đường diễn biến Eval -->
        <path d="${pathData}" fill="none" stroke="var(--nc-accent)" stroke-width="2" stroke-linecap="round"/>
      </svg>
    `;
  }
}
