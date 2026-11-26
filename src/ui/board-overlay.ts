import type { AnalysisResult, AppConfig, MoveReview, PVLine } from '../core/types';
import { formatEvalDisplay } from '../core/chess-analyzer';
import { CLASSIFICATION_META } from '../core/move-classifier';

const FILES = 'abcdefgh';

function squareToSvgCoord(square: string, flipped: boolean): { x: number; y: number } | null {
  if (!square || square.length < 2) return null;
  const fileIdx = FILES.indexOf(square[0].toLowerCase());
  const rankNum = parseInt(square[1], 10);
  if (fileIdx < 0 || fileIdx > 7 || isNaN(rankNum) || rankNum < 1 || rankNum > 8) return null;

  const col = flipped ? 7 - fileIdx : fileIdx;
  const row = flipped ? rankNum - 1 : 8 - rankNum;
  return {
    x: (col + 0.5) * 100,
    y: (row + 0.5) * 100,
  };
}

export class BoardOverlay {
  private boardEl: HTMLElement | null = null;
  private svgEl: SVGSVGElement | null = null;
  private evalBarEl: HTMLDivElement | null = null;
  private lastResult: AnalysisResult | null = null;
  private lastFlipped = false;

  attach(boardEl: HTMLElement): void {
    if (this.boardEl === boardEl && this.svgEl?.isConnected) return;
    this.destroy();
    this.boardEl = boardEl;

    const computed = window.getComputedStyle(boardEl);
    if (computed.position === 'static') {
      boardEl.style.position = 'relative';
    }

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.dataset.novachessOverlay = 'true';
    svg.setAttribute('viewBox', '0 0 800 800');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2147483000;overflow:visible;';
    boardEl.appendChild(svg);
    this.svgEl = svg;

    const evalBar = document.createElement('div');
    evalBar.dataset.novachessOverlay = 'true';
    evalBar.style.cssText = [
      'position:absolute',
      'left:-16px',
      'top:0',
      'width:10px',
      'height:100%',
      'border-radius:5px',
      'background:#232830',
      'border:1px solid rgba(255,255,255,0.16)',
      'overflow:hidden',
      'pointer-events:none',
      'z-index:2147483000',
      'box-shadow:0 4px 12px rgba(0,0,0,0.35)',
      'display:none',
    ].join(';');

    evalBar.innerHTML = `
      <div data-nc-white-fill style="position:absolute;left:0;right:0;bottom:0;height:50%;background:#edf0f5;transition:height 260ms cubic-bezier(0.22,1,0.36,1),top 260ms cubic-bezier(0.22,1,0.36,1);"></div>
    `;
    boardEl.appendChild(evalBar);
    this.evalBarEl = evalBar;
  }

