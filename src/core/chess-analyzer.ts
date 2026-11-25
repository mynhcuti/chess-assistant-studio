import { Chess, type Square, type PieceSymbol } from 'chess.js';
import type {
  MaterialBalance,
  PVLine,
  TacticalInsight,
  ThinkingStyle,
} from './types';

export const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3.15,
  r: 5,
  q: 9,
  k: 0,
};

export const VI_PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'Tốt',
  n: 'Mã',
  b: 'Tượng',
  r: 'Xe',
  q: 'Hậu',
  k: 'Vua',
};

export const PIECE_GLYPHS: Record<string, string> = {
  K: '♔',
  Q: '♕',
  R: '♖',
  B: '♗',
  N: '♘',
  P: '♙',
  k: '♚',
  q: '♛',
  r: '♜',
  b: '♝',
  n: '♞',
  p: '♟',
};

const CENTER_SQUARES = new Set(['e4', 'd4', 'e5', 'd5', 'c4', 'f4', 'c5', 'f5']);

export function validateChessFen(fen: string): boolean {
  if (!fen || typeof fen !== 'string') return false;
  try {
    new Chess(fen.trim());
    return true;
  } catch {
    return false;
  }
}

export function uciToSan(fen: string, uci: string): string {
  if (!fen || !uci || uci.length < 4) return uci;
  try {
    const chess = new Chess(fen);
    const from = uci.slice(0, 2) as Square;
    const to = uci.slice(2, 4) as Square;
    const promotion = uci.length >= 5 ? (uci[4].toLowerCase() as PieceSymbol) : undefined;
    const move = chess.move({ from, to, promotion });
    return move ? move.san : uci;
  } catch {
    return uci;
  }
}

export function pvUciToSan(fen: string, pvUci: string[], maxPlies = 6): string[] {
  const result: string[] = [];
  try {
    const chess = new Chess(fen);
    for (const uci of pvUci.slice(0, maxPlies)) {
      if (!uci || uci.length < 4) break;
      const from = uci.slice(0, 2) as Square;
      const to = uci.slice(2, 4) as Square;
      const promotion = uci.length >= 5 ? (uci[4].toLowerCase() as PieceSymbol) : undefined;
      const m = chess.move({ from, to, promotion });
      if (!m) break;
      result.push(m.san);
    }
  } catch {
    return pvUci.slice(0, maxPlies);
  }
  return result;
}

export function calculateMaterialBalance(fen: string): MaterialBalance | null {
  if (!fen) return null;
  const placement = fen.trim().split(/\s+/)[0];
  if (!placement) return null;

  let whiteScore = 0;
  let blackScore = 0;

  for (const ch of placement) {
    if (ch === '/' || (ch >= '1' && ch <= '8')) continue;
    const lower = ch.toLowerCase() as PieceSymbol;
    const val = PIECE_VALUES[lower] ?? 0;
    if (ch === ch.toUpperCase()) {
      whiteScore += val;
    } else {
      blackScore += val;
    }
  }

  whiteScore = Math.round(whiteScore * 10) / 10;
  blackScore = Math.round(blackScore * 10) / 10;
  const diff = Math.round((whiteScore - blackScore) * 10) / 10;

  let summaryText = 'Lực lượng cân bằng';
  if (diff >= 0.8) summaryText = `Trắng hơn +${diff.toFixed(1).replace(/\.0$/, '')} chất`;
  else if (diff <= -0.8) summaryText = `Đen hơn +${Math.abs(diff).toFixed(1).replace(/\.0$/, '')} chất`;

  return { whiteScore, blackScore, diff, summaryText };
}

