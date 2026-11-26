import type { MoveClassification, MoveReview, PlayerReviewStats } from './types';
import { Chess, type Square } from 'chess.js';

export interface ClassificationMeta {
  type: MoveClassification;
  symbol: string;
  labelVi: string;
  color: string;
  bgRgba: string;
  description: string;
}

export const CLASSIFICATION_META: Record<MoveClassification, ClassificationMeta> = {
  brilliant: {
    type: 'brilliant',
    symbol: '!!',
    labelVi: 'Thiên tài',
    color: '#26c2a3',
    bgRgba: 'rgba(38, 194, 163, 0.18)',
    description: 'Nước thí quân khôn ngoan mang lại ưu thế quyết định.',
  },
  great: {
    type: 'great',
    symbol: '!',
    labelVi: 'Xuất sắc',
    color: '#5c8bb0',
    bgRgba: 'rgba(92, 139, 176, 0.18)',
    description: 'Nước đi the chốt duy nhất giúp duy trì hoặc đảo ngược thế trận.',
  },
  best: {
    type: 'best',
    symbol: '★',
    labelVi: 'Tối ưu nhất',
    color: '#95b83c',
    bgRgba: 'rgba(149, 184, 60, 0.18)',
    description: 'Nước đi mạnh nhất do Stockfish lựa chọn.',
  },
  excellent: {
    type: 'excellent',
    symbol: '✓',
    labelVi: 'Rất tốt',
    color: '#96bc4b',
    bgRgba: 'rgba(150, 188, 75, 0.14)',
    description: 'Nước đi rất chuẩn xác, chênh lệch không đáng kể so với nước tốt nhất.',
  },
  good: {
    type: 'good',
    symbol: '•',
    labelVi: 'Tốt',
    color: '#a3a888',
    bgRgba: 'rgba(163, 168, 136, 0.12)',
    description: 'Nước đi tự nhiên, an toàn và duy trì tốt kế hoạch.',
  },
  book: {
    type: 'book',
    symbol: '📖',
    labelVi: 'Sách lý thuyết',
    color: '#d5a153',
    bgRgba: 'rgba(213, 161, 83, 0.16)',
    description: 'Nước đi khai cuộc lý thuyết bài bản trong cẩm nang ECO.',
  },
  inaccuracy: {
    type: 'inaccuracy',
    symbol: '?!',
    labelVi: 'Kém chính xác',
    color: '#e69e34',
    bgRgba: 'rgba(230, 158, 52, 0.18)',
    description: 'Nước đi làm giảm nhẹ ưu thế của bạn.',
  },
  mistake: {
    type: 'mistake',
    symbol: '?',
    labelVi: 'Sai lầm',
    color: '#e26a38',
    bgRgba: 'rgba(226, 106, 56, 0.20)',
    description: 'Nước đi đánh mất đáng kể lợi thế hoặc để đối thủ phản công.',
  },
  missed_win: {
    type: 'missed_win',
    symbol: '–+',
    labelVi: 'Bỏ lỡ thắng',
    color: '#db4c48',
    bgRgba: 'rgba(219, 76, 72, 0.22)',
    description: 'Bỏ lỡ cơ hội chiếu hết hoặc đòn bắt quân quyết định.',
  },
  blunder: {
    type: 'blunder',
    symbol: '??',
    labelVi: 'Sai lầm nghiêm trọng',
    color: '#ca3431',
    bgRgba: 'rgba(202, 52, 49, 0.24)',
    description: 'Nước đi tệ làm xoay chuyển hoàn toàn thế trận, dẫn đến thất thế.',
  },
};

/**
 * Tính xác suất thắng (Win Probability %) theo điểm Eval bằng hàm Sigmoid chuẩn Chess.com / Lichess
 */
export function evalToWinChance(evalScore: number, mateIn: number | null, turn: 'w' | 'b'): number {
  if (mateIn !== null) {
    if (turn === 'w') {
      return mateIn > 0 ? 100 : 0;
    }
    return mateIn > 0 ? 0 : 100;
  }
  const povEval = turn === 'w' ? evalScore : -evalScore;
  const clamped = Math.max(-12, Math.min(12, povEval));
  return 50 + 50 * (2 / (1 + Math.exp(-0.368 * clamped)) - 1);
}

const PIECE_VALS: Record<string, number> = {
  p: 1,
  n: 3,
  b: 3.1,
  r: 5,
  q: 9,
  k: 0,
};

function isTrueSacrifice(fenBefore: string, uci: string, evalAfter: number, turn: 'w' | 'b'): boolean {
  try {
    const chess = new Chess(fenBefore);
    const from = uci.slice(0, 2) as Square;
    const to = uci.slice(2, 4) as Square;
    const moverPiece = chess.get(from);
    if (!moverPiece || moverPiece.type === 'p' || moverPiece.type === 'k') return false;

    const targetPiece = chess.get(to);
    const moverVal = PIECE_VALS[moverPiece.type] ?? 0;
    const targetVal = targetPiece ? PIECE_VALS[targetPiece.type] ?? 0 : 0;

    // Phải là nước dâng quân lớn vào ô có giá trị thấp hơn hoặc ô trống
    if (moverVal - targetVal < 2) return false;

    // Sau nước đi, thế trận bên mình vẫn phải rất tốt (eval >= +1.2 cho mình)
    const povEval = turn === 'w' ? evalAfter : -evalAfter;
    return povEval >= 1.2;
  } catch {
    return false;
  }
}