  render(
    result: AnalysisResult,
    config: AppConfig,
    flipped: boolean,
    allowCandidateArrows: boolean,
  ): void {
    this.lastResult = result;
    this.lastFlipped = flipped;

    this.renderEvalBar(result, config.showEvalBar, flipped);

    if (!this.svgEl) return;
    if (!config.showArrows || !allowCandidateArrows) {
      this.svgEl.innerHTML = '';
      return;
    }

    const maxLines = Math.max(1, Math.min(3, config.multiPv));
    // Đảm bảo nước bestMove luôn đứng đầu tiên
    const orderedLines: PVLine[] = [];
    const primary = result.lines.find((l) => l.uci === result.bestMove) ?? result.lines[0];
    if (primary) orderedLines.push(primary);
    for (const line of result.lines) {
      if (orderedLines.length >= maxLines) break;
      if (!orderedLines.some((x) => x.uci === line.uci)) {
        orderedLines.push(line);
      }
    }

    const primaryColor = /^#[0-9a-f]{6}$/i.test(config.primaryArrowColor)
      ? config.primaryArrowColor
      : '#2ea06b';
    const palette = [primaryColor, '#4b8bf4', '#d4a359'];
    const widths = [15, 11, 8.5];
    const opacities = [0.9, 0.62, 0.45];

    const parts: string[] = [
      `<defs>
        <filter id="nc-arrow-shadow" x="-25%" y="-25%" width="150%" height="150%">
          <feDropShadow dx="0" dy="2" stdDeviation="2.5" flood-color="#000000" flood-opacity="0.5"/>
        </filter>
      </defs>`,
    ];

    // Vẽ từ biến phụ tới biến chính để biến #1 luôn nổi trên cùng
    for (let i = orderedLines.length - 1; i >= 0; i--) {
      const line = orderedLines[i];
      const arrowSvg = this.buildArrowMarkup(line.uci, flipped, {
        color: palette[i] ?? '#4b8bf4',
        strokeWidth: widths[i] ?? 9,
        opacity: opacities[i] ?? 0.5,
        rankBadge: orderedLines.length > 1 ? String(i + 1) : undefined,
        isPrimary: i === 0,
      });
      if (arrowSvg) parts.push(arrowSvg);
    }

    // Vẽ mũi tên đứt nét chỉ phản ứng/mối đe dọa của đối phương (ponder)
    if (config.showThreatArrow && result.ponder && result.ponder.length >= 4) {
      const threatSvg = this.buildArrowMarkup(result.ponder, flipped, {
        color: '#e05a47',
        strokeWidth: 7,
        opacity: 0.65,
        dashed: true,
        isPrimary: false,
      });
      if (threatSvg) parts.unshift(threatSvg);
    }

    this.svgEl.innerHTML = parts.join('\n');
  }

  refreshWithConfig(config: AppConfig, allowCandidateArrows: boolean): void {
    if (this.lastResult) {
      this.render(this.lastResult, config, this.lastFlipped, allowCandidateArrows);
    }
  }

  clearArrows(): void {
    if (this.svgEl) this.svgEl.innerHTML = '';
  }

  renderSingleMoveReview(move: MoveReview, flipped: boolean): void {
    if (!this.svgEl) return;
    const meta = CLASSIFICATION_META[move.classification];
    const parts: string[] = [
      `<defs>
        <filter id="nc-arrow-shadow" x="-25%" y="-25%" width="150%" height="150%">
          <feDropShadow dx="0" dy="2" stdDeviation="2.5" flood-color="#000000" flood-opacity="0.5"/>
        </filter>
      </defs>`,
    ];

    // Nếu nước đi khác nước tốt nhất: vẽ mũi tên nước tốt nhất nét đứt màu xanh lá
    if (move.uci !== move.bestMoveUci && move.bestMoveUci.length >= 4) {
      const bestSvg = this.buildArrowMarkup(move.bestMoveUci, flipped, {
        color: '#2ea06b',
        strokeWidth: 8,
        opacity: 0.72,
        dashed: true,
        isPrimary: false,
      });
      if (bestSvg) parts.push(bestSvg);
    }

    // Vẽ mũi tên nước người chơi đã đi với màu và biểu tượng phân loại (!!, ?, ??, v.v.)
    const playerSvg = this.buildArrowMarkup(move.uci, flipped, {
      color: meta.color,
      strokeWidth: 14,
      opacity: 0.92,
      rankBadge: meta.symbol,
      isPrimary: true,
    });
    if (playerSvg) parts.push(playerSvg);

    this.svgEl.innerHTML = parts.join('\n');
  }

  hideAll(): void {
    this.clearArrows();
    if (this.evalBarEl) this.evalBarEl.style.display = 'none';
  }

  destroy(): void {
    this.svgEl?.remove();
    this.evalBarEl?.remove();
    this.svgEl = null;
    this.evalBarEl = null;
    this.boardEl = null;
  }

  private renderEvalBar(result: AnalysisResult, visible: boolean, flipped: boolean): void {
    if (!this.evalBarEl) return;
    if (!visible) {
      this.evalBarEl.style.display = 'none';
      return;
    }

    this.evalBarEl.style.display = 'block';
    const { whitePercent, badge } = formatEvalDisplay(result.whiteEval, result.whiteMateIn);
    const fill = this.evalBarEl.querySelector<HTMLDivElement>('[data-nc-white-fill]');
    if (fill) {
      fill.style.height = `${whitePercent}%`;
      if (flipped) {
        // Khi cầm quân Đen (bàn cờ lật): phần Trắng nằm ở phía trên
        fill.style.top = '0';
        fill.style.bottom = 'auto';
      } else {
        // Khi cầm quân Trắng: phần Trắng dâng từ dưới lên
        fill.style.bottom = '0';
        fill.style.top = 'auto';
      }
    }
    this.evalBarEl.title = `Đánh giá thế trận: ${badge}`;
  }

