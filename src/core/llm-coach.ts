import type { LLMProviderId, OpeningInfo, PVLine, TacticalInsight } from './types';
import { calculateMaterialBalance } from './chess-analyzer';

export interface ProviderPreset {
  id: LLMProviderId;
  name: string;
  endpoint: string;
  defaultModel: string;
  keyHint: string;
}

export const LLM_PROVIDERS: Record<LLMProviderId, ProviderPreset> = {
  gemini: {
    id: 'gemini',
    name: 'Google Gemini (Flash)',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/models',
    defaultModel: 'gemini-2.0-flash',
    keyHint: 'Lấy khóa miễn phí tại aistudio.google.com',
  },
  ollama_web: {
    id: 'ollama_web',
    name: 'Ollama Web (ollama.com)',
    endpoint: 'https://ollama.com/api/chat',
    defaultModel: 'gemma4:31b',
    keyHint: 'Tạo khóa API đám mây tại ollama.com/settings/keys (chạy trực tiếp trên Ollama Web, không cần cài máy)',
  },
  openai: {
    id: 'openai',
    name: 'OpenAI (GPT-4o mini)',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    defaultModel: 'gpt-4o-mini',
    keyHint: 'Khóa bắt đầu bằng sk-... từ platform.openai.com',
  },
  deepseek: {
    id: 'deepseek',
    name: 'DeepSeek (V3 / R1)',
    endpoint: 'https://api.deepseek.com/chat/completions',
    defaultModel: 'deepseek-chat',
    keyHint: 'Khóa API từ platform.deepseek.com',
  },
  groq: {
    id: 'groq',
    name: 'Groq Cloud (Llama 3.3 70B)',
    endpoint: 'https://api.groq.com/openai/v1/chat/completions',
    defaultModel: 'llama-3.3-70b-versatile',
    keyHint: 'Tốc độ phản hồi cực nhanh tại console.groq.com',
  },
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter (Đa mô hình)',
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    defaultModel: 'openai/gpt-4o-mini',
    keyHint: 'Dùng chung 1 khóa cho Claude, Gemini, DeepSeek tại openrouter.ai',
  },
  custom: {
    id: 'custom',
    name: 'Endpoint tùy chỉnh / Ollama nội bộ',
    endpoint: 'http://localhost:11434/v1/chat/completions',
    defaultModel: 'qwen2.5:7b',
    keyHint: 'Hỗ trợ chuẩn OpenAI-compatible (Ollama, LM Studio, vLLM — không bắt buộc khóa nếu chạy localhost)',
  },
};

export const OLLAMA_WEB_FALLBACK_MODELS: readonly string[] = [
  'gemma4:31b',
  'deepseek-v4.1-flash',
  'gpt-oss:120b',
  'glm-5.3',
  'kimi-k3',
  'mistral-large-4',
  'minimax-m3.1-flash',
  'nemotron-3-super',
];

interface SimpleHttpResponse {
  ok: boolean;
  status: number;
  json: <T = unknown>() => Promise<T>;
}

async function extensionFetch(
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
): Promise<SimpleHttpResponse> {
  const isExtensionContext =
    typeof location !== 'undefined' && location.protocol === 'chrome-extension:';

  if (!isExtensionContext && typeof globalThis.chrome?.runtime?.sendMessage === 'function') {
    const proxied = (await chrome.runtime
      .sendMessage({
        type: 'LLM_HTTP_FETCH',
        url,
        method: init?.method ?? 'GET',
        headers: init?.headers ?? {},
        body: init?.body,
      })
      .catch(() => null)) as {
      ok?: boolean;
      status?: number;
      bodyText?: string;
      error?: string;
    } | null;

    if (proxied) {
      if (proxied.error && proxied.status === 0) {
        throw new Error(proxied.error);
      }
      const text = proxied.bodyText ?? '';
      return {
        ok: Boolean(proxied.ok),
        status: proxied.status ?? 0,
        json: async <T = unknown>() => JSON.parse(text) as T,
      };
    }
  }

  const res = await fetch(url, init);
  return {
    ok: res.ok,
    status: res.status,
    json: <T = unknown>() => res.json() as Promise<T>,
  };
}

