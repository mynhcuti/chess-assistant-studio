import { Chess } from 'chess.js';
import { validateChessFen } from '../core/chess-analyzer';
import {
  type BoardAdapter,
  computeSquareScreenCenter,
  inferBasicCastling,
  inferEnPassantSquare,
  matrixToPlacement,
} from './types';

const FILES = 'abcdefgh';
const BOARD_SELECTORS = ['wc-chess-board', 'chess-board', '#board-single', '.chessboard'];

export class ChessComAdapter implements BoardAdapter {
  readonly platform = 'chess.com' as const;
  private lastPlacement: string | null = null;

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

    const coords = boardEl.querySelectorAll<HTMLElement>('text, .coordinate-light, .coordinate-dark');
    const boardRect = boardEl.getBoundingClientRect();
    for (const c of coords) {
      const txt = (c.textContent ?? '').trim();
      if (txt === '1' || txt === '8') {
        const cr = c.getBoundingClientRect();
        const relY = (cr.top + cr.height / 2 - boardRect.top) / boardRect.height;
        if (txt === '1' && relY < 0.3) return true;
        if (txt === '8' && relY > 0.7) return true;
      }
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

    // Ưu tiên 1: Dựng lại chính xác từ biên bản nước đi bằng chess.js và đối chiếu với bàn cờ DOM
    const replayedFen = this.tryReplayFromMoveList(domPlacement);
    if (replayedFen && validateChessFen(replayedFen)) {
      this.lastPlacement = domPlacement;
      return replayedFen;
    }

    // Ưu tiên 2: Dựng trực tiếp từ ma trận bàn cờ (hỗ trợ Puzzle, ván cờ chấp, Custom FEN)
    const turn = this.detectActiveTurn(boardEl);
    const castling = inferBasicCastling(domPlacement);
    const ep = inferEnPassantSquare(this.lastPlacement, domPlacement, turn);
    this.lastPlacement = domPlacement;

    const candidateFen = `${domPlacement} ${turn} ${castling} ${ep} 0 1`;
    return validateChessFen(candidateFen) ? candidateFen : null;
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
      for (const node of nodes) {
        const san = this.extractSanFromNode(node);
        if (!san) continue;
        try {
          chess.move(san);
        } catch {
          break;
        }
        if (chess.fen().split(' ')[0] === targetPlacement) {
          return chess.fen();
        }
      }
    }
    return null;
  }

  private extractSanFromNode(node: HTMLElement): string | null {
    // Chess.com đôi khi dùng icon figurine (<span data-figurine="N">) thay vì chữ N
    const figurine = node.querySelector<HTMLElement>('[data-figurine]')?.getAttribute('data-figurine') ?? '';
    let raw = (node.textContent ?? '').trim().replace(/\s+/g, '');
    if (!raw || /^\d+\.?$/.test(raw)) return null;
    if (figurine && !/^[KQRBN]/.test(raw) && !raw.startsWith('O-O')) {
      raw = figurine + raw;
    }
    return raw.replace(/[?!+#]+$/, (m) => (m.includes('#') ? '#' : m.includes('+') ? '+' : ''));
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
    // Kiểm tra quân vừa đặt xuống ô highlight
    const highlights = Array.from(boardEl.querySelectorAll<HTMLElement>('.highlight'));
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

    // Kiểm tra đồng hồ bên đang chạy
    const flipped = this.isFlipped(boardEl);
    if (document.querySelector('.clock-bottom.clock-player-turn')) {
      return flipped ? 'b' : 'w';
    }
    if (document.querySelector('.clock-top.clock-player-turn')) {
      return flipped ? 'w' : 'b';
    }
    return 'w';
  }
}
