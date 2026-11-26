import { Chess, type PieceSymbol, type Square } from 'chess.js';
import type { AppConfig, GameReviewReport, MoveReview } from './types';
import { EngineClient } from '../engine/engine-client';
import { detectOpening } from './openings';
import { classifyMove, compilePlayerStats } from './move-classifier';

export interface ReviewProgress {
  currentPly: number;
  totalPlies: number;
  percent: number;
  currentSan: string;
}

export class GameReviewEngine {
  private engine: EngineClient;
  private isCancelled = false;

  constructor(engine?: EngineClient) {
    this.engine = engine ?? new EngineClient();
  }

  cancel(): void {
    this.isCancelled = true;
    this.engine.stop();
  }

  async analyzeGame(params: {
    sanMoves: string[];
    config: AppConfig;
    onProgress?: (prog: ReviewProgress) => void;
  }): Promise<GameReviewReport> {
    this.isCancelled = false;
    const sanMoves = params.sanMoves.filter(Boolean);
    if (sanMoves.length === 0) {
      throw new Error('Không tìm thấy nước đi nào để đánh giá.');
    }

    // Tái tạo chuỗi FEN và nước đi UCI
    const chess = new Chess();
    interface StepRecord {
      ply: number;
      moveNumber: number;
      turn: 'w' | 'b';
      san: string;
      uci: string;
      fenBefore: string;
      fenAfter: string;
    }

    const steps: StepRecord[] = [];
    for (let i = 0; i < sanMoves.length; i++) {
      const san = sanMoves[i];
      const fenBefore = chess.fen();
      const turn = chess.turn();
      const moveObj = chess.move(san);
      if (!moveObj) break;

      const uci = `${moveObj.from}${moveObj.to}${moveObj.promotion ? moveObj.promotion.toLowerCase() : ''}`;
      steps.push({
        ply: i + 1,
        moveNumber: Math.floor(i / 2) + 1,
        turn,
        san: moveObj.san,
        uci,
        fenBefore,
        fenAfter: chess.fen(),
      });
    }

    if (steps.length === 0) {
      throw new Error('Biên bản nước đi không hợp lệ.');
    }

    // Cấu hình engine review: chạy Stockfish Lite hoặc Full với thời gian tối ưu (~120ms/nước, depth 12)
    const reviewCfg: Partial<AppConfig> = {
      ...params.config,
      depth: 12,
      movetime: 130,
      multiPv: 1,
    };

    // 1. Đánh giá thế cờ xuất phát
    const startRes = await this.engine.analyze('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', reviewCfg);
    let currentEval = startRes.whiteEval;
    let currentMate = startRes.whiteMateIn;

    const moveReviews: MoveReview[] = [];
    const timeline: Array<{ ply: number; whiteEval: number; whiteMateIn: number | null }> = [
      { ply: 0, whiteEval: currentEval, whiteMateIn: currentMate },
    ];

    const totalPlies = steps.length;

    for (let idx = 0; idx < steps.length; idx++) {
      if (this.isCancelled) {
        throw new Error('Đã hủy quá trình đánh giá ván cờ.');
      }

      const step = steps[idx];
      params.onProgress?.({
        currentPly: step.ply,
        totalPlies,
        percent: Math.round(((idx + 1) / totalPlies) * 100),
        currentSan: `${step.moveNumber}.${step.turn === 'b' ? '..' : ''} ${step.san}`,
      });

      // Phân tích thế trận trước nước đi để tìm best move
      const analysisBefore = await this.engine.analyze(step.fenBefore, reviewCfg);
      const evalBefore = analysisBefore.whiteEval;
      const mateBefore = analysisBefore.whiteMateIn;
      const bestMoveUci = analysisBefore.bestMove;
      const bestMoveSan = analysisBefore.bestMoveSan;

      // Phân tích thế trận sau nước đi thực tế
      const analysisAfter = await this.engine.analyze(step.fenAfter, reviewCfg);
      const evalAfter = analysisAfter.whiteEval;
      const mateAfter = analysisAfter.whiteMateIn;

      currentEval = evalAfter;
      currentMate = mateAfter;
      timeline.push({ ply: step.ply, whiteEval: evalAfter, whiteMateIn: mateAfter });

      // Nhận diện lý thuyết khai cuộc sách ECO (các nước đầu nếu nằm trong 6-8 nước đầu)
      const isBook = step.ply <= 12 && Boolean(detectOpening(step.fenAfter));

      const { classification, winChanceBefore, winChanceAfter } = classifyMove({
        turn: step.turn,
        fenBefore: step.fenBefore,
        uci: step.uci,
        bestUci: bestMoveUci,
        evalBefore,
        evalAfter,
        mateBefore,
        mateAfter,
        isBook,
      });

      let explanation = '';
      if (classification === 'brilliant') {
        explanation = `Thí quân ngoạn mục! ${step.san} tạo bước ngoặt chiến thuật mang lại ưu thế lớn.`;
      } else if (classification === 'great') {
        explanation = `Nước đi ${step.san} chính xác và quan trọng nhất để giữ quyền chủ động.`;
      } else if (classification === 'best') {
        explanation = `Nước đi chuẩn xác theo tính toán của Stockfish.`;
      } else if (classification === 'book') {
        explanation = `Nước đi lý thuyết khai cuộc sách giáo khoa.`;
      } else if (classification === 'blunder') {
        explanation = `Sai lầm nghiêm trọng! Đã để mất ưu thế hoặc mất quân. Nước tối ưu là ${bestMoveSan}.`;
      } else if (classification === 'mistake') {
        explanation = `Nước chưa tốt, đối thủ có cơ hội phản kích. Nên đi ${bestMoveSan}.`;
      } else if (classification === 'missed_win') {
        explanation = `Bỏ lỡ cơ hội dứt điểm thắng lợi. ${bestMoveSan} mới là nước chuẩn xác nhất.`;
      } else if (classification === 'inaccuracy') {
        explanation = `Kém chính xác nhẹ. Lựa chọn hợp lý hơn là ${bestMoveSan}.`;
      } else {
        explanation = `Nước đi tốt, duy trì thế trận ổn định.`;
      }

      moveReviews.push({
        ply: step.ply,
        moveNumber: step.moveNumber,
        turn: step.turn,
        san: step.san,
        uci: step.uci,
        fenBefore: step.fenBefore,
        fenAfter: step.fenAfter,
        bestMoveSan,
        bestMoveUci,
        evalBefore,
        evalAfter,
        mateBefore,
        mateAfter,
        winChanceBefore,
        winChanceAfter,
        classification,
        explanation,
      });
    }

    const whiteMoves = moveReviews.filter((m) => m.turn === 'w');
    const blackMoves = moveReviews.filter((m) => m.turn === 'b');

    const whiteStats = compilePlayerStats(whiteMoves);
    const blackStats = compilePlayerStats(blackMoves);

    // Tìm tên khai cuộc của ván cờ
    const finalFen = steps[steps.length - 1].fenAfter;
    let opening = detectOpening(finalFen);
    if (!opening) {
      for (let i = Math.min(steps.length - 1, 24); i >= 0; i--) {
        const op = detectOpening(steps[i].fenAfter);
        if (op) {
          opening = op;
          break;
        }
      }
    }

    return {
      id: `review_${Date.now()}`,
      date: new Date().toLocaleDateString('vi-VN'),
      opening,
      totalPlies: steps.length,
      white: whiteStats,
      black: blackStats,
      moves: moveReviews,
      evalTimeline: timeline,
    };
  }
}