export async function fetchOllamaWebModels(apiKey?: string): Promise<string[]> {
  const headers: Record<string, string> = {};
  const trimmed = (apiKey ?? '').trim();
  if (trimmed) headers.Authorization = `Bearer ${trimmed}`;

  try {
    const res = await extensionFetch('https://ollama.com/api/tags', {
      method: 'GET',
      headers,
    });
    if (!res.ok) return [...OLLAMA_WEB_FALLBACK_MODELS];
    const data = await res.json<{ models?: Array<{ name?: string; model?: string }> }>();
    const names = (data?.models ?? [])
      .map((m) => (m.name ?? m.model ?? '').trim())
      .filter(Boolean);
    return names.length > 0 ? Array.from(new Set(names)) : [...OLLAMA_WEB_FALLBACK_MODELS];
  } catch {
    return [...OLLAMA_WEB_FALLBACK_MODELS];
  }
}

const responseCache = new Map<string, string>();

export function clearCoachCache(): void {
  responseCache.clear();
}

function isLocalEndpoint(url: string): boolean {
  return url.includes('localhost') || url.includes('127.0.0.1');
}

function buildGrandmasterPrompt(params: {
  fen: string;
  bestMoveSan: string;
  ponderSan: string | null;
  evalBadge: string;
  userColor: 'w' | 'b';
  lines: PVLine[];
  tactic: TacticalInsight;
  opening: OpeningInfo | null;
}): string {
  const mat = calculateMaterialBalance(params.fen);
  const topLinesText = params.lines
    .slice(0, 3)
    .map((l, idx) => `${idx + 1}. ${l.pvSan.join(' ')} (${l.whiteEval >= 0 ? '+' : ''}${l.whiteEval.toFixed(2)})`)
    .join(' | ');

  return [
    'Bạn là Huấn luyện viên Cờ vua Quốc tế (Grandmaster Coach). Hãy giải thích ngắn gọn, súc tích bằng tiếng Việt dễ hiểu (tối đa 4 gạch đầu dòng ngắn, không rào đón dài dòng):',
    `- Người chơi cầm quân: ${params.userColor === 'w' ? 'Trắng' : 'Đen'}`,
    `- FEN hiện tại: ${params.fen}`,
    params.opening ? `- Khai cuộc: ${params.opening.viName} (${params.opening.eco})` : '',
    `- Đánh giá Stockfish: ${params.evalBadge} | Tương quan lực lượng: ${mat?.summaryText ?? 'Cân bằng'}`,
    `- Nước đi đề xuất: ${params.bestMoveSan} (${params.tactic.badge})`,
    params.ponderSan ? `- Phản ứng dự kiến của đối phương: ${params.ponderSan}` : '',
    topLinesText ? `- Các biến chính: ${topLinesText}` : '',
    '',
    'Hãy nêu rõ: (1) Ý đồ chính của nước đi này, (2) Mối đe dọa của đối phương cần lưu tâm, và (3) Kế hoạch 2-3 nước tiếp theo.',
  ]
    .filter(Boolean)
    .join('\n');
}

function supportsCustomModel(provider: LLMProviderId): boolean {
  return provider === 'ollama_web' || provider === 'openrouter' || provider === 'custom';
}

