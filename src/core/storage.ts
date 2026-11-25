import type { AppConfig, ThinkingStyle } from './types';

export const DEFAULT_CONFIG: Readonly<AppConfig> = Object.freeze({
  enabled: true,
  engineVariant: 'full',
  operationMode: 'suggest',
  thinkingStyle: 'balanced',
  depth: 16,
  skillLevel: 20,
  multiPv: 3,
  movetime: 1400,
  showHud: true,
  showArrows: true,
  showThreatArrow: true,
  showEvalBar: true,
  primaryArrowColor: '#2ea06b',
  delayMin: 550,
  delayMax: 1850,
  theme: 'staunton',
  llmProvider: 'gemini',
  llmApiKey: '',
  llmEndpoint: '',
  llmModel: '',
});

export interface StyleProfile {
  id: ThinkingStyle;
  label: string;
  shortLabel: string;
  depthOffset: number;
  movetimeFactor: number;
  contempt: number;
  skillOverride?: number;
  description: string;
}

export const THINKING_STYLES: Record<ThinkingStyle, StyleProfile> = {
  balanced: {
    id: 'balanced',
    label: 'Đại kiện tướng cân bằng',
    shortLabel: 'Cân bằng',
    depthOffset: 0,
    movetimeFactor: 1.0,
    contempt: 15,
    description: 'Kết hợp hài hòa giữa kiểm soát thế trận, an toàn Vua và chớp thời cơ chiến thuật.',
  },
  aggressive: {
    id: 'aggressive',
    label: 'Tấn công chủ động',
    shortLabel: 'Tấn công',
    depthOffset: 1,
    movetimeFactor: 1.15,
    contempt: 55,
    description: 'Ưu tiên mở cột, kiểm soát trung tâm, gây sức ép trực diện lên cánh Vua và tránh đổi quân cầu hòa.',
  },
  mate_hunt: {
    id: 'mate_hunt',
    label: 'Săn chiếu hết tối đa',
    shortLabel: 'Săn Mate',
    depthOffset: 3,
    movetimeFactor: 1.35,
    contempt: 90,
    description: 'Tăng chiều sâu tính toán để truy tìm biến chiếu hết ngắn nhất hoặc đòn dứt điểm cưỡng bức.',
  },
  solid_defense: {
    id: 'solid_defense',
    label: 'Phòng thủ kiên cố',
    shortLabel: 'Phòng thủ',
    depthOffset: 2,
    movetimeFactor: 1.2,
    contempt: -45,
    description: 'Hóa giải đòn phối hợp của đối phương, giữ cấu trúc tốt chắc chắn và sẵn sàng đơn giản hóa thế cờ.',
  },
  human_club: {
    id: 'human_club',
    label: 'Người chơi tự nhiên (~1650 ELO)',
    shortLabel: 'Tự nhiên',
    depthOffset: -4,
    movetimeFactor: 0.75,
    contempt: 10,
    skillOverride: 11,
    description: 'Chọn các nước phát triển quân hợp lý, tự nhiên như người thật thay vì các biến máy tính quá sâu.',
  },
};

let memoryCache: AppConfig = { ...DEFAULT_CONFIG };
const listeners = new Set<(cfg: AppConfig) => void>();

export async function getConfig(): Promise<AppConfig> {
  const storage = globalThis.chrome?.storage?.local;
  if (!storage) return { ...memoryCache };
  try {
    const raw = await storage.get(DEFAULT_CONFIG as unknown as Record<string, unknown>);
    memoryCache = { ...DEFAULT_CONFIG, ...(raw as Partial<AppConfig>) };
  } catch {
    // Fallback to memory cache if extension context was invalidated
  }
  return { ...memoryCache };
}

export async function updateConfig(patch: Partial<AppConfig>): Promise<AppConfig> {
  const current = await getConfig();
  const next: AppConfig = { ...current, ...patch };
  memoryCache = next;
  const storage = globalThis.chrome?.storage?.local;
  if (storage) {
    try {
      await storage.set(next);
    } catch {
      // Ignore context invalidation errors
    }
  }
  listeners.forEach((fn) => fn(next));
  return next;
}

export function subscribeConfig(callback: (cfg: AppConfig) => void): () => void {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

if (globalThis.chrome?.storage?.onChanged) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const updated: Partial<AppConfig> = {};
    for (const [key, change] of Object.entries(changes)) {
      if (key in DEFAULT_CONFIG) {
        (updated as Record<string, unknown>)[key] = change.newValue;
      }
    }
    if (Object.keys(updated).length > 0) {
      memoryCache = { ...memoryCache, ...updated };
      listeners.forEach((fn) => fn({ ...memoryCache }));
    }
  });
}