export function formatEvalDisplay(
  whiteEval: number,
  whiteMateIn: number | null,
): { badge: string; verdict: string; whitePercent: number } {
  if (whiteMateIn !== null) {
    const moves = Math.abs(whiteMateIn);
    if (whiteMateIn > 0) {
      return {
        badge: `+M${moves}`,
        verdict: `Trắng chiếu hết sau ${moves} nước`,
        whitePercent: 98,
      };
    }
    return {
      badge: `-M${moves}`,
      verdict: `Đen chiếu hết sau ${moves} nước`,
      whitePercent: 2,
    };
  }

  const clamped = Math.max(-12, Math.min(12, whiteEval));
  // Sigmoid win-probability curve similar to Lichess / Stockfish WDL
  const whitePercent = Math.round(
    Math.max(4, Math.min(96, 50 + 50 * (2 / (1 + Math.exp(-0.36 * clamped)) - 1))),
  );

  const sign = whiteEval > 0 ? '+' : '';
  const badge = `${sign}${whiteEval.toFixed(2)}`;

  const abs = Math.abs(whiteEval);
  if (abs < 0.3) {
    return { badge, verdict: 'Thế trận cân bằng', whitePercent };
  }
  const sideName = whiteEval > 0 ? 'Trắng' : 'Đen';
  const degree = abs >= 3.0 ? 'áp đảo' : abs >= 1.2 ? 'rõ rệt' : 'nhẹ';
  return {
    badge,
    verdict: `${sideName} ưu thế ${degree}`,
    whitePercent,
  };
}

/**
 * Mô tả nước đi & nhận diện đòn chiến thuật thật sự bằng `chess.js`
 */
