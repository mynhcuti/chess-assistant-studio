export type SupportedPlatform = 'chess.com' | 'lichess.org';

export interface BoardAdapter {
  readonly platform: SupportedPlatform;
  findBoardElement(): HTMLElement | null;
  isFlipped(boardEl: HTMLElement): boolean;
  getUserColor(boardEl: HTMLElement): 'w' | 'b';
  readFen(boardEl: HTMLElement): string | null;
  getSquareCenter(boardEl: HTMLElement, square: string): { x: number; y: number } | null;
  findPieceElementAt(boardEl: HTMLElement, square: string): HTMLElement | null;
  selectPromotionPiece(promoChar: string, color: 'w' | 'b'): Promise<boolean>;
}

const FILES = 'abcdefgh';

export function matrixToPlacement(matrix: Array<Array<string | null>>): string {
  return matrix
    .map((row) => {
      let line = '';
      let empty = 0;
      for (const cell of row) {
        if (cell) {
          if (empty > 0) {
            line += String(empty);
            empty = 0;
          }
          line += cell;
        } else {
          empty++;
        }
      }
      if (empty > 0) line += String(empty);
      return line;
    })
    .join('/');
}

export function computeSquareScreenCenter(
  boardEl: HTMLElement,
  square: string,
  flipped: boolean,
): { x: number; y: number } | null {
  if (!square || square.length < 2) return null;
  const fileIdx = FILES.indexOf(square[0].toLowerCase());
  const rankNum = parseInt(square[1], 10);
  if (fileIdx < 0 || fileIdx > 7 || isNaN(rankNum) || rankNum < 1 || rankNum > 8) return null;

  const rect = boardEl.getBoundingClientRect();
  if (rect.width < 80 || rect.height < 80) return null;

  const col = flipped ? 7 - fileIdx : fileIdx;
  const row = flipped ? rankNum - 1 : 8 - rankNum;

  return {
    x: rect.left + ((col + 0.5) * rect.width) / 8,
    y: rect.top + ((row + 0.5) * rect.height) / 8,
  };
}

export function inferBasicCastling(placement: string): string {
  const rows = placement.split('/');
  if (rows.length !== 8) return '-';

  const expand = (r: string): Array<string | null> => {
    const out: Array<string | null> = [];
    for (const ch of r) {
      if (ch >= '1' && ch <= '8') {
        for (let i = 0; i < Number(ch); i++) out.push(null);
      } else {
        out.push(ch);
      }
    }
    return out;
  };

  const rank8 = expand(rows[0]);
  const rank1 = expand(rows[7]);
  let rights = '';
  if (rank1[4] === 'K') {
    if (rank1[7] === 'R') rights += 'K';
    if (rank1[0] === 'R') rights += 'Q';
  }
  if (rank8[4] === 'k') {
    if (rank8[7] === 'r') rights += 'k';
    if (rank8[0] === 'r') rights += 'q';
  }
  return rights || '-';
}

export function inferEnPassantSquare(
  prevPlacement: string | null,
  currPlacement: string,
  nextTurn: 'w' | 'b',
): string {
  if (!prevPlacement || prevPlacement === currPlacement) return '-';
  const expand = (placement: string): Array<Array<string | null>> =>
    placement.split('/').map((row) => {
      const cells: Array<string | null> = [];
      for (const ch of row) {
        if (ch >= '1' && ch <= '8') {
          for (let i = 0; i < Number(ch); i++) cells.push(null);
        } else {
          cells.push(ch);
        }
      }
      return cells;
    });

  try {
    const prev = expand(prevPlacement);
    const curr = expand(currPlacement);
    if (prev.length !== 8 || curr.length !== 8) return '-';

    if (nextTurn === 'b') {
      // Trắng vừa đi: kiểm tra tốt Trắng nhảy từ hàng 2 (idx 6) lên hàng 4 (idx 4)
      for (let c = 0; c < 8; c++) {
        if (prev[6][c] === 'P' && curr[6][c] === null && curr[5][c] === null && curr[4][c] === 'P') {
          return `${FILES[c]}3`;
        }
      }
    } else {
      // Đen vừa đi: kiểm tra tốt Đen nhảy từ hàng 7 (idx 1) xuống hàng 5 (idx 3)
      for (let c = 0; c < 8; c++) {
        if (prev[1][c] === 'p' && curr[1][c] === null && curr[2][c] === null && curr[3][c] === 'p') {
          return `${FILES[c]}6`;
        }
      }
    }
  } catch {
    return '-';
  }
  return '-';
}
