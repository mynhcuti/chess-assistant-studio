import type { BoardAdapter } from './types';
import { ChessComAdapter } from './chesscom-adapter';
import { LichessAdapter } from './lichess-adapter';

export function createPlatformAdapter(): BoardAdapter {
  const host = window.location.hostname.toLowerCase();
  if (host.includes('lichess.org')) {
    return new LichessAdapter();
  }
  return new ChessComAdapter();
}

export class BoardObserver {
  private readonly adapter: BoardAdapter;
  private boardEl: HTMLElement | null = null;
  private mutationObserver: MutationObserver | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private lastFen: string | null = null;

  private readonly onPositionCallbacks = new Set<
    (payload: { fen: string; boardEl: HTMLElement; isNewGame: boolean }) => void
  >();

  constructor(adapter: BoardAdapter) {
    this.adapter = adapter;
  }

  getAdapter(): BoardAdapter {
    return this.adapter;
  }

  getBoardElement(): HTMLElement | null {
    if (this.boardEl && this.boardEl.isConnected) return this.boardEl;
    this.boardEl = this.adapter.findBoardElement();
    return this.boardEl;
  }

  getCurrentFen(): string | null {
    const board = this.getBoardElement();
    return board ? this.adapter.readFen(board) : null;
  }

  onPositionChange(
    cb: (payload: { fen: string; boardEl: HTMLElement; isNewGame: boolean }) => void,
  ): () => void {
    this.onPositionCallbacks.add(cb);
    return () => this.onPositionCallbacks.delete(cb);
  }

  start(): void {
    this.tryAttach();
    this.pollTimer = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      const candidate = this.adapter.findBoardElement();
      if (candidate && candidate !== this.boardEl) {
        this.attachToBoard(candidate);
      } else if (this.boardEl) {
        this.checkBoard(false);
      }
    }, 350);
  }

  forceCheck(): void {
    this.lastFen = null;
    this.adapter.resetState?.();
    this.checkBoard(true);
  }

  stop(): void {
    this.mutationObserver?.disconnect();
    this.mutationObserver = null;
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
  }

  private tryAttach(): void {
    const found = this.adapter.findBoardElement();
    if (found) {
      this.attachToBoard(found);
    }
  }

  private isOwnOverlayMutation(mutation: MutationRecord): boolean {
    const target = mutation.target;
    if (target instanceof Element && target.closest('[data-novachess-overlay]')) {
      return true;
    }
    if (mutation.type === 'childList') {
      const nodes = [...Array.from(mutation.addedNodes), ...Array.from(mutation.removedNodes)];
      if (
        nodes.length > 0 &&
        nodes.every((n) => n instanceof Element && Boolean(n.closest('[data-novachess-overlay]')))
      ) {
        return true;
      }
    }
    return false;
  }

  private attachToBoard(board: HTMLElement): void {
    this.boardEl = board;
    this.mutationObserver?.disconnect();

    this.mutationObserver = new MutationObserver((mutations) => {
      // Bỏ qua mọi thay đổi DOM do chính SVG mũi tên & Eval Bar của NovaChess tạo ra
      if (mutations.every((m) => this.isOwnOverlayMutation(m))) {
        return;
      }
      if (this.debounceTimer) clearTimeout(this.debounceTimer);
      this.debounceTimer = setTimeout(() => this.checkBoard(false), 20);
    });

    const obsOptions: MutationObserverInit = {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'transform', 'orientation', 'data-square'],
    };

    try {
      this.mutationObserver.observe(board, obsOptions);
      if (board.shadowRoot) {
        this.mutationObserver.observe(board.shadowRoot, obsOptions);
      }
    } catch {
      // Fallback relies on interval poll
    }

    setTimeout(() => this.checkBoard(true), 40);
  }

  private checkBoard(force: boolean): void {
    if (!this.boardEl || !this.boardEl.isConnected) return;
    const fen = this.adapter.readFen(this.boardEl);
    if (!fen) return;
    if (!force && fen === this.lastFen) return;

    const startPrefix = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
    const isNewGame =
      Boolean(this.lastFen) &&
      fen.startsWith(startPrefix) &&
      !this.lastFen!.startsWith(startPrefix);

    this.lastFen = fen;
    for (const cb of this.onPositionCallbacks) {
      cb({ fen, boardEl: this.boardEl, isNewGame });
    }
  }
}