export function classifyMove(params: {
  turn: 'w' | 'b';
  fenBefore: string;
  uci: string;
  bestUci: string;
  evalBefore: number;
  evalAfter: number;
  mateBefore: number | null;
  mateAfter: number | null;
  isBook?: boolean;
}): { classification: MoveClassification; winChanceBefore: number; winChanceAfter: number } {
  const winBefore = evalToWinChance(params.evalBefore, params.mateBefore, params.turn);
  const winAfter = evalToWinChance(params.evalAfter, params.mateAfter, params.turn);
  const winDiff = winBefore - winAfter; // > 0: bị giảm cơ hội thắng
  const isBest = params.uci === params.bestUci;

  if (params.isBook && (isBest || winDiff <= 2.5)) {
    return { classification: 'book', winChanceBefore: winBefore, winChanceAfter: winAfter };
  }

  // 1. Kiểm tra Brilliant (Thiên tài)
  if (
    isBest &&
    winDiff <= 1.5 &&
    isTrueSacrifice(params.fenBefore, params.uci, params.evalAfter, params.turn)
  ) {
    return { classification: 'brilliant', winChanceBefore: winBefore, winChanceAfter: winAfter };
  }

  // 2. Kiểm tra Missed Win (Bỏ lỡ thế thắng)
  const hadForcedWin =
    (params.turn === 'w' &&
      ((params.mateBefore !== null && params.mateBefore > 0) || params.evalBefore >= 4.0)) ||
    (params.turn === 'b' &&
      ((params.mateBefore !== null && params.mateBefore < 0) || params.evalBefore <= -4.0));

  const lostWin =
    (params.turn === 'w' &&
      (params.mateAfter === null || params.mateAfter < 0) &&
      params.evalAfter < 1.5) ||
    (params.turn === 'b' &&
      (params.mateAfter === null || params.mateAfter > 0) &&
      params.evalAfter > -1.5);

  if (!isBest && hadForcedWin && lostWin) {
    return { classification: 'missed_win', winChanceBefore: winBefore, winChanceAfter: winAfter };
  }

  // 3. Phân loại theo Best / Great
  if (isBest) {
    if (winBefore <= 45 && winAfter >= 52) {
      return { classification: 'great', winChanceBefore: winBefore, winChanceAfter: winAfter };
    }
    return { classification: 'best', winChanceBefore: winBefore, winChanceAfter: winAfter };
  }

  // 4. Phân loại theo độ sụt giảm Win Chance
  if (winDiff <= 2.2) {
    return { classification: 'excellent', winChanceBefore: winBefore, winChanceAfter: winAfter };
  }
  if (winDiff <= 6.0) {
    return { classification: 'good', winChanceBefore: winBefore, winChanceAfter: winAfter };
  }
  if (winDiff <= 13.5) {
    return { classification: 'inaccuracy', winChanceBefore: winBefore, winChanceAfter: winAfter };
  }
  if (winDiff <= 24.0) {
    return { classification: 'mistake', winChanceBefore: winBefore, winChanceAfter: winAfter };
  }
  return { classification: 'blunder', winChanceBefore: winBefore, winChanceAfter: winAfter };
}

/**
 * Tính điểm độ chính xác % theo công thức CAPS (Computer Aggregated Precision Score)
 */
export function calculatePlayerAccuracy(moves: MoveReview[]): number {
  if (moves.length === 0) return 100;

  // Trọng số độ chính xác dựa trên độ sụt giảm xác suất thắng của mỗi nước
  let totalScore = 0;
  for (const m of moves) {
    const diff = Math.max(0, m.winChanceBefore - m.winChanceAfter);
    // Công thức suy giảm hàm mũ: giảm 0% -> 100đ, giảm 5% -> ~88đ, giảm 15% -> ~60đ, giảm 30%+ -> ~15đ
    const moveAccuracy = 100 * Math.exp(-0.045 * diff);
    totalScore += moveAccuracy;
  }

  const rawAcc = totalScore / moves.length;
  return Math.round(Math.max(10, Math.min(99.8, rawAcc)) * 10) / 10;
}

export function estimatePerformanceElo(accuracy: number): number {
  // Ước lượng Elo tương ứng với độ chính xác
  // 98% -> ~2600 ELO (GM), 90% -> ~2000 ELO, 80% -> ~1500 ELO, 65% -> ~1000 ELO
  if (accuracy >= 97) return Math.round(2500 + (accuracy - 97) * 60);
  if (accuracy >= 90) return Math.round(2000 + (accuracy - 90) * 70);
  if (accuracy >= 80) return Math.round(1500 + (accuracy - 80) * 50);
  if (accuracy >= 65) return Math.round(1000 + (accuracy - 65) * 33);
  return Math.round(Math.max(400, 600 + (accuracy - 50) * 20));
}

export function compilePlayerStats(moves: MoveReview[]): PlayerReviewStats {
  const counts: Record<MoveClassification, number> = {
    brilliant: 0,
    great: 0,
    best: 0,
    excellent: 0,
    good: 0,
    book: 0,
    inaccuracy: 0,
    mistake: 0,
    missed_win: 0,
    blunder: 0,
  };

  for (const m of moves) {
    counts[m.classification] = (counts[m.classification] ?? 0) + 1;
  }

  const accuracy = calculatePlayerAccuracy(moves);
  const estimatedElo = estimatePerformanceElo(accuracy);

  return {
    accuracy,
    estimatedElo,
    classifications: counts,
  };
}
