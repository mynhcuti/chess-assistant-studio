import { Chess, type PieceSymbol, type Square } from 'chess.js';
import type { AnalysisResult, AppConfig, EngineVariant, PVLine } from '../core/types';
import { THINKING_STYLES } from '../core/storage';
import { pvUciToSan, selectOptimalLine, uciToSan, validateChessFen } from '../core/chess-analyzer';

export function getStockfishWorkerPath(variant: EngineVariant = 'full'): string {
  return variant === 'lite'
    ? 'engine/stockfish-19-lite-single.js'
    : 'engine/stockfish-19-single.js';
}

interface PendingJob {
  fen: string;
  turn: 'w' | 'b';
  config: Partial<AppConfig>;
  lines: Map<number, PVLine>;
  maxDepthSeen: number;
  resolve: (res: AnalysisResult) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class StockfishRunner {
  private worker: Worker | null = null;
  private activeVariant: EngineVariant | null = null;
  private engineName = 'Stockfish 19 WASM';
  private isReady = false;
  private initPromise: Promise<void> | null = null;
  private readyCallbacks: Array<() => void> = [];
  private activeJob: PendingJob | null = null;

  async ensureReady(variant: EngineVariant = 'full'): Promise<void> {
    if (this.isReady && this.worker && this.activeVariant === variant) return;
    if (this.activeVariant && this.activeVariant !== variant) {
      this.cleanupWorker(new Error('Đang chuyển đổi phiên bản Stockfish.'));
    }
    if (this.initPromise && this.activeVariant === variant) return this.initPromise;

    this.activeVariant = variant;
    const relPath = getStockfishWorkerPath(variant);

    this.initPromise = new Promise<void>((resolve, reject) => {
      try {
        const workerUrl = globalThis.chrome?.runtime?.getURL?.(relPath) ?? `./${relPath}`;
        const worker = new Worker(workerUrl);
        this.worker = worker;

        const bootTimeout = setTimeout(() => {
          this.cleanupWorker();
          reject(new Error('Quá thời gian khởi động động cơ Stockfish 19 WASM.'));
        }, 15000);

        worker.onmessage = (ev: MessageEvent) => {
          const line = typeof ev.data === 'string' ? ev.data.trim() : '';
          if (!line) return;

          if (line.startsWith('id name ')) {
            this.engineName = line.slice('id name '.length).trim() || this.engineName;
            return;
          }

          if (line === 'uciok') {
            worker.postMessage('isready');
            return;
          }

          if (line === 'readyok') {
            if (!this.isReady) {
              clearTimeout(bootTimeout);
              this.isReady = true;
              this.initPromise = null;
              resolve();
            }
            const waiters = this.readyCallbacks.splice(0);
            waiters.forEach((cb) => cb());
            return;
          }

          this.handleEngineOutput(line);
        };

        worker.onerror = (err) => {
          err?.preventDefault?.();
          clearTimeout(bootTimeout);
          const msg = err?.message || 'Stockfish worker gặp sự cố.';
          this.cleanupWorker(new Error(msg));
          reject(new Error(msg));
        };

        worker.postMessage('uci');
      } catch (err) {
        this.initPromise = null;
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });

    return this.initPromise;
  }

  getEngineName(): string {
    return this.engineName;
  }

  private waitReadyOk(timeoutMs = 1200): Promise<void> {
    if (!this.worker) return Promise.resolve();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        const idx = this.readyCallbacks.indexOf(done);
        if (idx >= 0) this.readyCallbacks.splice(idx, 1);
        resolve();
      }, timeoutMs);

      const done = () => {
        clearTimeout(timer);
        resolve();
      };

      this.readyCallbacks.push(done);
      try {
        this.worker?.postMessage('isready');
      } catch {
        done();
      }
    });
  }

  private handleEngineOutput(line: string): void {
    const job = this.activeJob;
    if (!job) return;

    if (line.startsWith('info ') && line.includes(' pv ')) {
      const pvMatch = line.match(/\bpv\s+([a-h1-8qrbn\s]+)/);
      if (!pvMatch) return;

      const pvMoves = pvMatch[1].trim().split(/\s+/).filter(Boolean);
      const firstMove = pvMoves[0];
      if (!firstMove || firstMove.length < 4) return;

      const depthMatch = line.match(/\bdepth\s+(\d+)/);
      const multipvMatch = line.match(/\bmultipv\s+(\d+)/);
      const cpMatch = line.match(/\bscore\s+cp\s+(-?\d+)/);
      const mateMatch = line.match(/\bscore\s+mate\s+(-?\d+)/);

      const depth = depthMatch ? parseInt(depthMatch[1], 10) : 1;
      const multipv = multipvMatch ? parseInt(multipvMatch[1], 10) : 1;
      if (depth > job.maxDepthSeen) job.maxDepthSeen = depth;

      const turnSign = job.turn === 'w' ? 1 : -1;
      let sideCp: number | null = null;
      let sideMateIn: number | null = null;
      let whiteMateIn: number | null = null;
      let whiteEval = 0;

      if (mateMatch) {
        sideMateIn = parseInt(mateMatch[1], 10);
        whiteMateIn = sideMateIn * turnSign;
        whiteEval = whiteMateIn > 0 ? 99 : -99;
      } else if (cpMatch) {
        sideCp = parseInt(cpMatch[1], 10);
        whiteEval = Math.round(sideCp * turnSign) / 100;
      }

      const prev = job.lines.get(multipv);
      if (!prev || depth >= prev.depth) {
        job.lines.set(multipv, {
          multipv,
          uci: firstMove,
          san: uciToSan(job.fen, firstMove),
          pv: pvMoves,
          pvSan: pvUciToSan(job.fen, pvMoves, 6),
          sideCp,
          whiteEval,
          sideMateIn,
          whiteMateIn,
          depth,
        });
      }
      return;
    }

    if (line.startsWith('bestmove ')) {
      clearTimeout(job.timer);
      this.activeJob = null;

      const parts = line.split(/\s+/);
      const rawBest = parts[1];
      const rawPonder = parts[2] === 'ponder' ? parts[3] ?? null : null;

      if (!rawBest || rawBest === '(none)') {
        job.reject(new Error('Thế cờ không còn nước đi hợp lệ (Chiếu hết hoặc Hòa cờ).'));
        return;
      }

      const collected = Array.from(job.lines.values()).sort((a, b) => a.multipv - b.multipv);
      const style = job.config.thinkingStyle ?? 'balanced';
      const picked = selectOptimalLine(collected, job.fen, style);

      const bestMove = picked?.chosen.uci ?? rawBest;
      const bestMoveSan = picked?.chosen.san ?? uciToSan(job.fen, bestMove);
      const ponderCandidate =
        picked && picked.chosen.uci !== rawBest
          ? picked.chosen.pv[1] ?? null
          : picked?.chosen.pv[1] ?? rawPonder;

      let ponderSan: string | null = null;
      if (ponderCandidate && ponderCandidate.length >= 4) {
        try {
          const chess = new Chess(job.fen);
          chess.move({
            from: bestMove.slice(0, 2) as Square,
            to: bestMove.slice(2, 4) as Square,
            promotion: bestMove.length >= 5 ? (bestMove[4].toLowerCase() as PieceSymbol) : undefined,
          });
          ponderSan = uciToSan(chess.fen(), ponderCandidate);
        } catch {
          ponderSan = ponderCandidate;
        }
      }

      const primaryLine = picked?.chosen ?? collected[0];
      job.resolve({
        fen: job.fen,
        turn: job.turn,
        bestMove,
        bestMoveSan,
        ponder: ponderCandidate,
        ponderSan,
        whiteEval: primaryLine?.whiteEval ?? 0,
        whiteMateIn: primaryLine?.whiteMateIn ?? null,
        lines: collected,
        selectionReason: picked?.reason ?? 'Nước đi chuẩn từ Stockfish.',
        depthReached: job.maxDepthSeen || (job.config.depth ?? 16),
      });
    }
  }

  async analyze(fen: string, config: Partial<AppConfig> = {}): Promise<AnalysisResult> {
    if (!validateChessFen(fen)) {
      throw new Error('Chuỗi FEN bàn cờ không hợp lệ.');
    }

    const variant: EngineVariant = config.engineVariant ?? 'full';
    await this.ensureReady(variant);

    if (this.activeJob) {
      this.stop('Cancelled');
      await this.waitReadyOk(450);
    }

    const turn = (fen.trim().split(/\s+/)[1] as 'w' | 'b') || 'w';
    const styleId = config.thinkingStyle ?? 'balanced';
    const profile = THINKING_STYLES[styleId] ?? THINKING_STYLES.balanced;

    const targetDepth = Math.max(4, Math.min(25, (config.depth ?? 16) + profile.depthOffset));
    const targetMovetime = Math.round((config.movetime ?? 1400) * profile.movetimeFactor);
    const skill = profile.skillOverride ?? config.skillLevel ?? 20;
    const multiPv = Math.max(1, Math.min(4, config.multiPv ?? 3));
    const hashMb = variant === 'full' ? 32 : 16;

    return new Promise<AnalysisResult>((resolve, reject) => {
      const timeoutMs = targetMovetime + 3500;
      const timer = setTimeout(() => {
        if (this.activeJob?.resolve === resolve) {
          try {
            this.worker?.postMessage('stop');
          } catch {
            // Ignore
          }
          this.activeJob = null;
          reject(new Error('Quá thời gian phân tích nước đi.'));
        }
      }, timeoutMs);

      this.activeJob = {
        fen,
        turn,
        config,
        lines: new Map(),
        maxDepthSeen: 0,
        resolve,
        reject,
        timer,
      };

      try {
        this.worker?.postMessage(`setoption name Hash value ${hashMb}`);
        this.worker?.postMessage(`setoption name Skill Level value ${skill}`);
        this.worker?.postMessage(`setoption name MultiPV value ${multiPv}`);
        this.worker?.postMessage(`position fen ${fen}`);
        this.worker?.postMessage(`go depth ${targetDepth} movetime ${targetMovetime}`);
      } catch (err) {
        clearTimeout(timer);
        this.activeJob = null;
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  stop(reason = 'Cancelled'): void {
    if (this.activeJob) {
      clearTimeout(this.activeJob.timer);
      const job = this.activeJob;
      this.activeJob = null;
      try {
        this.worker?.postMessage('stop');
      } catch {
        // Ignore
      }
      job.reject(new Error(reason));
    }
  }

  private cleanupWorker(err?: Error): void {
    try {
      this.worker?.terminate();
    } catch {
      // Ignore
    }
    this.worker = null;
    this.activeVariant = null;
    this.isReady = false;
    this.initPromise = null;
    if (this.activeJob) {
      clearTimeout(this.activeJob.timer);
      const job = this.activeJob;
      this.activeJob = null;
      job.reject(err ?? new Error('Worker đã dừng.'));
    }
  }
}