  private buildArrowMarkup(
    uci: string,
    flipped: boolean,
    opts: {
      color: string;
      strokeWidth: number;
      opacity: number;
      dashed?: boolean;
      rankBadge?: string;
      isPrimary: boolean;
    },
  ): string | null {
    const fromSq = uci.slice(0, 2);
    const toSq = uci.slice(2, 4);
    const promo = uci.length >= 5 ? uci[4].toUpperCase() : '';
    const p1 = squareToSvgCoord(fromSq, flipped);
    const p2 = squareToSvgCoord(toSq, flipped);
    if (!p1 || !p2) return null;

    const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    const headLen = opts.isPrimary ? 34 : 27;
    const headSpread = Math.PI / 6.2;

    const lineEndX = p2.x - (headLen * 0.72) * Math.cos(angle);
    const lineEndY = p2.y - (headLen * 0.72) * Math.sin(angle);

    const wing1X = p2.x - headLen * Math.cos(angle - headSpread);
    const wing1Y = p2.y - headLen * Math.sin(angle - headSpread);
    const wing2X = p2.x - headLen * Math.cos(angle + headSpread);
    const wing2Y = p2.y - headLen * Math.sin(angle + headSpread);

    const dashAttr = opts.dashed ? 'stroke-dasharray="14 10"' : '';
    const originCircle = opts.isPrimary
      ? `<circle cx="${p1.x}" cy="${p1.y}" r="18" fill="${opts.color}" opacity="0.28"/>
         <circle cx="${p1.x}" cy="${p1.y}" r="8" fill="${opts.color}" opacity="${opts.opacity}"/>`
      : `<circle cx="${p1.x}" cy="${p1.y}" r="6" fill="${opts.color}" opacity="${opts.opacity}"/>`;

    let badgeMarkup = '';
    if (promo && opts.isPrimary) {
      badgeMarkup = `
        <g transform="translate(${p2.x}, ${p2.y - 32})">
          <rect x="-26" y="-13" width="52" height="24" rx="6" fill="#161b22" stroke="${opts.color}" stroke-width="2"/>
          <text x="0" y="4" text-anchor="middle" fill="#edf0f5" font-size="14" font-weight="700" font-family="Segoe UI, system-ui, sans-serif">=${promo}</text>
        </g>`;
    } else if (opts.rankBadge && !opts.dashed) {
      const midX = p1.x + (p2.x - p1.x) * 0.35;
      const midY = p1.y + (p2.y - p1.y) * 0.35;
      badgeMarkup = `
        <g transform="translate(${midX}, ${midY})">
          <circle cx="0" cy="0" r="12" fill="#161b22" stroke="${opts.color}" stroke-width="2"/>
          <text x="0" y="4.5" text-anchor="middle" fill="#edf0f5" font-size="12" font-weight="700" font-family="Segoe UI, system-ui, sans-serif">${opts.rankBadge}</text>
        </g>`;
    }

    return `
      <g filter="url(#nc-arrow-shadow)">
        ${originCircle}
        <line x1="${p1.x}" y1="${p1.y}" x2="${lineEndX}" y2="${lineEndY}"
          stroke="${opts.color}" stroke-width="${opts.strokeWidth}" stroke-linecap="round"
          opacity="${opts.opacity}" ${dashAttr}/>
        <polygon points="${p2.x},${p2.y} ${wing1X},${wing1Y} ${wing2X},${wing2Y}"
          fill="${opts.color}" opacity="${Math.min(1, opts.opacity + 0.08)}"/>
        ${badgeMarkup}
      </g>`;
  }
}
