import { Chess } from 'chess.js';
import { validateChessFen } from '../core/chess-analyzer';
import {
  type BoardAdapter,
  computeSquareScreenCenter,
  inferBasicCastling,
  inferEnPassantSquare,
  inferTurnFromPlacementDiff,
  matrixToPlacement,
} from './types';

const FILES = 'abcdefgh';
const STARTING_PLACEMENT = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
const STARTING_FEN = `${STARTING_PLACEMENT} w KQkq - 0 1`;
const BOARD_SELECTORS = ['wc-chess-board', 'chess-board', '#board-single', '.chessboard'];

export class ChessComAdapter implements BoardAdapter {
  readonly platform = 'chess.com' as const;
  private lastPlacement: string | null = null;
  private lastFen: string | null = null;

  resetState(): void {
    this.lastPlacement = null;
    this.lastFen = null;
  }

  findBoardElement(): HTMLElement | null {
    for (const sel of BOARD_SELECTORS) {
      const candidates = Array.from(document.querySelectorAll<HTMLElement>(sel));
      for (const el of candidates) {
        if (this.isValidBoardBox(el)) return el;
      }
    }
    // Fallback: tìm container chứa >= 2 quân cờ .piece
    const pieces = document.querySelectorAll<HTMLElement>('.piece');
    for (const p of pieces) {
      const parent = p.closest<HTMLElement>('wc-chess-board, chess-board, .board') ?? p.parentElement;
      if (parent && this.isValidBoardBox(parent)) return parent;
    }
    return null;
  }

  private isValidBoardBox(el: HTMLElement): boolean {
    const rect = el.getBoundingClientRect();
    if (rect.width < 140 || rect.height < 140) return false;
    const ratio = rect.width / rect.height;
    return ratio >= 0.85 && ratio <= 1.18;
  }

  isFlipped(boardEl: HTMLElement): boolean {
    if (
      boardEl.classList.contains('flipped') ||
      boardEl.parentElement?.classList.contains('flipped') ||
      boardEl.closest('.board-flipped')
    ) {
      return true;
    }
    const attr =
      boardEl.getAttribute('orientation') ||
      boardEl.getAttribute('board-orientation') ||
      boardEl.getAttribute('data-orientation');
    if (attr === 'black') return true;
    if (attr === 'white') return false;

    // Kiểm tra nhãn tọa độ gốc của Chess.com (tuyệt đối bỏ qua SVG overlay của NovaChess!)
    const roots: Array<ParentNode> = [boardEl];
    if (boardEl.shadowRoot) roots.push(boardEl.shadowRoot);
    const boardRect = boardEl.getBoundingClientRect();

    for (const root of roots) {
      const coords = root.querySelectorAll<HTMLElement>(
        'svg.coordinates text, .coordinates text, .coordinate-light, .coordinate-dark',
      );
      for (const c of coords) {
        if (c.closest('[data-novachess-overlay]')) continue;
        const txt = (c.textContent ?? '').trim();
        if (txt === '1' || txt === '8') {
          const cr = c.getBoundingClientRect();
          if (cr.width <= 0 || cr.height <= 0) continue;
          const relY = (cr.top + cr.height / 2 - boardRect.top) / boardRect.height;
          if (txt === '1' && relY < 0.25) return true;
          if (txt === '8' && relY > 0.75) return true;
          if (txt === '1' && relY > 0.75) return false;
          if (txt === '8' && relY < 0.25) return false;
        }
      }
    }

    // Dự phòng khi người dùng tắt hiển thị tọa độ: kiểm tra màu đồng hồ phía dưới bàn cờ
    if (document.querySelector('.clock-bottom.clock-black, #board-layout-player-bottom .clock-black')) {
      return true;
    }
    if (document.querySelector('.clock-bottom.clock-white, #board-layout-player-bottom .clock-white')) {
      return false;
    }

    return false;
  }

  getUserColor(boardEl: HTMLElement): 'w' | 'b' {
    return this.isFlipped(boardEl) ? 'b' : 'w';
  }

  getSquareCenter(boardEl: HTMLElement, square: string): { x: number; y: number } | null {
    return computeSquareScreenCenter(boardEl, square, this.isFlipped(boardEl));
  }