export function analyzeMoveTactics(
  fen: string,
  uci: string,
  whiteEval: number,
  whiteMateIn: number | null,
): TacticalInsight {
  const fallback: TacticalInsight = {
    category: 'positional',
    badge: 'Điều quân chiến lược',
    accentColor: '#4b8bf4',
    headline: uci.toUpperCase(),
    explanation: 'Cải thiện vị trí đứng của quân cờ và kiểm soát các ô trọng yếu.',
  };

  if (!fen || !uci || uci.length < 4) return fallback;

  try {
    const chess = new Chess(fen);
    const moverColor = chess.turn();
    const enemyColor = moverColor === 'w' ? 'b' : 'w';
    const from = uci.slice(0, 2) as Square;
    const to = uci.slice(2, 4) as Square;
    const promotion = uci.length >= 5 ? (uci[4].toLowerCase() as PieceSymbol) : undefined;

    const movingPiece = chess.get(from);
    const capturedPiece = chess.get(to);
    const moveObj = chess.move({ from, to, promotion });
    if (!moveObj || !movingPiece) return fallback;

    const pieceVi = VI_PIECE_NAMES[movingPiece.type];
    const glyph =
      PIECE_GLYPHS[moverColor === 'w' ? movingPiece.type.toUpperCase() : movingPiece.type] ?? '';
    const sideAdvantage = moverColor === 'w' ? whiteEval : -whiteEval;
    const sideMate =
      whiteMateIn === null ? null : moverColor === 'w' ? whiteMateIn : -whiteMateIn;

    // 1. Chiếu hết ngay hoặc nằm trong chuỗi chiếu hết cưỡng bức
    if (chess.isCheckmate() || (sideMate !== null && sideMate > 0 && sideMate <= 6)) {
      return {
        category: 'checkmate',
        badge: chess.isCheckmate() ? 'Chiếu hết ngay' : `Sát cục sau ${sideMate} nước`,
        accentColor: '#e05a47',
        headline: `${glyph} ${moveObj.san} — ${pieceVi} ${from.toUpperCase()} → ${to.toUpperCase()}`,
        explanation: chess.isCheckmate()
          ? 'Đòn chiếu hết trực tiếp kết thúc ván đấu.'
          : `Mở đầu chuỗi nước cưỡng bức dẫn tới chiếu hết sau ${sideMate} nước.`,
      };
    }

    // 2. Nhập thành
    if (moveObj.isKingsideCastle() || moveObj.isQueensideCastle()) {
      const isShort = moveObj.isKingsideCastle();
      return {
        category: 'castling',
        badge: isShort ? 'Nhập thành ngắn' : 'Nhập thành dài',
        accentColor: '#2ea06b',
        headline: `${glyph} ${moveObj.san} (${isShort ? 'Cánh Vua' : 'Cánh Hậu'})`,
        explanation: isShort
          ? 'Đưa Vua vào góc an toàn và kích hoạt Xe ra cột trung tâm.'
          : 'Bảo vệ Vua ở cánh Hậu đồng thời đưa Xe chiếm ngay cột d trung tâm.',
      };
    }

    // 3. Phong cấp / Underpromotion
    if (moveObj.promotion) {
      const promoVi = VI_PIECE_NAMES[moveObj.promotion];
      const isUnder = moveObj.promotion !== 'q';
      return {
        category: 'promotion',
        badge: isUnder ? `Phong ${promoVi} (Độc chiêu)` : 'Phong Hậu',
        accentColor: '#d4a359',
        headline: `${glyph} ${moveObj.san} — Phong ${promoVi}`,
        explanation: isUnder
          ? `Kỹ thuật Underpromotion phong ${promoVi} nhằm tạo đòn chiếu bắt quân hoặc tránh bẫy hòa Pat.`
          : 'Đưa Tốt xuống hàng cuối phong Hậu, gia tăng tối đa hỏa lực trên bàn cờ.',
      };
    }

    // Kiểm tra các mục tiêu bị uy hiếp sau nước đi để phát hiện Đòn Chạc Đôi (Fork)
    const legalNextChecksAndTargets: PieceSymbol[] = [];
    // Đếm các ô đối phương có quân giá trị >= Mã đang bị quân tại ô `to` tấn công
    const board = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const sqCell = board[r][c];
        if (sqCell && sqCell.color === enemyColor && PIECE_VALUES[sqCell.type] >= 3) {
          if (chess.isAttacked(sqCell.square, moverColor)) {
            // Check if specifically attacked from `to` or newly exposed
            const attackers = chess.attackers(sqCell.square, moverColor);
            if (attackers.includes(to)) {
              legalNextChecksAndTargets.push(sqCell.type);
            }
          }
        }
      }
    }

    // 4. Ăn quân (Capture / En-passant)
    const capturedType = capturedPiece?.type ?? (moveObj.isEnPassant() ? 'p' : null);
    if (capturedType) {
      const capVi = VI_PIECE_NAMES[capturedType];
      const netGain = PIECE_VALUES[capturedType] - PIECE_VALUES[movingPiece.type];
      const enemyRecaptures = chess.isAttacked(to, enemyColor);

      if (netGain >= 1.5 || (!enemyRecaptures && PIECE_VALUES[capturedType] >= 1)) {
        return {
          category: 'material_gain',
          badge: !enemyRecaptures ? `Ăn quân không bảo vệ` : `Ăn lời chất (+${Math.round(netGain)})`,
          accentColor: '#2ea06b',
          headline: `${glyph} ${moveObj.san} — ${pieceVi} ăn ${capVi} tại ${to.toUpperCase()}`,
          explanation: !enemyRecaptures
            ? `Tiêu diệt ${capVi} đối phương tại ${to.toUpperCase()} khi ô này không có quân bảo vệ.`
            : `Đổi ${pieceVi} lấy ${capVi} có giá trị lớn hơn để chiếm ưu thế vật chất.`,
        };
      }

      if (sideAdvantage >= 1.5) {
        return {
          category: 'simplify_trade',
          badge: 'Đổi quân củng cố ưu thế',
          accentColor: '#4b8bf4',
          headline: `${glyph} ${moveObj.san} — Đổi ${pieceVi} lấy ${capVi}`,
          explanation: 'Bạn đang nắm ưu thế; đổi bớt quân giúp triệt tiêu khả năng phản công của đối phương.',
        };
      }

      if (sideAdvantage <= -1.2) {
        return {
          category: 'defensive_trade',
          badge: 'Đổi quân giảm sức ép',
          accentColor: '#d4a359',
          headline: `${glyph} ${moveObj.san} — Đổi ${capVi} giải vây`,
          explanation: 'Loại bỏ quân tấn công nguy hiểm của đối phương để giảm áp lực phòng thủ.',
        };
      }
    }

    // 5. Đòn Chạc Đôi (Fork): quân vừa đi uy hiếp cùng lúc >= 2 mục tiêu lớn (bao gồm Vua/Hậu/Xe)
    const targetIsDefended = chess.isAttacked(to, enemyColor);
    if (legalNextChecksAndTargets.length >= 2 && (!targetIsDefended || chess.inCheck())) {
      const names = legalNextChecksAndTargets.map((t) => VI_PIECE_NAMES[t]).join(' & ');
      return {
        category: 'fork',
        badge: 'Đòn bắt đôi (Fork)',
        accentColor: '#d4a359',
        headline: `${glyph} ${moveObj.san} — ${pieceVi} uy hiếp kép (${names})`,
        explanation: `${pieceVi} nhảy tới ${to.toUpperCase()} đồng thời tấn công ${names}, buộc đối phương chịu thiệt hại chất.`,
      };
    }

    // 6. Thí quân chiến thuật (Tactical Sacrifice): đi quân lớn vào ô bị đối phương ăn hơn chất nhưng điểm máy vẫn cao
    if (
      targetIsDefended &&
      !capturedType &&
      PIECE_VALUES[movingPiece.type] >= 3 &&
      sideAdvantage >= 1.8
    ) {
      const enemyAttackers = chess.attackers(to, enemyColor);
      const cheapestEnemy = enemyAttackers.reduce((min, sq) => {
        const p = chess.get(sq);
        return p ? Math.min(min, PIECE_VALUES[p.type]) : min;
      }, 99);
      if (cheapestEnemy < PIECE_VALUES[movingPiece.type]) {
        return {
          category: 'sacrifice',
          badge: 'Đòn thí quân chiến thuật',
          accentColor: '#e05a47',
          headline: `${glyph} ${moveObj.san} — Đặt ${pieceVi} vào điểm nóng ${to.toUpperCase()}`,
          explanation: `Nước đi sắc bén phá toang hàng thủ đối phương; nếu đối thủ tham ăn ${pieceVi} sẽ trúng đòn phản kích nặng hơn.`,
        };
      }
    }

    // 7. Chiếu gây sức ép
    if (chess.inCheck()) {
      return {
        category: 'check_pressure',
        badge: 'Chiếu ép nhịp (Tempo)',
        accentColor: '#d4a359',
        headline: `${glyph} ${moveObj.san} — Chiếu Vua từ ${to.toUpperCase()}`,
        explanation: 'Chiếu buộc đối phương mất nhịp chống đỡ, giúp bạn giành quyền chủ động trên bàn cờ.',
      };
    }

    // 8. Phòng thủ khi đang kém thế và rút quân về sân nhà
    const destRank = Number(to[1]);
    const isHomeHalf = moverColor === 'w' ? destRank <= 3 : destRank >= 6;
    if (sideAdvantage <= -1.0 && isHomeHalf) {
      return {
        category: 'defense',
        badge: 'Củng cố phòng tuyến',
        accentColor: '#4b8bf4',
        headline: `${glyph} ${moveObj.san} — Điều ${pieceVi} về ${to.toUpperCase()}`,
        explanation: `Che chắn các tuyến yếu quanh Vua và giữ thế trận kín kẽ trước sức ép của đối phương.`,
      };
    }

    // 9. Phát triển & chiếm lĩnh trung tâm
    const inCenter = CENTER_SQUARES.has(to);
    return {
      category: 'positional',
      badge: inCenter ? 'Kiểm soát trung tâm' : 'Phát triển thế trận',
      accentColor: '#2ea06b',
      headline: `${glyph} ${moveObj.san} — ${pieceVi} ${from.toUpperCase()} → ${to.toUpperCase()}`,
      explanation: inCenter
        ? `Đưa ${pieceVi} chiếm lĩnh ô trung tâm ${to.toUpperCase()}, mở rộng không gian kiểm soát.`
        : `Đặt ${pieceVi} lên vị trí hoạt động tích cực tại ${to.toUpperCase()}, phối hợp cùng các quân khác.`,
    };
  } catch {
    return fallback;
  }
}