export async function requestCoachExplanation(params: {
  fen: string;
  bestMoveSan: string;
  ponderSan: string | null;
  evalBadge: string;
  userColor: 'w' | 'b';
  lines: PVLine[];
  tactic: TacticalInsight;
  opening: OpeningInfo | null;
  provider: LLMProviderId;
  apiKey: string;
  endpoint?: string;
  model?: string;
}): Promise<string> {
  const key = (params.apiKey ?? '').trim();
  const preset = LLM_PROVIDERS[params.provider] ?? LLM_PROVIDERS.gemini;
  const endpoint =
    params.provider === 'custom'
      ? (params.endpoint ?? '').trim() || preset.endpoint
      : preset.endpoint;
  const model = supportsCustomModel(params.provider)
    ? (params.model ?? '').trim() || preset.defaultModel
    : preset.defaultModel;

  if (!key && !(params.provider === 'custom' && isLocalEndpoint(endpoint))) {
    throw new Error(
      params.provider === 'ollama_web'
        ? 'Chưa nhập khóa API Ollama Web. Tạo khóa tại ollama.com/settings/keys rồi dán vào tiện ích NovaChess.'
        : 'Chưa nhập khóa API. Mở tiện ích NovaChess ở thanh công cụ trình duyệt để thiết lập khóa API.',
    );
  }

  const cacheKey = `${params.provider}:${model}:${params.fen}:${params.bestMoveSan}`;
  const cached = responseCache.get(cacheKey);
  if (cached) return cached;

  const prompt = buildGrandmasterPrompt(params);

  if (params.provider === 'gemini') {
    const modelsToTry = Array.from(new Set([model, 'gemini-2.0-flash', 'gemini-1.5-flash']));
    let lastError: Error | null = null;

    for (const candidateModel of modelsToTry) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(candidateModel)}:generateContent?key=${encodeURIComponent(key)}`;
      const res = await extensionFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.35, maxOutputTokens: 320 },
        }),
      });

      if (!res.ok) {
        const errBody = await res.json<{ error?: { message?: string } }>().catch(() => null);
        const msg = errBody?.error?.message ?? `HTTP ${res.status}`;
        lastError = new Error(`Gemini (${candidateModel}): ${msg}`);
        if (res.status === 400 || res.status === 401 || res.status === 403) {
          throw lastError;
        }
        continue;
      }

      const data = await res.json<{
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      }>();
      const text: string | undefined = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text) {
        const clean = text.trim();
        responseCache.set(cacheKey, clean);
        return clean;
      }
    }
    throw lastError ?? new Error('Không nhận được phản hồi từ Gemini.');
  }

  // Hỗ trợ Ollama Web (/api/chat) & Chuẩn OpenAI-compatible (OpenAI, DeepSeek, Groq, OpenRouter, Custom)
  let normalizedUrl = endpoint;
  if (
    params.provider === 'custom' &&
    !normalizedUrl.includes('/chat/completions') &&
    !normalizedUrl.includes('/api/chat') &&
    !normalizedUrl.includes('/api/generate')
  ) {
    normalizedUrl = `${normalizedUrl.replace(/\/+$/, '')}/v1/chat/completions`;
  }

  const isNativeOllamaChat = normalizedUrl.includes('/api/chat');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (key) headers.Authorization = `Bearer ${key}`;
  if (params.provider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://lichess.org';
    headers['X-Title'] = 'NovaChess Studio';
  }

  const payload = isNativeOllamaChat
    ? {
        model,
        messages: [{ role: 'user', content: prompt }],
        stream: false,
        options: { temperature: 0.35, num_predict: 500 },
      }
    : {
        model,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.35,
        max_tokens: 420,
      };

  const res = await extensionFetch(normalizedUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errBody = await res
      .json<{ error?: { message?: string } | string; message?: string }>()
      .catch(() => null);
    const rawErr =
      typeof errBody?.error === 'string'
        ? errBody.error
        : errBody?.error?.message ?? errBody?.message ?? `HTTP ${res.status}`;
    if (params.provider === 'ollama_web' && res.status === 401) {
      throw new Error('Khóa API Ollama Web không hợp lệ hoặc đã hết hạn (kiểm tra tại ollama.com/settings/keys).');
    }
    throw new Error(`${preset.name}: ${rawErr}`);
  }

  const data = await res.json<{
    choices?: Array<{ message?: { content?: string } }>;
    message?: { content?: string };
    response?: string;
  }>();
  const content: string | undefined =
    data?.choices?.[0]?.message?.content ?? data?.message?.content ?? data?.response;
  if (!content) {
    throw new Error(`Phản hồi rỗng từ ${preset.name}.`);
  }

  const clean = content.trim();
  if (responseCache.size > 80) {
    const oldest = responseCache.keys().next().value;
    if (oldest) responseCache.delete(oldest);
  }
  responseCache.set(cacheKey, clean);
  return clean;
}

export async function testProviderConnection(params: {
  provider: LLMProviderId;
  apiKey: string;
  endpoint?: string;
  model?: string;
}): Promise<string> {
  const key = (params.apiKey ?? '').trim();
  const preset = LLM_PROVIDERS[params.provider] ?? LLM_PROVIDERS.gemini;
  const endpoint =
    params.provider === 'custom'
      ? (params.endpoint ?? '').trim() || preset.endpoint
      : preset.endpoint;
  const model = supportsCustomModel(params.provider)
    ? (params.model ?? '').trim() || preset.defaultModel
    : preset.defaultModel;

  if (!key && !(params.provider === 'custom' && isLocalEndpoint(endpoint))) {
    throw new Error(
      params.provider === 'ollama_web'
        ? 'Vui lòng nhập khóa API từ ollama.com/settings/keys trước khi kiểm tra.'
        : 'Vui lòng nhập khóa API trước khi kiểm tra.',
    );
  }

  if (params.provider === 'gemini') {
    const res = await extensionFetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`,
    );
    if (!res.ok) {
      const err = await res.json<{ error?: { message?: string } }>().catch(() => null);
      throw new Error(err?.error?.message ?? `HTTP ${res.status}`);
    }
    const data = await res.json<{ models?: unknown[] }>().catch(() => ({ models: [] }));
    const count = Array.isArray(data?.models) ? data.models.length : 0;
    return `Kết nối Google Gemini sẵn sàng (${count} mô hình khả dụng).`;
  }

  if (params.provider === 'openrouter') {
    const res = await extensionFetch('https://openrouter.ai/api/v1/auth/key', {
      headers: { Authorization: `Bearer ${key}` },
    });
    if (!res.ok) throw new Error(`OpenRouter từ chối khóa (HTTP ${res.status}).`);
    return 'Khóa OpenRouter hợp lệ và sẵn sàng.';
  }

  // Với Ollama Web, OpenAI, DeepSeek, Groq và Custom: gửi truy vấn ping tối giản
  let url = endpoint;
  if (
    params.provider === 'custom' &&
    !url.includes('/chat/completions') &&
    !url.includes('/api/chat') &&
    !url.includes('/api/generate')
  ) {
    url = `${url.replace(/\/+$/, '')}/v1/chat/completions`;
  }

  const isNativeOllamaChat = url.includes('/api/chat');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (key) headers.Authorization = `Bearer ${key}`;

  const body = isNativeOllamaChat
    ? {
        model,
        messages: [{ role: 'user', content: 'Trả lời đúng 1 từ: OK' }],
        stream: false,
        options: { num_predict: 16 },
      }
    : {
        model,
        messages: [{ role: 'user', content: 'Trả lời đúng 1 từ: OK' }],
        max_tokens: 12,
      };

  const res = await extensionFetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res
      .json<{ error?: { message?: string } | string; message?: string }>()
      .catch(() => null);
    const rawErr =
      typeof err?.error === 'string'
        ? err.error
        : err?.error?.message ?? err?.message ?? `HTTP ${res.status}`;
    if (params.provider === 'ollama_web' && res.status === 401) {
      throw new Error('Ollama Web từ chối khóa API (HTTP 401). Hãy kiểm tra khóa tại ollama.com/settings/keys.');
    }
    throw new Error(rawErr);
  }
  return `Kết nối ${preset.name} (${model}) hoạt động tốt.`;
}
