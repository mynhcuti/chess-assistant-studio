import type { BoardAdapter } from '../adapters/types';

function sleep(minMs: number, maxMs?: number): Promise<void> {
  const duration =
    maxMs && maxMs > minMs ? minMs + Math.random() * (maxMs - minMs) : minMs;
  return new Promise((resolve) => setTimeout(resolve, duration));
}

function generateBezierPath(
  start: { x: number; y: number },
  end: { x: number; y: number },
  steps: number,
): Array<{ x: number; y: number }> {
  const cp1 = {
    x: start.x + (end.x - start.x) * 0.28 + (Math.random() - 0.5) * 26,
    y: start.y + (end.y - start.y) * 0.22 + (Math.random() - 0.5) * 26,
  };
  const cp2 = {
    x: start.x + (end.x - start.x) * 0.74 + (Math.random() - 0.5) * 20,
    y: start.y + (end.y - start.y) * 0.8 + (Math.random() - 0.5) * 20,
  };

  return Array.from({ length: steps }, (_, i) => {
    const t = (i + 1) / steps;
    const inv = 1 - t;
    return {
      x:
        inv ** 3 * start.x +
        3 * inv ** 2 * t * cp1.x +
        3 * inv * t ** 2 * cp2.x +
        t ** 3 * end.x,
      y:
        inv ** 3 * start.y +
        3 * inv ** 2 * t * cp1.y +
        3 * inv * t ** 2 * cp2.y +
        t ** 3 * end.y,
    };
  });
}

function emitPointerAndMouse(
  type: 'down' | 'move' | 'up' | 'click',
  x: number,
  y: number,
  target: EventTarget,
): void {
  const buttons = type === 'up' || type === 'click' ? 0 : 1;
  const common = {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    button: 0,
    buttons,
    view: window,
  };

  if (type === 'down') {
    target.dispatchEvent(new PointerEvent('pointerdown', { ...common, isPrimary: true }));
    target.dispatchEvent(new MouseEvent('mousedown', common));
  } else if (type === 'move') {
    target.dispatchEvent(new PointerEvent('pointermove', { ...common, isPrimary: true }));
    target.dispatchEvent(new MouseEvent('mousemove', common));
  } else if (type === 'up') {
    target.dispatchEvent(new PointerEvent('pointerup', { ...common, isPrimary: true }));
    target.dispatchEvent(new MouseEvent('mouseup', common));
  } else {
    target.dispatchEvent(new MouseEvent('click', common));
  }
}

export async function executeHumanMove(params: {
  adapter: BoardAdapter;
  boardEl: HTMLElement;
  uci: string;
  turn: 'w' | 'b';
  delayMin: number;
  delayMax: number;
  immediate?: boolean;
}): Promise<boolean> {
  const { adapter, boardEl, uci, turn, delayMin, delayMax, immediate } = params;
  if (!uci || uci.length < 4) return false;

  const fromSq = uci.slice(0, 2);
  const toSq = uci.slice(2, 4);
  const promo = uci.length >= 5 ? uci[4].toLowerCase() : '';

  if (!immediate) {
    await sleep(delayMin, delayMax);
  }

  // Kiểm tra lại tọa độ ngay trước khi kéo chuột phòng trường hợp người dùng cuộn trang
  const fromPt = adapter.getSquareCenter(boardEl, fromSq);
  const toPt = adapter.getSquareCenter(boardEl, toSq);
  if (!fromPt || !toPt) return false;

  const jitterStart = {
    x: fromPt.x + (Math.random() - 0.5) * 6,
    y: fromPt.y + (Math.random() - 0.5) * 6,
  };
  const jitterEnd = {
    x: toPt.x + (Math.random() - 0.5) * 6,
    y: toPt.y + (Math.random() - 0.5) * 6,
  };

  const pieceEl = adapter.findPieceElementAt(boardEl, fromSq) ?? boardEl;

  emitPointerAndMouse('down', jitterStart.x, jitterStart.y, pieceEl);
  const steps = 14 + Math.floor(Math.random() * 8);
  for (const pt of generateBezierPath(jitterStart, jitterEnd, steps)) {
    emitPointerAndMouse('move', pt.x, pt.y, document);
    await sleep(9, 19);
  }
  emitPointerAndMouse('up', jitterEnd.x, jitterEnd.y, boardEl);

  // Dự phòng cho chế độ Click-to-move nếu kéo thả bị trang từ chối
  await sleep(35, 65);
  const stillAtOrigin = adapter.findPieceElementAt(boardEl, fromSq);
  if (stillAtOrigin) {
    emitPointerAndMouse('down', jitterStart.x, jitterStart.y, stillAtOrigin);
    emitPointerAndMouse('up', jitterStart.x, jitterStart.y, stillAtOrigin);
    emitPointerAndMouse('click', jitterStart.x, jitterStart.y, stillAtOrigin);
    await sleep(55, 95);
    emitPointerAndMouse('down', jitterEnd.x, jitterEnd.y, boardEl);
    emitPointerAndMouse('up', jitterEnd.x, jitterEnd.y, boardEl);
    emitPointerAndMouse('click', jitterEnd.x, jitterEnd.y, boardEl);
  }

  if (promo) {
    await sleep(140, 240);
    await adapter.selectPromotionPiece(promo, turn);
  }

  return true;
}