function scoreMoveDirectness(fen: string, uci: string): number {
  if (!fen || !uci || uci.length < 4) return 0;
  try {
    const chess = new Chess(fen);
    const from = uci.slice(0, 2) as Square;
    const to = uci.slice(2, 4) as Square;
    const promotion = uci.length >= 5 ? (uci[4].toLowerCase() as PieceSymbol) : undefined;
    const moving = chess.get(from);
    const target = chess.get(to);
    const move = chess.move({ from, to, promotion });
    if (!move || !moving) return 0;

    let score = 0;
    if (chess.isCheckmate()) score += 500;
    if (chess.inCheck()) score += 25;
    if (target) {
      score += PIECE_VALUES[target.type] * 10;
      if (PIECE_VALUES[target.type] > PIECE_VALUES[moving.type]) {
        score += (PIECE_VALUES[target.type] - PIECE_VALUES[moving.type]) * 8;
      }
    }
    if (promotion) score += 45;
    if (move.isKingsideCastle() || move.isQueensideCastle()) score += 18;
    if (CENTER_SQUARES.has(to)) score += 12;
    return score;
  } catch {
    return 0;
  }
}

/**
 * Chọn nước đi tối ưu nhất từ danh sách MultiPV theo phong cách chơi đã chọn
 */
export function selectOptimalLine(
  lines: PVLine[],
  fen: string,
  style: ThinkingStyle,
): { chosen: PVLine; reason: string } | null {
  if (!lines.length) return null;

  // 1. Nếu có đường chiếu hết cho mình (sideMateIn > 0): luôn lấy đường ngắn nhất
  const winningMates = lines.filter((l) => l.sideMateIn !== null && l.sideMateIn > 0);
  if (winningMates.length > 0) {
    winningMates.sort((a, b) => (a.sideMateIn ?? 99) - (b.sideMateIn ?? 99));
    return {
      chosen: winningMates[0],
      reason: `Đường chiếu hết ngắn nhất (${winningMates[0].sideMateIn} nước).`,
    };
  }

  // 2. Nếu tất cả các biến đều bị chiếu hết (sideMateIn < 0): kéo dài tối đa để chờ đối thủ sai lầm
  if (lines.every((l) => l.sideMateIn !== null && l.sideMateIn < 0)) {
    const longest = [...lines].sort(
      (a, b) => Math.abs(b.sideMateIn ?? 0) - Math.abs(a.sideMateIn ?? 0),
    )[0];
    return {
      chosen: longest,
      reason: `Kéo dài phòng thủ tối đa (${Math.abs(longest.sideMateIn ?? 0)} nước) để chờ đối phương sơ hở.`,
    };
  }

  // 3. Lọc các nước điểm số gần tương đương biến số 1
  const sortedByScore = [...lines]
    .filter((l) => l.sideCp !== null)
    .sort((a, b) => (b.sideCp ?? -9999) - (a.sideCp ?? -9999));

  if (!sortedByScore.length) {
    return { chosen: lines[0], reason: 'Biến chuẩn từ Stockfish.' };
  }

  const topCp = sortedByScore[0].sideCp ?? 0;

  if (style === 'human_club' && sortedByScore.length > 1) {
    // Trong chế độ tự nhiên: cho phép biên độ 35cp và ưu tiên nước phát triển dễ hiểu
    const closePool = sortedByScore.filter((l) => topCp - (l.sideCp ?? 0) <= 35);
    const pick = closePool.length > 1 ? closePool[Math.floor(Math.random() * closePool.length)] : closePool[0];
    return {
      chosen: pick,
      reason: 'Nước đi tự nhiên phù hợp nhịp độ người chơi thực tế.',
    };
  }

  const toleranceCp = style === 'aggressive' || style === 'mate_hunt' ? 25 : 15;
  const nearBest = sortedByScore.filter((l) => topCp - (l.sideCp ?? 0) <= toleranceCp);

  if (nearBest.length > 1) {
    nearBest.sort(
      (a, b) => scoreMoveDirectness(fen, b.uci) - scoreMoveDirectness(fen, a.uci),
    );
    if (nearBest[0].uci !== sortedByScore[0].uci) {
      return {
        chosen: nearBest[0],
        reason: 'Ưu tiên biến gây sức ép trực diện nhất trong nhóm điểm cao tương đương.',
      };
    }
  }

  return {
    chosen: sortedByScore[0],
    reason: 'Nước đi tối ưu nhất theo đánh giá chiều sâu của động cơ.',
  };
}
