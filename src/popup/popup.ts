import { THINKING_STYLES, getConfig, updateConfig } from '../core/storage';
import {
  LLM_PROVIDERS,
  OLLAMA_WEB_FALLBACK_MODELS,
  fetchOllamaWebModels,
  testProviderConnection,
} from '../core/llm-coach';
import { getStockfishWorkerPath } from '../engine/stockfish-runner';
import type {
  AppConfig,
  EngineVariant,
  LLMProviderId,
  OperationMode,
  ThemeId,
  ThinkingStyle,
} from '../core/types';

function byId<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

async function sendToActiveTab(message: Record<string, unknown>): Promise<unknown> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return null;
  try {
    return await chrome.tabs.sendMessage(tab.id, message);
  } catch {
    return null;
  }
}

function showFeedback(id: string, text: string, isError = false): void {
  const el = byId<HTMLElement>(id);
  el.textContent = text;
  el.classList.toggle('err', isError);
}

let cachedOllamaWebModels: string[] | null = null;

function populateModelDatalist(models: readonly string[]): void {
  const datalist = byId<HTMLDataListElement>('llmModelSuggestions');
  if (!datalist) return;
  datalist.innerHTML = models
    .map((m) => `<option value="${m.replace(/"/g, '&quot;')}"></option>`)
    .join('');
}

async function syncProviderFields(provider: LLMProviderId): Promise<void> {
  const preset = LLM_PROVIDERS[provider] ?? LLM_PROVIDERS.gemini;
  const endpointWrap = byId<HTMLElement>('customEndpointWrap');
  const modelWrap = byId<HTMLElement>('customModelWrap');
  const modelInput = byId<HTMLInputElement>('llmModel');
  const hint = byId<HTMLElement>('providerHint');

  endpointWrap.hidden = provider !== 'custom';
  modelWrap.hidden =
    provider !== 'custom' && provider !== 'openrouter' && provider !== 'ollama_web';
  hint.textContent = preset.keyHint;

  if (provider === 'ollama_web') {
    modelInput.placeholder = `Mặc định: ${preset.defaultModel} (nhấp để chọn mô hình Ollama Web)`;
    populateModelDatalist(cachedOllamaWebModels ?? OLLAMA_WEB_FALLBACK_MODELS);
    if (!cachedOllamaWebModels) {
      const apiKey = byId<HTMLInputElement>('llmApiKey').value.trim();
      cachedOllamaWebModels = await fetchOllamaWebModels(apiKey);
      if (byId<HTMLSelectElement>('llmProvider').value === 'ollama_web') {
        populateModelDatalist(cachedOllamaWebModels);
      }
    }
  } else if (provider === 'openrouter') {
    modelInput.placeholder = 'Ví dụ: openai/gpt-4o-mini, anthropic/claude-3.5-sonnet';
    populateModelDatalist([
      'openai/gpt-4o-mini',
      'anthropic/claude-3.5-sonnet',
      'google/gemini-2.0-flash-001',
      'deepseek/deepseek-chat',
    ]);
  } else if (provider === 'custom') {
    modelInput.placeholder = 'Ví dụ: qwen2.5:7b, llama3.1:8b';
    populateModelDatalist(['qwen2.5:7b', 'llama3.1:8b', 'gemma3:12b', 'deepseek-r1:8b']);
  } else {
    populateModelDatalist([]);
  }
}

