import { Chess } from 'chess.js';
import { validateChessFen } from '../core/chess-analyzer';
import {
  type BoardAdapter,
  computeSquareScreenCenter,
  inferBasicCastling,
  inferEnPassantSquare,
  matrixToPlacement,
} from './types';

const ROLE_MAP: Record<string, string> = {
  king: 'k',
  queen: 'q',
  rook: 'r',
  bishop: 'b',
  knight: 'n',
  pawn: 'p',
};

const PROMO_ROLE_NAME: Record<string, string> = {
  q: 'queen',
  n: 'knight',
  r: 'rook',
  b: 'bishop',
};

export class LichessAdapter implements BoardAdapter {
  readonly platform = 'lichess.org' as const;
  private lastPlacement: string | null = null;

  findBoardElement(): HTMLElement | null {
    const boards = Array.from(document.querySelectorAll<HTMLElement>('cg-board'));
    if (boards.length === 0) return null;

    // Chọn bàn cờ chính có diện tích lớn nhất trên màn hình
    boards.sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      return rb.width * rb.height - ra.width * ra.height;
    });

    const main = boards[0];
    const rect = main.getBoundingClientRect();
    return rect.width >= 140 && rect.height >= 140 ? main : null;
  }

  isFlipped(boardEl: HTMLElement): boolean {
    const wrap = boardEl.closest('.cg-wrap');
    return Boolean(wrap?.classList.contains('orientation-black'));
  }

  getUserColor(boardEl: HTMLElement): 'w' | 'b' {
    return this.isFlipped(boardEl) ? 'b' : 'w';
  }

  getSquareCenter(boardEl: HTMLElement, square: string): { x: number; y: number } | null {
    return computeSquareScreenCenter(boardEl, square, this.isFlipped(boardEl));
  }

  findPieceElementAt(boardEl: HTMLElement, square: string): HTMLElement | null {
    const center = this.getSquareCenter(boardEl, square);
    if (!center) return null;
    const boardRect = boardEl.getBoundingClientRect();
    const tol = boardRect.width / 16;

    const pieces = Array.from(boardEl.querySelectorAll<HTMLElement>('piece'));
    for (const p of pieces) {
      if (p.classList.contains('ghost')) continue;
      const r = p.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      if (Math.abs(cx - center.x) <= tol && Math.abs(cy - center.y) <= tol) {
        return p;
      }
    }
    return null;
  }

  async selectPromotionPiece(promoChar: string): Promise<boolean> {
    const roleName = PROMO_ROLE_NAME[promoChar.toLowerCase()] ?? 'queen';
    const choicePiece = document.querySelector<HTMLElement>(
      `#promotion-choice piece.${roleName}, .promotion-choice piece.${roleName}`,
    );
    const squareTarget = choicePiece?.closest<HTMLElement>('square') ?? choicePiece;
    if (squareTarget) {
      const r = squareTarget.getBoundingClientRect();
      squareTarget.dispatchEvent(
        new MouseEvent('mousedown', {
          bubbles: true,
          clientX: r.left + r.width / 2,
          clientY: r.top + r.height / 2,
        }),
      );
      squareTarget.dispatchEvent(
        new MouseEvent('click', {
          bubbles: true,
          clientX: r.left + r.width / 2,
          clientY: r.top + r.height / 2,
        }),
      );
      return true;
    }
    return false;
  }

  readFen(boardEl: HTMLElement): string | null {
    const domPlacement = this.scrapePlacement(boardEl);
    if (!domPlacement) return null;

    // 1. Tái tạo chính xác từ biên bản nước đi Lichess (kwdb / move)
    const replayed = this.tryReplayFromMoveList(domPlacement);
    if (replayed && validateChessFen(replayed)) {
      this.lastPlacement = domPlacement;
      return replayed;
    }

    // 2. Dựng trực tiếp từ cg-board (Puzzle, Board Editor, From Position)
    const turn = this.detectActiveTurn(boardEl);
    const castling = inferBasicCastling(domPlacement);
    const ep = inferEnPassantSquare(this.lastPlacement, domPlacement, turn);
    this.lastPlacement = domPlacement;

    const fen = `${domPlacement} ${turn} ${castling} ${ep} 0 1`;
    return validateChessFen(fen) ? fen : null;
  }

  private tryReplayFromMoveList(targetPlacement: string): string | null {
    const moveNodes = Array.from(
      document.querySelectorAll<HTMLElement>('l4x kwdb, rm6 kwdb, .tview2 move:not(.empty)'),
    );
    if (moveNodes.length === 0) return null;

    const chess = new Chess();
    for (const node of moveNodes) {
      const raw = (node.textContent ?? '').trim().split(/\s+/)[0];
      if (!raw || /^\d+\./.test(raw)) continue;
      try {
        chess.move(raw);
      } catch {
        break;
      }
      if (chess.fen().split(' ')[0] === targetPlacement) {
        return chess.fen();
      }
    }
    return null;
  }

  private scrapePlacement(boardEl: HTMLElement): string | null {
    const boardRect = boardEl.getBoundingClientRect();
    if (boardRect.width < 100 || boardRect.height < 100) return null;

    const flipped = this.isFlipped(boardEl);
    const matrix: Array<Array<string | null>> = Array.from({ length: 8 }, () =>
      Array<string | null>(8).fill(null),
    );

    let count = 0;
    const pieces = Array.from(boardEl.querySelectorAll<HTMLElement>('piece'));

    for (const p of pieces) {
      if (p.classList.contains('ghost') || p.classList.contains('fade')) continue;
      const sym = this.parsePieceClass(p);
      if (!sym) continue;

      const r = p.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;

      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      if (
        cx < boardRect.left - 4 ||
        cx > boardRect.right + 4 ||
        cy < boardRect.top - 4 ||
        cy > boardRect.bottom + 4
      ) {
        continue;
      }

      let col = Math.max(0, Math.min(7, Math.floor(((cx - boardRect.left) / boardRect.width) * 8)));
      let row = Math.max(0, Math.min(7, Math.floor(((cy - boardRect.top) / boardRect.height) * 8)));
      if (flipped) {
        col = 7 - col;
        row = 7 - row;
      }

      matrix[row][col] = sym;
      count++;
    }

    return count >= 2 ? matrixToPlacement(matrix) : null;
  }

  private parsePieceClass(el: HTMLElement): string | null {
    const isWhite = el.classList.contains('white');
    const isBlack = el.classList.contains('black');
    if (!isWhite && !isBlack) return null;

    for (const [role, ch] of Object.entries(ROLE_MAP)) {
      if (el.classList.contains(role)) {
        return isWhite ? ch.toUpperCase() : ch;
      }
    }
    return null;
  }

  private detectActiveTurn(boardEl: HTMLElement): 'w' | 'b' {
    // Ô last-move chứa quân vừa đi xong
    const lastMoveSquares = Array.from(boardEl.querySelectorAll<HTMLElement>('square.last-move'));
    const pieces = Array.from(boardEl.querySelectorAll<HTMLElement>('piece:not(.ghost)'));

    for (const sq of lastMoveSquares) {
      const sr = sq.getBoundingClientRect();
      const scx = sr.left + sr.width / 2;
      const scy = sr.top + sr.height / 2;
      for (const p of pieces) {
        const pr = p.getBoundingClientRect();
        if (
          Math.abs(pr.left + pr.width / 2 - scx) < sr.width * 0.35 &&
          Math.abs(pr.top + pr.height / 2 - scy) < sr.height * 0.35
        ) {
          const sym = this.parsePieceClass(p);
          if (sym) {
            return sym === sym.toUpperCase() ? 'b' : 'w';
          }
        }
      }
    }

    // Dự phòng bằng đồng hồ Lichess (.rclock-bottom.running)
    const flipped = this.isFlipped(boardEl);
    if (document.querySelector('.rclock-bottom.running')) {
      return flipped ? 'b' : 'w';
    }
    if (document.querySelector('.rclock-top.running')) {
      return flipped ? 'w' : 'b';
    }
    return 'w';
  }
}