  findPieceElementAt(boardEl: HTMLElement, square: string): HTMLElement | null {
    if (!square || square.length < 2) return null;
    const fileNum = FILES.indexOf(square[0].toLowerCase()) + 1;
    const rankNum = parseInt(square[1], 10);
    if (fileNum < 1 || rankNum < 1 || rankNum > 8) return null;

    const selectors = [
      `.piece.square-${fileNum}${rankNum}`,
      `.piece.square-0${fileNum}0${rankNum}`,
      `.piece[data-square="${square}"]`,
    ];

    const roots: Array<ParentNode> = [boardEl];
    if (boardEl.shadowRoot) roots.push(boardEl.shadowRoot);

    for (const root of roots) {
      for (const sel of selectors) {
        const found = root.querySelector<HTMLElement>(sel);
        if (found && this.isVisiblePiece(found)) return found;
      }
    }
    return null;
  }

  async selectPromotionPiece(promoChar: string, color: 'w' | 'b'): Promise<boolean> {
    const p = promoChar.toLowerCase();
    const selectors = [
      `.promotion-piece.${color}${p}`,
      `.promotion-piece.w${p}`,
      `.promotion-piece.b${p}`,
      `[data-piece="${color}${p}"]`,
      `[data-piece="${p}"]`,
    ];

    for (const sel of selectors) {
      const el = document.querySelector<HTMLElement>(sel);
      if (el) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          el.dispatchEvent(
            new MouseEvent('click', {
              bubbles: true,
              clientX: r.left + r.width / 2,
              clientY: r.top + r.height / 2,
            }),
          );
          return true;
        }
      }
    }
    return false;
  }

  readFen(boardEl: HTMLElement): string | null {
    const domPlacement = this.scrapePlacement(boardEl);
    if (!domPlacement) return null;

    // Ưu tiên 0: Nếu bàn cờ không thay đổi vị trí quân (chỉ click chọn quân / đồng hồ chạy), trả về FEN cũ tức thì
    if (domPlacement === this.lastPlacement && this.lastFen) {
      return this.lastFen;
    }

    // Thế cờ xuất phát tiêu chuẩn -> luôn là lượt Trắng
    if (domPlacement === STARTING_PLACEMENT && this.countMoveListPlies() === 0) {
      this.lastPlacement = domPlacement;
      this.lastFen = STARTING_FEN;
      return STARTING_FEN;
    }

    // Ưu tiên 1: Thử khớp nhanh 1 nước đi hợp lệ từ FEN ngay trước đó (~0.3 ms, chính xác tuyệt đối lượt đi)
    const steppedFen = this.trySingleMoveFromLastFen(domPlacement);
    if (steppedFen) {
      this.lastPlacement = domPlacement;
      this.lastFen = steppedFen;
      return steppedFen;
    }

    // Ưu tiên 2: Dựng lại chính xác từ biên bản nước đi bằng chess.js (lấy khớp cuối cùng tránh lặp thế cờ)
    const replayedFen = this.tryReplayFromMoveList(domPlacement);
    if (replayedFen && validateChessFen(replayedFen)) {
      this.lastPlacement = domPlacement;
      this.lastFen = replayedFen;
      return replayedFen;
    }

    // Ưu tiên 3: Suy luận lượt đi bằng hiệu ma trận quân cờ trước/sau, sau đó mới dùng đồng hồ / biên bản / highlight
    const diffTurn = inferTurnFromPlacementDiff(this.lastPlacement, domPlacement);
    const turn = diffTurn ?? this.detectActiveTurn(boardEl);
    const castling = inferBasicCastling(domPlacement);
    const ep = inferEnPassantSquare(this.lastPlacement, domPlacement, turn);

    const candidateFen = `${domPlacement} ${turn} ${castling} ${ep} 0 1`;
    if (validateChessFen(candidateFen)) {
      this.lastPlacement = domPlacement;
      this.lastFen = candidateFen;
      return candidateFen;
    }
    return null;
  }

  private trySingleMoveFromLastFen(targetPlacement: string): string | null {
    if (!this.lastFen) return null;
    try {
      const chess = new Chess(this.lastFen);
      const moves = chess.moves({ verbose: true });
      for (const mv of moves) {
        chess.move(mv);
        const fen = chess.fen();
        if (fen.split(' ')[0] === targetPlacement) {
          return fen;
        }
        chess.undo();
      }
    } catch {
      return null;
    }
    return null;
  }

  private countMoveListPlies(): number {
    const listSelectors = [
      'wc-simple-move-list .main-line-ply',
      'wc-move-list .node',
      '.vertical-move-list .node',
      'vertical-move-list .node',
      '.move-list .node',
    ];
    for (const sel of listSelectors) {
      const nodes = document.querySelectorAll<HTMLElement>(sel);
      if (nodes.length > 0) return nodes.length;
    }
    return 0;
  }

  private tryReplayFromMoveList(targetPlacement: string): string | null {
    const listSelectors = [
      'wc-simple-move-list .main-line-ply',
      'wc-move-list .node',
      '.vertical-move-list .node',
      'vertical-move-list .node',
      '.move-list .node',
    ];

    for (const sel of listSelectors) {
      const nodes = Array.from(document.querySelectorAll<HTMLElement>(sel));
      if (nodes.length === 0) continue;

      const chess = new Chess();
      let lastMatchedFen: string | null = null;
      for (const node of nodes) {
        const san = this.extractSanFromNode(node);
        if (!san) continue;
        try {
          chess.move(san);
        } catch {
          break;
        }
        if (chess.fen().split(' ')[0] === targetPlacement) {
          lastMatchedFen = chess.fen();
        }
      }
      if (lastMatchedFen) return lastMatchedFen;
    }
    return null;
  }

  private extractSanFromNode(node: HTMLElement): string | null {
    // Chess.com dùng <span data-figurine="N"> hoặc <span class="icon-font-chess knight-white">
    let figurine =
      node.querySelector<HTMLElement>('[data-figurine]')?.getAttribute('data-figurine') ?? '';
    if (!figurine) {
      const iconEl = node.querySelector<HTMLElement>('.icon-font-chess');
      const iconCls = (iconEl?.className ?? '').toLowerCase();
      if (iconCls.includes('knight')) figurine = 'N';
      else if (iconCls.includes('bishop')) figurine = 'B';
      else if (iconCls.includes('rook')) figurine = 'R';
      else if (iconCls.includes('queen')) figurine = 'Q';
      else if (iconCls.includes('king')) figurine = 'K';
    }
    let raw = (node.textContent ?? '').trim().replace(/\s+/g, '');
    if (!raw || /^\d+\.?$/.test(raw)) return null;
    if (figurine && !/^[KQRBN]/.test(raw) && !raw.startsWith('O-O')) {
      raw = figurine + raw;
    }
    return raw.replace(/[?!+#]+$/, (m) => (m.includes('#') ? '#' : m.includes('+') ? '+' : ''));
  }

  scrapeMoveHistory(): string[] {
    const listSelectors = [
      'wc-simple-move-list .main-line-ply',
      'wc-move-list .node',
      '.vertical-move-list .node',
      'vertical-move-list .node',
      '.move-list .node',
    ];

    for (const sel of listSelectors) {
      const nodes = Array.from(document.querySelectorAll<HTMLElement>(sel));
      if (nodes.length === 0) continue;

      const moves: string[] = [];
      for (const node of nodes) {
        const san = this.extractSanFromNode(node);
        if (san) moves.push(san);
      }
      if (moves.length > 0) return moves;
    }
    return [];
  }

  private scrapePlacement(boardEl: HTMLElement): string | null {
    const rect = boardEl.getBoundingClientRect();
    const flipped = this.isFlipped(boardEl);
    const roots: Array<ParentNode> = [boardEl];
    if (boardEl.shadowRoot) roots.push(boardEl.shadowRoot);

    const pieceEls: HTMLElement[] = [];
    for (const root of roots) {
      root.querySelectorAll<HTMLElement>('.piece').forEach((el) => pieceEls.push(el));
    }

    const matrix: Array<Array<string | null>> = Array.from({ length: 8 }, () =>
      Array<string | null>(8).fill(null),
    );
    let count = 0;

    for (const el of pieceEls) {
      if (!this.isVisiblePiece(el)) continue;
      const symbol = this.parsePieceSymbol(el);
      if (!symbol) continue;
      const pos = this.parsePiecePosition(el, rect, flipped);
      if (!pos) continue;

      matrix[pos.row][pos.col] = symbol;
      count++;
    }

    return count >= 2 ? matrixToPlacement(matrix) : null;
  }

  private isVisiblePiece(el: HTMLElement): boolean {
    const cls = el.className || '';
    if (cls.includes(' ghost') || cls.includes('captured') || cls.includes('fade')) return false;
    if (el.style.display === 'none' || el.style.visibility === 'hidden' || el.style.opacity === '0') {
      return false;
    }
    return true;
  }

  private parsePieceSymbol(el: HTMLElement): string | null {
    const cls = `${el.className || ''} ${el.getAttribute('data-piece') || ''}`.toLowerCase();
    const match = cls.match(/\b([wb])([kqrbnp])\b/);
    if (match) {
      return match[1] === 'w' ? match[2].toUpperCase() : match[2];
    }

    const bg = (el.style.backgroundImage || window.getComputedStyle(el).backgroundImage || '').toLowerCase();
    const imgMatch = bg.match(/\/([wb])([kqrbnp])\.(?:png|svg|webp)/);
    if (imgMatch) {
      return imgMatch[1] === 'w' ? imgMatch[2].toUpperCase() : imgMatch[2];
    }
    return null;
  }

  private parsePiecePosition(
    el: HTMLElement,
    boardRect: DOMRect,
    flipped: boolean,
  ): { row: number; col: number } | null {
    const cls = `${el.className || ''} ${el.getAttribute('data-square') || ''}`;
    const numMatch = cls.match(/square-0?([1-8])0?([1-8])/);
    if (numMatch) {
      const fileNum = parseInt(numMatch[1], 10);
      const rankNum = parseInt(numMatch[2], 10);
      return { col: fileNum - 1, row: 8 - rankNum };
    }

    const algMatch = cls.match(/\b([a-h])([1-8])\b/i);
    if (algMatch) {
      const col = FILES.indexOf(algMatch[1].toLowerCase());
      const row = 8 - parseInt(algMatch[2], 10);
      return { row, col };
    }

    // Dự phòng bằng khung hình học trên bàn cờ
    const r = el.getBoundingClientRect();
    if (r.width > 5 && boardRect.width > 80) {
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      let col = Math.max(0, Math.min(7, Math.floor(((cx - boardRect.left) / boardRect.width) * 8)));
      let row = Math.max(0, Math.min(7, Math.floor(((cy - boardRect.top) / boardRect.height) * 8)));
      if (flipped) {
        col = 7 - col;
        row = 7 - row;
      }
      return { row, col };
    }
    return null;
  }

  private detectActiveTurn(boardEl: HTMLElement): 'w' | 'b' {
    // 1. Ưu tiên đồng hồ đang chạy (không bị ảnh hưởng khi người chơi click chọn quân / vẽ mũi tên)
    if (document.querySelector('.clock-white.clock-player-turn')) return 'w';
    if (document.querySelector('.clock-black.clock-player-turn')) return 'b';

    const flipped = this.isFlipped(boardEl);
    if (document.querySelector('.clock-bottom.clock-player-turn')) {
      return flipped ? 'b' : 'w';
    }
    if (document.querySelector('.clock-top.clock-player-turn')) {
      return flipped ? 'w' : 'b';
    }

    // 2. Dựa trên tính chẵn/lẻ số nửa nước đi (ply) trong biên bản
    const plyCount = this.countMoveListPlies();
    if (plyCount > 0) {
      return plyCount % 2 === 0 ? 'w' : 'b';
    }

    // 3. Dự phòng cuối: Kiểm tra 2 ô highlight nước đi cuối cùng (bỏ qua khi chỉ có 1 ô chọn quân)
    const roots: Array<ParentNode> = [boardEl];
    if (boardEl.shadowRoot) roots.push(boardEl.shadowRoot);
    const highlights: HTMLElement[] = [];
    for (const root of roots) {
      root.querySelectorAll<HTMLElement>('.highlight').forEach((h) => {
        if (!h.closest('[data-novachess-overlay]')) highlights.push(h);
      });
    }

    if (highlights.length === 2) {
      for (let i = highlights.length - 1; i >= 0; i--) {
        const cls = highlights[i].className || '';
        const m = cls.match(/square-0?([1-8])0?([1-8])/);
        if (!m) continue;
        const sq = `${FILES[parseInt(m[1], 10) - 1]}${m[2]}`;
        const pieceEl = this.findPieceElementAt(boardEl, sq);
        if (pieceEl) {
          const sym = this.parsePieceSymbol(pieceEl);
          if (sym) {
            return sym === sym.toUpperCase() ? 'b' : 'w';
          }
        }
      }
    }

    return 'w';
  }
}