async function runSystemDiagnostics(): Promise<void> {
  const log = byId<HTMLElement>('diagLog');
  const btn = byId<HTMLButtonElement>('runDiagBtn');
  btn.disabled = true;
  btn.textContent = 'Đang kiểm tra...';
  log.innerHTML = '';

  const append = (text: string, state: 'ok' | 'err' | 'muted') => {
    const row = document.createElement('div');
    row.className = `diag-item ${state}`;
    row.textContent = text;
    log.appendChild(row);
  };

  const cfg = await getConfig();

  // 1. Kiểm tra Stockfish Worker trực tiếp
  try {
    const engineName = await new Promise<string>((resolve, reject) => {
      const worker = new Worker(chrome.runtime.getURL(getStockfishWorkerPath(cfg.engineVariant)));
      let detectedName = cfg.engineVariant === 'lite' ? 'Stockfish 19 Lite WASM' : 'Stockfish 19 WASM';
      const timer = setTimeout(() => {
        worker.terminate();
        reject(new Error('Quá thời gian phản hồi WASM'));
      }, 12000);

      worker.onmessage = (ev) => {
        const line = String(ev.data || '').trim();
        if (line.startsWith('id name ')) {
          detectedName = line.slice('id name '.length).trim() || detectedName;
        }
        if (line === 'uciok') {
          clearTimeout(timer);
          worker.terminate();
          resolve(detectedName);
        }
      };
      worker.onerror = (err) => {
        clearTimeout(timer);
        worker.terminate();
        reject(new Error(err.message || 'Không nạp được WASM'));
      };
      worker.postMessage('uci');
    });
    append(`✓ Động cơ ${engineName} hoạt động bình thường.`, 'ok');
  } catch (err) {
    append(`✕ Stockfish WASM lỗi: ${(err as Error).message}`, 'err');
  }

  // 2. Kiểm tra Service Worker & Offscreen Document
  try {
    const res = await chrome.runtime.sendMessage({ type: 'PING_ENGINE', variant: cfg.engineVariant });
    if (res?.success) {
      append('✓ Tiến trình ngầm (Service Worker & Offscreen) sẵn sàng.', 'ok');
    } else {
      throw new Error(res?.error || 'Không phản hồi');
    }
  } catch (err) {
    append(`✕ Tiến trình ngầm: ${(err as Error).message}`, 'err');
  }

  // 3. Kiểm tra Tab bàn cờ hiện tại
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url ?? '';
  if (url.includes('chess.com') || url.includes('lichess.org')) {
    const ping = (await sendToActiveTab({ type: 'PING_TAB' })) as {
      alive?: boolean;
      platform?: string;
      hasBoard?: boolean;
    } | null;

    if (ping?.alive && ping.hasBoard) {
      append(`✓ Đã nhận diện bàn cờ trực tiếp trên ${ping.platform}.`, 'ok');
    } else if (ping?.alive) {
      append(`• Đã kết nối ${ping.platform}, hãy mở một ván cờ để bắt đầu.`, 'muted');
    } else {
      append('• Hãy tải lại (F5) trang cờ hiện tại để kích hoạt tập lệnh.', 'muted');
    }
  } else {
    append('• Tab hiện tại không phải Chess.com hoặc Lichess.org.', 'muted');
  }

  // 4. Kiểm tra khóa AI nếu đã cấu hình
  if (cfg.llmApiKey.trim() || cfg.llmProvider === 'custom') {
    try {
      const msg = await testProviderConnection({
        provider: cfg.llmProvider,
        apiKey: cfg.llmApiKey,
        endpoint: cfg.llmEndpoint,
        model: cfg.llmModel,
      });
      append(`✓ ${msg}`, 'ok');
    } catch (err) {
      append(`✕ Khóa AI: ${(err as Error).message}`, 'err');
    }
  } else {
    append('• Chưa cấu hình khóa AI (vẫn dùng đầy đủ Stockfish & nhận diện chiến thuật cục bộ).', 'muted');
  }

  btn.disabled = false;
  btn.textContent = 'Kiểm tra lại';
}

async function initPopup(): Promise<void> {
  const cfg: AppConfig = await getConfig();
  document.documentElement.dataset.theme = cfg.theme;

  byId<HTMLInputElement>('enabled').checked = cfg.enabled;
  const modeRadio = document.querySelector<HTMLInputElement>(
    `input[name="operationMode"][value="${cfg.operationMode}"]`,
  );
  if (modeRadio) modeRadio.checked = true;

  const variantSelect = byId<HTMLSelectElement>('engineVariant');
  variantSelect.value = cfg.engineVariant;

  const styleSelect = byId<HTMLSelectElement>('thinkingStyle');
  styleSelect.value = cfg.thinkingStyle;
  byId<HTMLElement>('styleHint').textContent =
    THINKING_STYLES[cfg.thinkingStyle]?.description ?? '';

  const depthInput = byId<HTMLInputElement>('depth');
  const depthVal = byId<HTMLOutputElement>('depthVal');
  depthInput.value = String(cfg.depth);
  depthVal.value = String(cfg.depth);

  const skillInput = byId<HTMLInputElement>('skillLevel');
  const skillVal = byId<HTMLOutputElement>('skillVal');
  skillInput.value = String(cfg.skillLevel);
  skillVal.value = String(cfg.skillLevel);

  const movetimeSelect = byId<HTMLSelectElement>('movetime');
  const movetimeChoices = [250, 550, 1000, 1800];
  const closestMovetime = movetimeChoices.reduce((prev, curr) =>
    Math.abs(curr - cfg.movetime) < Math.abs(prev - cfg.movetime) ? curr : prev,
  );
  movetimeSelect.value = String(closestMovetime);

  byId<HTMLSelectElement>('multiPv').value = String(cfg.multiPv);
  byId<HTMLSelectElement>('theme').value = cfg.theme;

  byId<HTMLInputElement>('showHud').checked = cfg.showHud;
  byId<HTMLInputElement>('showArrows').checked = cfg.showArrows;
  byId<HTMLInputElement>('showThreatArrow').checked = cfg.showThreatArrow;
  byId<HTMLInputElement>('showEvalBar').checked = cfg.showEvalBar;
  byId<HTMLInputElement>('primaryArrowColor').value = cfg.primaryArrowColor;

  const providerSelect = byId<HTMLSelectElement>('llmProvider');
  providerSelect.value = cfg.llmProvider;
  byId<HTMLInputElement>('llmApiKey').value = cfg.llmApiKey;
  byId<HTMLInputElement>('llmEndpoint').value = cfg.llmEndpoint;
  byId<HTMLInputElement>('llmModel').value = cfg.llmModel;
  syncProviderFields(cfg.llmProvider);

  // Sự kiện tương tác tức thì
  byId<HTMLInputElement>('enabled').addEventListener('change', async (ev) => {
    const enabled = (ev.target as HTMLInputElement).checked;
    await updateConfig({ enabled });
    showFeedback('engineStatus', enabled ? 'Đã bật trợ lý phân tích.' : 'Đã tạm tắt trợ lý.');
    await sendToActiveTab({ type: 'REANALYZE' });
  });

  styleSelect.addEventListener('change', () => {
    const st = styleSelect.value as ThinkingStyle;
    byId<HTMLElement>('styleHint').textContent = THINKING_STYLES[st]?.description ?? '';
  });

  depthInput.addEventListener('input', () => {
    depthVal.value = depthInput.value;
  });

  skillInput.addEventListener('input', () => {
    skillVal.value = skillInput.value;
  });

  byId<HTMLSelectElement>('theme').addEventListener('change', async (ev) => {
    const theme = (ev.target as HTMLSelectElement).value as ThemeId;
    document.documentElement.dataset.theme = theme;
    await updateConfig({ theme });
  });

  providerSelect.addEventListener('change', () => {
    syncProviderFields(providerSelect.value as LLMProviderId);
  });

  byId<HTMLButtonElement>('toggleKeyBtn').addEventListener('click', () => {
    const input = byId<HTMLInputElement>('llmApiKey');
    const btn = byId<HTMLButtonElement>('toggleKeyBtn');
    const isPassword = input.type === 'password';
    input.type = isPassword ? 'text' : 'password';
    btn.textContent = isPassword ? 'Ẩn' : 'Hiện';
  });

  byId<HTMLButtonElement>('saveEngineBtn').addEventListener('click', async () => {
    const selectedMode =
      (document.querySelector<HTMLInputElement>('input[name="operationMode"]:checked')
        ?.value as OperationMode) ?? 'suggest';

    await updateConfig({
      engineVariant: variantSelect.value as EngineVariant,
      operationMode: selectedMode,
      thinkingStyle: styleSelect.value as ThinkingStyle,
      depth: parseInt(depthInput.value, 10),
      skillLevel: parseInt(skillInput.value, 10),
      movetime: parseInt(movetimeSelect.value, 10),
      multiPv: parseInt(byId<HTMLSelectElement>('multiPv').value, 10),
      theme: byId<HTMLSelectElement>('theme').value as ThemeId,
      showHud: byId<HTMLInputElement>('showHud').checked,
      showArrows: byId<HTMLInputElement>('showArrows').checked,
      showThreatArrow: byId<HTMLInputElement>('showThreatArrow').checked,
      showEvalBar: byId<HTMLInputElement>('showEvalBar').checked,
      primaryArrowColor: byId<HTMLInputElement>('primaryArrowColor').value,
    });

    showFeedback('engineStatus', 'Đã lưu thiết lập và cập nhật bàn cờ.');
    await sendToActiveTab({ type: 'REANALYZE' });
  });

  byId<HTMLButtonElement>('openHudBtn').addEventListener('click', async () => {
    byId<HTMLInputElement>('showHud').checked = true;
    await updateConfig({ showHud: true });
    await sendToActiveTab({ type: 'SHOW_HUD' });
    showFeedback('engineStatus', 'Đã mở lại bảng HUD trên trang cờ.');
  });

  byId<HTMLButtonElement>('saveAiBtn').addEventListener('click', async () => {
    await updateConfig({
      llmProvider: providerSelect.value as LLMProviderId,
      llmApiKey: byId<HTMLInputElement>('llmApiKey').value.trim(),
      llmEndpoint: byId<HTMLInputElement>('llmEndpoint').value.trim(),
      llmModel: byId<HTMLInputElement>('llmModel').value.trim(),
    });
    showFeedback('aiStatus', 'Đã lưu cấu hình Huấn luyện viên AI.');
  });

  byId<HTMLButtonElement>('testAiBtn').addEventListener('click', async () => {
    showFeedback('aiStatus', 'Đang kiểm tra kết nối tới máy chủ AI...');
    try {
      const msg = await testProviderConnection({
        provider: providerSelect.value as LLMProviderId,
        apiKey: byId<HTMLInputElement>('llmApiKey').value.trim(),
        endpoint: byId<HTMLInputElement>('llmEndpoint').value.trim(),
        model: byId<HTMLInputElement>('llmModel').value.trim(),
      });
      showFeedback('aiStatus', msg, false);
    } catch (err) {
      showFeedback('aiStatus', (err as Error).message, true);
    }
  });

  byId<HTMLButtonElement>('runDiagBtn').addEventListener('click', () => {
    runSystemDiagnostics();
  });
}

initPopup();
