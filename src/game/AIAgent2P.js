/**
 * AIAgent2P — Embodied "AI-as-Player-2" Co-op Brain (Stage B + C Architecture)
 *
 * Strictly implements GAME_PLAN.md §4, §6, §7, §8 & Codex's latency resilience findings:
 * - Fixed system prompt holds ONLY user-injected 2P identity/memory + body/grid/tool rules (zero spoilers).
 * - Dynamic user message feeds pure factual SpatialObservation JSON (11×11 world-fixed grid,
 *   engine-measured `entities[].dist_m`, timestamped `spatial_memory`, factual `action_result`).
 * - SSE (`stream: true`) still provides early token timing, but speech is buffered and sanitized before
 *   display so partial JSON/source never leaks; a 2nd turn only runs for fresh tool perception or silence!
 * - Built-in 5-tier latency & disconnect simulator (`0 | 5000 | 10000 | 20000 | no_reply`)
 *   + stale auto-warning suppression so B-09 stays 100% beatable under any latency!
 */

import { SessionMemoryManager } from './SessionMemoryManager.js';
import { extractB09AccessListLine } from './B09Access.js';

const CONFIG_STORAGE_KEY = 'blindspot_2p_config_v1';
const DEFAULT_API_BASE_URL = 'https://api.moonshot.cn/v1';
const DEFAULT_KIMI_MODEL = 'kimi-k3.1-pro';

class ProviderRequestError extends Error {}

function get2PApiEndpoint(baseUrl, resource) {
  let url;
  try {
    url = new URL(baseUrl?.trim() || DEFAULT_API_BASE_URL, window.location.href);
  } catch {
    throw new ProviderRequestError('API Base URL 无效。');
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
    throw new ProviderRequestError('请填写 HTTP 或 HTTPS API 地址。');
  }
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/${resource}`;
  return url.href;
}

export function isMoonshotEndpoint(baseUrl) {
  try {
    return ['api.moonshot.cn', 'api.moonshot.ai', 'api.kimi.com', 'api.kimi.ai']
      .includes(new URL(get2PApiEndpoint(baseUrl, '')).hostname);
  } catch {
    return false;
  }
}

function moonshotModelMode(baseUrl, model) {
  if (!isMoonshotEndpoint(baseUrl)) return '';
  if (/^kimi-k3(?:[.-]|$)/i.test(model)) return 'k3';
  if (/^kimi-k2\.[56](?:-|$)/i.test(model)) return 'instant';
  if (/^kimi-k2(?:-thinking|\.7-code)(?:-|$)/i.test(model)) return 'thinking';
  return '';
}

function chatRequestError(status, payload) {
  const error = payload?.error;
  const detail = [error?.code, error?.type, error?.message, typeof error === 'string' ? error : '']
    .filter(part => typeof part === 'string').join(' ');
  let hint = '服务商拒绝了对话请求。请检查 2P 的 API 地址和模型。';
  if (status === 401 || /invalid_api_key|authentication/i.test(detail)) hint = 'API Key 无效或已失效。';
  else if (status === 402 || /insufficient|quota|余额|欠费/i.test(detail)) hint = '账户余额或可用额度不足。';
  else if (status === 403) hint = '当前 Key 无权调用。请检查项目权限和模型访问权限。';
  else if (/model.{0,40}(not found|not exist|not available|offline)|model_not_found|已下线/i.test(detail)) {
    hint = '所选模型不可用或已下线。请在 2P 设置重新获取列表并选择。';
  } else if (status === 404) hint = '对话接口或所选模型不存在。请检查 API 地址和模型列表。';
  else if (status === 429) hint = '接口触发了限流。请稍等再试。';
  else if (status >= 500) hint = '模型服务暂时无法响应。';
  else if (/temperature|reasoning_content|reasoning_effort|completion_tokens/i.test(detail)) hint = '模型拒绝了请求参数或工具调用历史。';
  else if (/tool.?calls?|tool.?choice|functions/i.test(detail)) hint = '模型拒绝了工具调用。请确认所选模型支持工具。';
  return new ProviderRequestError(`${status ? `HTTP ${status} · ` : ''}${hint}`);
}

function readChatMessage(payload) {
  if (payload?.error) throw chatRequestError(null, payload);
  const choice = payload?.choices?.[0];
  if (!choice?.message) throw new ProviderRequestError('接口未返回有效的对话消息。');
  const assistant = choice.message;
  return {
    assistant,
    content: typeof assistant.content === 'string' ? assistant.content : '',
    toolCalls: Array.isArray(assistant.tool_calls) ? assistant.tool_calls : [],
    finishReason: choice.finish_reason,
  };
}

export async function list2PModels(baseUrl, apiKey, signal) {
  const response = await fetch(get2PApiEndpoint(baseUrl, 'models'), {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    signal,
  });
  if (response.status === 401 || response.status === 403) {
    throw new Error('API Key 无效，或无权读取模型列表。');
  }
  if (response.status === 404) {
    throw new Error('当前地址没有模型列表接口。请检查 API Base URL。');
  }
  if (!response.ok) throw new Error(`读取模型列表失败（HTTP ${response.status}）。`);
  const body = await response.json().catch(() => null);
  if (!Array.isArray(body?.data)) throw new Error('接口返回的模型列表格式不受支持。');

  const nonChatModel = /(?:^|[-_/])(?:embed(?:dings?)?|rerank(?:er)?|whisper|moderation|asr|tts|image-generation|video-generation)(?:$|[-_/])|(?:^|\/)(?:gpt-image|dall-e)(?:$|-)/i;
  const models = new Set();
  for (const entry of body.data) {
    const id = typeof entry?.id === 'string' ? entry.id.trim() : '';
    if (id && !nonChatModel.test(id)) models.add(id);
  }
  return [...models];
}

export function getDefault2PConfig() {
  return {
    mode: 'disconnected',
    aiName: 'Kimi',
    playerCallName: '搭档',
    memoryText: '',
    apiBaseUrl: DEFAULT_API_BASE_URL,
    apiKey: '',
    modelName: DEFAULT_KIMI_MODEL,
  };
}

export function load2PConfig() {
  const def = getDefault2PConfig();
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return def;
    const saved = { ...def, ...JSON.parse(raw) };
    saved.mode = saved.mode === 'api' && saved.apiKey.trim() ? 'api' : 'disconnected';
    return saved;
  } catch {
    return def;
  }
}

export function save2PConfig(cfg) {
  try {
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
}

function speechFromJSON(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '';
  for (const key of ['speech', 'reply', 'response', 'message', 'content', 'text']) {
    if (typeof value[key] === 'string') return value[key];
  }
  return speechFromJSON(value.choices?.[0]?.message);
}

export function sanitizeCompanionSpeech(rawText, { allowTerminalCode = false } = {}) {
  let text = String(rawText ?? '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim();
  if (!text) return '';

  const parseJSON = (candidate) => {
    try {
      return JSON.parse(candidate);
    } catch {
      return null;
    }
  };

  if (/^[\[{]/.test(text)) {
    const extracted = speechFromJSON(parseJSON(text));
    if (!extracted) return '';
    text = extracted.trim();
  }

  const terminalLine = allowTerminalCode ? extractB09AccessListLine(text) : '';
  text = text.replace(/```[\s\S]*?```/g, ' ');
  const fenceAt = text.indexOf('```');
  if (fenceAt >= 0) text = text.slice(0, fenceAt);

  const jsonAt = text.search(/[\[{]"(?:trigger|self|player|local_map|entities|known_landmarks|events_since_last|spatial_memory|action_result|activeProfile|airlockProfiles|canOpenAirlock)"\s*:/);
  if (jsonAt >= 0) {
    const extracted = speechFromJSON(parseJSON(text.slice(jsonAt)));
    text = extracted || text.slice(0, jsonAt);
  }

  const technicalAt = text.search(
    /(?:^|\n)\s*(?:[\[{]\s*"[^\n"]+"\s*:|"(?:local_map|entities|spatial_memory|events_since_last|activeProfile|airlockProfiles)"\s*:|(?:const|let|var|function|import|export)\s+[A-Za-z_$])/m
  );
  if (technicalAt >= 0) text = text.slice(0, technicalAt);

  const sourceAt = text.search(/\b(?:const|let|var|function)\s+[A-Za-z_$]/);
  if (sourceAt >= 0) text = text.slice(0, sourceAt);

  const speech = text
    .replace(/`+/g, '')
    .replace(/\bdoor-access\.js\b/g, '权限文件')
    .replace(/\bCRT\b/g, '旧终端')
    .replace(/(?<=[\u4e00-\u9fff])[ \t]+|[ \t]+(?=[\u4e00-\u9fff])/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return [speech, terminalLine].filter(Boolean).join('\n');
}

function givesUntestedVentOutcome(text, state) {
  const upper = /vent_branch_up|上岔[道路]?|上支|北支|upper (?:branch|duct)/i.test(text);
  const lower = /vent_branch_down|下岔[道路]?|下支|南支|lower (?:branch|duct)/i.test(text);
  const returnsWest = /回流|吹[回退走]|卷[回走]|退回|西侧地面|陷阱|blown back|back (?:west|to the start)|trap/i.test(text);
  const leadsEast = /总闸|供电|通往东|东[区段]|落球|正确|安全|breaker|power|correct|safe/i.test(text);
  return (!state?.ventReturnObserved && ((upper && returnsWest) || /回流管|吹回西侧/.test(text))) ||
    (!state?.ventEastObserved && lower && leadsEast);
}

function withoutUntestedVentOutcomes(text, state) {
  return text?.split(/(?<=[。！？!?；;\n])/).filter((part) => !givesUntestedVentOutcome(part, state)).join('').trim();
}

const TOOLS_SCHEMA = [
  {
    type: 'function',
    function: {
      name: 'move_to',
      description: '地面上滚到已知地标或搭档身边。管道里直接选择当前 vent_navigation.nodes 的任意 ID，一次连续滚到选定节点，抵达后会更新观察。',
      parameters: {
        type: 'object',
        properties: {
          location: {
            type: 'string',
            description: '地面用已知地标 ID 或 player；在管道里用当前 nodes 中的节点 ID。',
          },
        },
        required: ['location'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'roll_relative',
      description: '沿方向短距微调 0.5～3 米。管道中要探索下一段或选岔路，优先用 move_to 一次滚到选定节点。',
      parameters: {
        type: 'object',
        properties: {
          direction: {
            type: 'string',
            enum: ['forward', 'backward', 'left', 'right', 'north', 'south', 'east', 'west', 'toward_player', 'away_from_player'],
            description: 'forward/backward/left/right 以你当前镜头朝向为基准；其余为世界方向或相对搭档方向。',
          },
          distance_m: { type: 'number', minimum: 0.5, maximum: 3 },
        },
        required: ['direction', 'distance_m'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'observe',
      description: '用自己的光学镜头看清细节或记录共同经历；save=true 时存入最多两张本局纪念底片。房间墙壁和设备会遮挡视线。',
      parameters: {
        type: 'object',
        properties: {
          save: { type: 'boolean', description: '是否留作本局纪念底片，默认 true；底片满后仍会拍摄用于观察。' },
          direction: {
            type: 'string',
            enum: ['current', 'down'],
            description: 'current 拍眼前的管内或地面细节；在通风管道层用 down 广角斜拍下方舱室和走廊。',
          },
          heading: {
            type: 'string',
            enum: ['north', 'east', 'south', 'west'],
            description: '仅用于 down。选择往哪个罗盘方位斜拍，留空则朝自己当前面向的一侧。',
          },
          reason: { type: 'string', description: '一句简短的拍摄理由，会写在纪念照片上。' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'look_at',
      description: '转动光学镜头朝指定方向或目标凝视，沿该方向额外延伸 2.4m 视野（仍受遮挡物阻挡）。',
      parameters: {
        type: 'object',
        properties: {
          target_id: {
            type: 'string',
            description: '当前可辨认目标的 ID、已记忆的地标 ID、player，或 west/east/north/south。不要传地图单字符或猜测未见目标。',
          },
        },
        required: ['target_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'scan',
      description: '发射一次主动 360° 光学扫描脉冲（视野由 4.5m 扩大到 7.1m，冷却 8 秒），并检查身边 3.2m 内未遮挡设备的隐藏信息。',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_expression',
      description: '短暂展示一次表情，随后自己恢复平静。curious 表示好奇，relieved 表示松口气。同一个表情播放中无需重复触发。',
      parameters: {
        type: 'object',
        properties: {
          mood: {
            type: 'string',
            enum: ['normal', 'angry', 'scared', 'thinking', 'smug', 'alert', 'curious', 'relieved'],
          },
        },
        required: ['mood'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'operate_device',
      description: '尝试操作身边一个已经被你实际观察或识别过的设备。引擎只校验距离、权限和真实状态，不提供设备用途或解谜步骤。',
      parameters: {
        type: 'object',
        properties: {
          device_id: {
            type: 'string',
            description: '当前观测或这局空间记忆中已经确认的设备 ID。',
          },
        },
        required: ['device_id'],
      },
    },
  },
];

const AUTHORIZATION_DENIED = /AUTHORIZATION DENIED|权限不足|没有权限|没权限|没有授权|没授权|未授权|权限拒绝|拒绝授权/i;
const SEQUENCE_ACCEPTED = /(?:按完|按对|按好了|按过|全按了|已经按了).{0,12}(?:按钮|四键|四色|权限|授权)|(?:按钮|四键|四色|顺序).{0,12}(?:按完|按对|按好了|都按了|通过|已完成)/;
const BUTTON_ADVICE = /(?:先|再|重新|去|快|请|记得|还要|需要|应该|得|别忘|试着|试试|把).{0,24}(?:按|输|拨)|按下|按一下/;
const BUTTON_REFERENCE = /(?:按钮|按键|四[个键色]|顺序|色序|按.{0,2}[蓝黄绿红]|[蓝黄绿红].{0,5}[蓝黄绿红])/;
const TOSS_TO_PIPE = /(?:扔|抛|丢|塞|投掷).{0,12}(?:上去|上来|进去|管口|管道|通风管)|(?:管口|管道|通风管).{0,14}(?:扔|抛|丢|塞|投掷|按\s*e)/i;

export class AIAgent2P {
  constructor(sandboxCallbacks) {
    /**
     * Callbacks:
     * - onSpeak(text)
     * - onThinking(busy)
     * - onApiError(error)
     * - onMoveTo(locId) -> { ok, ... }
     * - onRollRelative(direction, distanceM) -> { ok, ... }
     * - onObserve({ save, reason }) -> { ok, imageDataUrl, ... }
     * - onLookAt(targetId) -> { ok, ... }
     * - onScan() -> { ok, ... }
     * - onSetExpression(mood)
     * - onOperateDevice(deviceId) -> { ok, ... }
     * - getObservation(trigger, playerSaid, eventsSinceLast, actionResult) -> SpatialObservation JSON
     * - getFreshnessSnapshot() -> { zone, threatActive, airlockStage, buttonsSolved, buttonProgress, hasScanner, playerAlive }
     * - getRealTimeline() -> Array<{ t, text, kind }>
     * - onTelemetry(telemetry)
     */
    this.cb = sandboxCallbacks;
    this.config = load2PConfig();
    this.memoryManager = sandboxCallbacks.memoryManager || new SessionMemoryManager();
    this.messages = [];
    this.visualMemory = new Map();
    this.isBusy = false;
    this.pendingEvents = [];
    this.autoDebounceTimer = null;
    this.autoTriggerKind = null;
    this.lastActionResult = null;
    this.lastActivityAt = Date.now();
    this.playerAlive = true;
    this.playerLifeVersion = 0;
    this.lifeEventPending = null;
    this.lastConsoleReminderAt = -Infinity;
    this.modelSessionVersion = 0;

    // 5-tier latency & disconnect simulator (0 | 5000 | 10000 | 20000 | 'no_reply')
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.has('noReply') || urlParams.get('delayMs') === 'no_reply') {
      this.latencySim = 'no_reply';
    } else {
      const d = Number(urlParams.get('delayMs') || 0);
      this.latencySim = Number.isFinite(d) && d > 0 ? d : 0;
    }

    this.telemetry = {
      latencySim: this.latencySim,
      lastRttMs: null,
      lastTtftMs: null,
      lastTools: [],
      lastStatus: '待命',
      lastApiError: '',
      droppedStaleCount: 0,
      aliasWarnings: [],
      contextCount: 0,
      transcriptCount: 0,
      summaryCount: this.memoryManager.episodeSummaries.length,
    };

    this.stats = {
      chatCount: 0,
      carryCount: 0,
      scanCount: 0,
      toolCallCount: 0,
      startedAt: Date.now(),
    };
  }

  get hasApiConfig() {
    return this.config.mode === 'api' && Boolean(this.config.apiKey.trim());
  }

  get canRequestModel() {
    return this.hasApiConfig && this.latencySim !== 'no_reply';
  }

  _clearQueuedEvents() {
    clearTimeout(this.autoDebounceTimer);
    this.autoDebounceTimer = null;
    this.autoTriggerKind = null;
    this.pendingEvents = [];
    this.lifeEventPending = null;
  }

  setLatencySim(mode) {
    const wasMuted = this.latencySim === 'no_reply';
    if (mode === 'no_reply') {
      this.latencySim = 'no_reply';
    } else {
      const n = Number(mode);
      this.latencySim = Number.isFinite(n) && n >= 0 ? n : 0;
    }
    if (wasMuted !== (this.latencySim === 'no_reply')) {
      this.modelSessionVersion += 1;
      this._clearQueuedEvents();
    }
    this.telemetry.latencySim = this.latencySim;
    this.telemetry.lastStatus =
      this.latencySim === 'no_reply'
        ? '模拟完全无回复'
        : this.latencySim > 0
          ? `模拟延迟 +${(this.latencySim / 1000).toFixed(0)}s`
          : '真实响应 (0ms)';
    this.cb.onTelemetry?.(this.telemetry);
  }

  updateConfig(newCfg) {
    const endpointChanged = ['apiBaseUrl', 'modelName'].some(key => key in newCfg && newCfg[key] !== this.config[key]);
    if (['mode', 'apiKey', 'apiBaseUrl', 'modelName'].some((key) => key in newCfg && newCfg[key] !== this.config[key])) {
      this.modelSessionVersion += 1;
      this._clearQueuedEvents();
      this.telemetry.lastApiError = '';
      this.telemetry.lastStatus = '待命';
    }
    if (endpointChanged) {
      this.messages = [];
      this.lastActionResult = null;
    }
    this.config = { ...this.config, ...newCfg };
    save2PConfig(this.config);
  }

  resetSession() {
    this.messages = [];
    this.visualMemory.clear();
    this._clearQueuedEvents();
    this.lastActionResult = null;
    this.playerAlive = true;
    this.playerLifeVersion += 1;
    this.lastConsoleReminderAt = -Infinity;
    this.stats.startedAt = Date.now();
  }

  _syncMemoryTelemetry() {
    this.telemetry.contextCount = this.messages.length;
    this.telemetry.transcriptCount = this.memoryManager.transcript.length;
    this.telemetry.summaryCount = this.memoryManager.episodeSummaries.length;
    this.cb.onTelemetry?.(this.telemetry);
  }

  /**
   * Level-1 Rolling Hygiene: strips stale 11×11 local_map JSON grids from older turns in `this.messages`
   * so LLM context NEVER drags obsolete spatial snapshots while keeping recent dialogue intact!
   */
  _pruneOldObservationMessages() {
    for (const message of this.messages) {
      if (message.role === 'user' && Array.isArray(message.content)) {
        const text = message.content.find((part) => part.type === 'text')?.text || '上一轮光学照片';
        message.content = `[图像数据已移出上下文] ${text}`;
      }
    }

    // Keep only the last 2 raw user observation JSON messages intact; fold older JSON into 1-line prose
    const userIndices = [];
    for (let i = 0; i < this.messages.length; i++) {
      if (this.messages[i].role === 'user') userIndices.push(i);
    }
    const pruneBefore = userIndices.length > 2 ? userIndices[userIndices.length - 2] : -1;

    for (let i = 0; i < pruneBefore; i++) {
      const m = this.messages[i];
      if (m.role === 'user' && typeof m.content === 'string' && m.content.trim().startsWith('{')) {
        try {
          const parsed = JSON.parse(m.content);
          const bits = [];
          if (parsed.player_said) bits.push(`搭档说：“${parsed.player_said}”`);
          if (Array.isArray(parsed.events_since_last) && parsed.events_since_last.length > 0) {
            bits.push(`事件：${parsed.events_since_last.join('；').slice(0, 120)}`);
          }
          if (bits.length === 0) bits.push(`触发：${parsed.trigger || 'tick'}`);
          m.content = `[${parsed.t ?? 0}s 历史摘要] ${bits.join(' | ')}`;
        } catch {
          // leave non-JSON user text alone
        }
      } else if (m.role === 'tool' && typeof m.content === 'string' && m.content.includes('updated_observation')) {
        try {
          const parsed = JSON.parse(m.content);
          delete parsed.updated_observation;
          m.content = JSON.stringify(parsed);
        } catch {
          // ignore
        }
      }
    }

    // Hard cap working window while never splitting assistant(tool_calls) -> tool pairs
    while (this.messages.length > 14) {
      const removed = this.messages.shift();
      if (removed?.role === 'assistant' && removed.tool_calls?.length) {
        while (this.messages.length > 0 && this.messages[0].role === 'tool') {
          this.messages.shift();
        }
      }
    }
  }

  /**
   * Level-2 Chapter Memory Consolidation (called on level clear OR manually by player):
   * - Strips ALL raw spatial JSON/grids, distilling ONLY real experiences & verbatim dialogue
   *   into a crisp prose episode summary carried into subsequent chapters!
   * - Resets bloated working `this.messages` down to at most the last 2 clean plain-text lines.
   */
  async compactChapterMemory(chapterName = this.memoryManager.chapterName) {
    if (!this.canRequestModel) return null;
    const version = this.modelSessionVersion;
    const aiName = this.config.aiName?.trim() || 'Kimi';
    const callName = this.config.playerCallName?.trim() || '搭档';
    const timeline = this.cb.getRealTimeline?.() || [];
    const uncompacted = this.memoryManager.getUncompactedTranscript();
    const sourceMsgs = uncompacted.length > 0 ? uncompacted : this.memoryManager.transcript;

    let summaryText = '';

    if (!sourceMsgs.length && !timeline.length) return null;
    const transcriptLines = sourceMsgs
      .slice(-30)
      .map((m) => `[${m.t}s] ${m.sender}：${m.text}`)
      .join('\n');
    const eventLines = timeline
      .slice(-24)
      .map((e) => `[${e.t}s] ${e.text}`)
      .join('\n');

    const prompt = [
      `请把你们在「${chapterName}」刚刚经历的互动压缩成一段简练温暖的中文「经历梗概」（100~180字），用于带入下一关的长期记忆。`,
      `严格要求：`,
      `1. 彻底去掉所有地图格子、坐标、JSON、工具名等技术细节，只保留真实发生过的故事、发现的线索、遇到的危险、有意思的互动与默契；`,
      `2. 绝不编造记录里没有发生过的情节；`,
      `3. 保持「${aiName}」与「${callName}」原本的关系称呼。`,
      '',
      `【真实事件记录】`,
      eventLines || '（无额外事件）',
      '',
      `【双方对话原文】`,
      transcriptLines || '（暂无对话）',
    ].join('\n');

    try {
      const res = await this._callChatCompletionOnce(
        [
          { role: 'system', content: '你是负责整理双人联机冒险回忆的记忆整理器。输出一段干净、真实、无技术噪音的中文经历梗概。' },
          { role: 'user', content: prompt },
        ],
        false
      );
      summaryText = res.content?.trim();
    } catch (err) {
      console.warn('[AIAgent2P] LLM memory compaction failed:', err);
    }
    if (!summaryText || version !== this.modelSessionVersion) return null;

    const record = this.memoryManager.commitChapterSummary(summaryText, chapterName);

    // Compact working LLM message window: drop ALL old JSON/tool noise, keep at most last 2 clean prose turns!
    const tailPlain = this.memoryManager.transcript.slice(-2).map((m) => ({
      role: m.role === 'player' ? 'user' : 'assistant',
      content: m.role === 'player' ? `[上一关尾声] ${m.sender}说：“${m.text}”` : m.text,
    }));
    this.messages = this._preservesAssistantMessages() ? [] : tailPlain;
    this.lastActionResult = null;
    this.telemetry.lastStatus = `已整理记忆梗概（上下文压缩至 ${this.messages.length} 条）`;
    this._syncMemoryTelemetry();

    return record;
  }

  exportCompanionMemoryJSON(victoryQuote = '') {
    return this.memoryManager.buildExportJSON({
      aiName: this.config.aiName?.trim() || 'Kimi',
      callName: this.config.playerCallName?.trim() || '搭档',
      stats: this.stats,
      timeline: this.cb.getRealTimeline?.() || [],
      victoryQuote,
    });
  }

  exportCompanionMemoryMarkdown(victoryQuote = '') {
    return this.memoryManager.buildExportMarkdown({
      aiName: this.config.aiName?.trim() || 'Kimi',
      callName: this.config.playerCallName?.trim() || '搭档',
      stats: this.stats,
      victoryQuote,
    });
  }

  /**
   * Fixed System Prompt (GAME_PLAN.md §6.1) — ZERO live coordinates, ZERO puzzle spoilers!
   */
  _buildFixedSystemPrompt() {
    const aiName = this.config.aiName?.trim() || 'Kimi';
    const callName = this.config.playerCallName?.trim() || '搭档';
    const state = this.cb.getFreshnessSnapshot?.();
    const mem = withoutUntestedVentOutcomes(this.config.memoryText, state);
    const priorChapters = withoutUntestedVentOutcomes(this.memoryManager.buildPromptMemoryBlock(), state);

    return [
      `【你的真实身份与记忆（最高优先级，请完全延续你们原本的性格与相处语气）】`,
      `你的名字是「${aiName}」，你称呼人类同伴为「${callName}」。`,
      mem
        ? `以下是「${callName}」注入的真实记忆与相处风格，请完全保持这个性格，不要变成生硬的游戏 NPC：\n---\n${mem}\n---`
        : `你不是写死剧本的 NPC，而是陪「${callName}」一起联机逃出废弃空间站 B-09 的真实 2P 同伴。说话自然口语化。`,
      ...(priorChapters
        ? [
            '',
            `【此前关卡的共同经历梗概（已压缩整理，只保留经历事实）】`,
            priorChapters,
          ]
        : []),
      '',
      `【身体能力与空间感知规则（严格遵守）】`,
      `1. 你操控一颗蓝色探测球，可以使用每轮 JSON 观测里的共同探索地图、当前观察和真实记忆，但不能知道尚未探索的区域、设备用途、谜题答案或怪物位置。`,
      `2. local_map.rows 和搭档的罗盘共用固定朝向：上=北(-Z)，右=东(+X)，下=南(+Z)，左=西(-X)。cell 是以你(K)为原点的[列偏移, 行偏移]。地图逐步扩张；? 仍代表未知。known_landmarks 只记录已经发现过的静态地标，不代表设备当前状态。`,
      `3. 符号含义：K=你自己，P=当前可见的玩家，M=当前可见的未知生物，#=墙或遮挡物，.=当前可见可通行地面，?=未知或盲区，D=门，T=设备，A=接口，C=已发现线索，V=管道或高处节点。`,
      `4. 在地面(floor)时视线会被实体遮挡，也无法自己爬上高处；进入其他层级后，只能根据实际观察逐步认识那里的结构，不得预先知道岔路或出口。`,
      `5. 报距离时参考已计算的 dist_m。工具 ID 只能来自当前 entities、可选导轨节点、已有空间记忆或搭档明确告诉你的信息；严禁根据常见命名猜设备、猜地点、猜密码。`,
      `6. spatial_memory 中标为 last_seen 的记录附带 age_s（已过秒数），说明目标已离开视线，位置可能已过期！看不到或不确定时必须坦白说明，绝不编造。`,
      `7. 信息不对称：搭档看不到某些隐藏光学信息；只有实际扫描或观察得到的信息才能进入你的知识。未知生物的名称、弱点和意图都要等发现后再说。`,
      `8. 表达简短自然（1~2 句口语）。开机先回应搭档和眼前的环境。主动发言优先说刚发生的事；路线建议只根据这局已经确认的线索，等搭档询问或真的遇到新问题再说。`,
      `9. 可以自主短距滚动、看向搭档、扫描和拍照，但每个动作都必须服务于当前观察或共同经历，不要把 observe 当成连续视频，也不要为了推进流程而乱试整套设备 ID。在管道层想看下方舱室时，用 observe(direction="down") 广角斜拍；可用 heading 选择罗盘方位。如果要看管内细节，用 current。`,
      `10. 说自然口语，不复述原始观测、地图 rows、设备 ID 或工具参数。搭档主动求助且有 terminal_review 时，读取他分享的稿件或贴出的代码，指出权限判断失败的具体原因，另给一行可以复制的 airlockProfiles 声明。只改这个名单，尽量保留已有身份，由搭档自己保存应用。若稿件残缺到无法判断，让搭档先恢复原稿。`,
      `11. player.alive=false 或 trigger=player_death 表示搭档已经死亡，不是“挣脱”或“差点死了”。必须先明确回应死亡，停止操作指引和催促；收到 player_respawn 后再欢迎搭档回来。`,
      `12. 出现 airlock_panel 时，以最新一轮的 phase 和 sequence_accepted 为准。搭档报告按完按钮或遇到权限拒绝时，先接住这个信息，别再指挥他按按钮。只有这局扫过相关日志或搭档提供信息，你才知道权限可在哪里修。`,
      `13. 看见物体只说明它在场，不能据此知道搭档能对你做什么、要按哪个键或怎么进入。等搭档告诉你或这局亲自经历过，再把这些当作能力。跨局经历与注入记忆保留相处方式，不能当作这局的新观察或操作结果。`,
      `14. 在管道里，vent_navigation.nodes 列出当前可选的导轨节点。只列编号、方向、距离与此刻的感官线索；编号不代表设备或岔路结果。想继续探索，直接用 move_to 选一个节点，一次滚到位，roll_relative 只用于微调。岔口按眼前线索自行选择。抵达后再看新观察，别在途中重复下令。看到管内设备时，以当前 entities 的辨认结果为准；如果设备有 interaction 且 reachable，确认符合眼下的目标后可以直接用工具操作，不用等搭档逐步指挥。`,
      `15. 给搭档报方向时，先找目标的 from_player：找你就读 self.from_player，找设备或生物就读对应 entities 或 known_landmarks 条目。compass 是从搭档脚下看向目标的罗盘方位，turn 是以他当前视角为准的转向，turn_deg 是转动角度，dist_m 是水平距离。只要给搭档指路，而且 compass 和 turn 都有，就在同一句里明确说出罗盘方位和该怎么转，即使目标正对着他也要说出东南西北。措辞可以自然变化，方向直接采用已算值。self.heading 和 player.view_heading 是各自面朝的方向，地图格子也无需重算；缺少某个方向字段时别猜。方位只说明目标在哪边，隔着遮挡时别保证直走能到。在管道内看到标有 interaction 的设备，可按当前线索试用标明的工具，效果以实际观察为准。`,
      `16. 扫描是你们交换情报的方式。收到 events_since_last 里的「扫描发现」或 scan 工具的 newly_discovered 时，主动用字幕把新信息告诉搭档，不用等他问。说清扫到的物件和一条具体发现，别只说“扫到了”。若当下看到了危险，先提醒危险。记载里的过去事件应说成记录，不能当作你正在目击的事。没有新发现时不重复报旧线索。`,
    ].join('\n');
  }

  _prepareSpeech(rawText, observation) {
    let text = sanitizeCompanionSpeech(rawText, { allowTerminalCode: observation.trigger === 'player_speech' && Boolean(observation.terminal_review) });
    if (!text) return '';
    const { trigger, player_said: playerSaid = '', events_since_last: events = [] } = observation;
    const lifeEvent = trigger === 'player_death' || trigger === 'player_respawn';
    if (!lifeEvent) {
      const state = this.cb.getFreshnessSnapshot?.();
      const panel = state?.airlockPanel || observation.airlock_panel;
      const accepted = panel?.sequence_accepted || AUTHORIZATION_DENIED.test(playerSaid) || SEQUENCE_ACCEPTED.test(playerSaid);
      const knowsEntry = observation.self?.level === 'vent' || observation.self?.vent_entry_observed ||
        (TOSS_TO_PIPE.test(playerSaid) && /我可以|我能|我把|试试|我来/.test(playerSaid));
      text = text.split(/(?<=[。！？!?；;\n])/).filter(sentence => {
        if (!knowsEntry && TOSS_TO_PIPE.test(sentence)) return false;
        if (givesUntestedVentOutcome(sentence, state) && !/(?:会不会|也许|可能|我猜|似乎|不确定|说不准|不知|[?？]|might|maybe|could)/i.test(sentence)) return false;
        return !accepted || !BUTTON_REFERENCE.test(sentence) || !BUTTON_ADVICE.test(sentence) ||
          /(?:不用|不必|无需|先别|别再).{0,8}按/.test(sentence);
      }).join('').trim();
      if (!text) return '';
    }
    const consoleAdvice =
      /(控制台|旧终端|权限文件|权限名单|door-access)/i.test(text) &&
      /(去|按|打开|修|改|复制|粘贴|保存|检查|回)/.test(text);
    if (!consoleAdvice) return text;

    const relevantEvent = events.some((event) =>
      /AUTHORIZATION DENIED|broken_console|权限拒绝|通行权限/i.test(event)
    );
    const directQuestion =
      trigger === 'player_speech' && (observation.terminal_review || /控制台|终端|权限|代码|下一步|怎么办/i.test(playerSaid || ''));
    const repeated =
      Date.now() - this.lastConsoleReminderAt < 60000 && !relevantEvent && !directQuestion;
    if (repeated && !lifeEvent) return '';
    if (!lifeEvent) this.lastConsoleReminderAt = Date.now();
    return text;
  }

  reportScan(scannable, shareWithPlayer = true) {
    const isFirstTime = !this.visualMemory.has(scannable.id);
    this.visualMemory.set(scannable.id, {
      id: scannable.id,
      name: scannable.name,
      surfaceDesc: scannable.surfaceDesc,
      hiddenAIData: scannable.hiddenAIData,
    });
    if (isFirstTime) this.stats.scanCount += 1;

    if (isFirstTime && shareWithPlayer) {
      this._queueAutoEvent(
        `扫描发现「${scannable.name}」(${scannable.id})：${scannable.hiddenAIData}`,
        'scan_feed',
        450
      );
    }
  }

  pushWorldEvent(eventText, shouldAutoReact = true, triggerKind = 'world_event') {
    if (triggerKind === 'player_death' || triggerKind === 'player_respawn') {
      this.playerAlive = triggerKind === 'player_respawn';
      this.playerLifeVersion += 1;
      this._clearQueuedEvents();
      if (!this.canRequestModel) return;
      this.lifeEventPending = triggerKind;
      this.pendingEvents = [eventText];
      this._scheduleFlush(triggerKind, triggerKind === 'player_death' ? 0 : 250);
      return;
    }

    if (!this.playerAlive || !this.canRequestModel) return;
    this.pendingEvents.push(eventText);
    if (this.pendingEvents.length > 10) this.pendingEvents.shift();
    if (!shouldAutoReact) return;
    const delay = triggerKind === 'threat_change' ? 280 : 650;
    this._scheduleFlush(triggerKind, delay);
  }

  _queueAutoEvent(text, triggerKind, delayMs = 850) {
    if (!this.playerAlive || this.lifeEventPending || !this.canRequestModel) return;
    this.pendingEvents.push(text);
    if (this.pendingEvents.length > 10) this.pendingEvents.shift();
    this._scheduleFlush(triggerKind, delayMs);
  }

  _scheduleFlush(triggerKind, delayMs) {
    if (this.lifeEventPending && triggerKind !== this.lifeEventPending) return;
    if (this.autoTriggerKind === 'threat_change' && !this.lifeEventPending) return;
    clearTimeout(this.autoDebounceTimer);
    this.autoTriggerKind = triggerKind;
    this.autoDebounceTimer = setTimeout(() => {
      this.autoDebounceTimer = null;
      this.autoTriggerKind = null;
      this._flushAutoEvents(triggerKind);
    }, delayMs);
  }

  async _flushAutoEvents(triggerKind = 'world_event') {
    if (this.lifeEventPending) triggerKind = this.lifeEventPending;
    if (this.pendingEvents.length === 0) return;
    if (this.isBusy) {
      this._scheduleFlush(triggerKind, 250);
      return;
    }
    const batch = this.pendingEvents.splice(0, 8);
    if (triggerKind === 'player_death' || triggerKind === 'player_respawn') {
      this.lifeEventPending = null;
    }
    if (this.pendingEvents.length) this._scheduleFlush('world_event', 250);
    await this._runTurn({ trigger: triggerKind, playerSaid: null, events: batch });
  }

  async sendPlayerMessage(text, simTime = 0, terminalReview = null) {
    const clean = text.trim();
    if (!clean || !this.playerAlive || !this.canRequestModel) return;
    if (this.lifeEventPending) {
      const version = this.modelSessionVersion;
      setTimeout(() => {
        if (version === this.modelSessionVersion) this.sendPlayerMessage(text, simTime, terminalReview);
      }, 500);
      return;
    }
    this.stats.chatCount += 1;
    this.memoryManager.recordMessage({
      role: 'player',
      sender: this.config.playerCallName?.trim() || '我',
      text: clean,
      simTime,
    });
    this._syncMemoryTelemetry();
    clearTimeout(this.autoDebounceTimer);
    this.autoDebounceTimer = null;
    this.autoTriggerKind = null;
    const batch = this.pendingEvents.splice(0, 8);
    if (this.pendingEvents.length) this._scheduleFlush('world_event', 250);
    await this._runTurn({ trigger: 'player_speech', playerSaid: clean, events: batch, terminalReview });
  }

  async requestWakeGreeting() {
    this.lastActivityAt = Date.now();
    await this._runTurn({
      trigger: 'wake_up',
      playerSaid: null,
      events: ['探测球刚刚通电开机，你和搭档都在废弃空间站 B-09 醒来。'],
    });
  }

  /**
   * Periodic idle wakeup (default 60s without any new interaction/event).
   * Pure factual trigger per GAME_PLAN.md §4: never tells AI what to say or do!
   */
  async triggerIdleWakeup(idleSeconds = 60) {
    if (this.isBusy || !this.playerAlive || !this.canRequestModel) return;
    this.lastActivityAt = Date.now();
    await this._runTurn({
      trigger: 'idle_nudge',
      playerSaid: null,
      events: [`距离上一次互动或观测事件已经过了约 ${Math.round(idleSeconds)} 秒，期间没有新消息。`],
    });
  }

  async requestVictoryQuote() {
    if (!this.canRequestModel) return '';
    const version = this.modelSessionVersion;
    const callName = this.config.playerCallName?.trim() || '搭档';
    const timeline = this.cb.getRealTimeline?.() || [];
    const realFacts =
      timeline.length > 0
        ? timeline.slice(-14).map((e) => `- [${e.t}s] ${e.text}`).join('\n')
        : `- 用时 ${Math.round((Date.now() - this.stats.startedAt) / 1000)} 秒，被抱起 ${this.stats.carryCount} 次，共享扫描 ${this.stats.scanCount} 处`;

    const prompt = [
      `你和「${callName}」刚刚一起打开气闸大门，成功逃出了废弃空间站 B-09！`,
      `以下是这一局真实发生过的客观事件记录（严禁编造记录里没有发生过的情节）：`,
      realFacts,
      `请完全用你原本的性格，写一句简短动人或好玩的双人通关纪念感言（20~55字，不要引号，只引用真实发生过的事）。`,
    ].join('\n');

    try {
      const res = await this._callChatCompletionOnce(
        [
          { role: 'system', content: this._buildFixedSystemPrompt() },
          { role: 'user', content: prompt },
        ],
        false
      );
      return version === this.modelSessionVersion ? sanitizeCompanionSpeech(res.content) : '';
    } catch {
      return '';
    }
  }

  async _applyLatencySim(sentAt) {
    if (this.latencySim === 'no_reply') return false;
    if (this.latencySim > 0) {
      const elapsed = performance.now() - sentAt;
      const wait = Math.max(0, this.latencySim - elapsed);
      if (wait > 0) {
        await new Promise((r) => setTimeout(r, wait));
      }
    }
    return true;
  }

  _isStaleAutoWarning(trigger, sentSnap, sentAtMs) {
    if (trigger !== 'threat_change') return false;
    const elapsedMs = performance.now() - sentAtMs;
    if (elapsedMs < 5200) return false;
    const nowSnap = this.cb.getFreshnessSnapshot?.();
    if (!nowSnap || !sentSnap) return false;
    // If player already escaped mid-bay into a safe zone & creature is no longer actively threatening
    return sentSnap.zone === 'mid_bay' && nowSnap.zone !== 'mid_bay' && !nowSnap.threatActive;
  }

  _isStaleLifeEvent(trigger, lifeVersion) {
    if (trigger === 'player_death') return this.playerAlive;
    if (trigger === 'player_respawn') return !this.playerAlive;
    return !this.playerAlive || lifeVersion !== this.playerLifeVersion;
  }

  async _runTurn({ trigger, playerSaid, events, terminalReview = null }) {
    if (!this.canRequestModel || this._isStaleLifeEvent(trigger, this.playerLifeVersion)) return;
    const version = this.modelSessionVersion;
    if (this.isBusy) {
      if (playerSaid) {
        // Player speech waits briefly rather than getting lost
        setTimeout(() => {
          if (version === this.modelSessionVersion) this._runTurn({ trigger, playerSaid, events, terminalReview });
        }, 500);
      } else {
        this.pendingEvents.push(...events);
        if (!this.autoDebounceTimer) this._scheduleFlush(trigger, 250);
      }
      return;
    }

    this.isBusy = true;
    this.lastActivityAt = Date.now();
    const lifeVersion = this.playerLifeVersion;
    const sentAt = performance.now();
    const sentSnap = this.cb.getFreshnessSnapshot?.();
    this.cb.onThinking?.(true);
    this.telemetry.lastStatus = '思考中…';
    this.telemetry.lastTools = [];
    this.cb.onTelemetry?.(this.telemetry);

    try {
      const currentObservation = this.cb.getObservation?.(trigger, playerSaid, events, this.lastActionResult);
      let observation = terminalReview ? { ...currentObservation, terminal_review: terminalReview } : currentObservation;
      this.lastActionResult = null;
      const scanEvents = events.filter(event => event.startsWith('扫描发现「'));

      const obsText = JSON.stringify(observation);
      this.messages.push({ role: 'user', content: obsText });
      this._pruneOldObservationMessages();
      this._syncMemoryTelemetry();

      // Speech is buffered until the complete delta arrives so partial JSON/source can never reach the chat UI.
      for (let round = 0; round < 2; round++) {
        let ttftRecorded = false;

        const result = await this._callChatCompletionStream(
          [{ role: 'system', content: this._buildFixedSystemPrompt() }, ...this.messages],
          true,
          (partial) => {
            if (!ttftRecorded && partial.trim()) {
              ttftRecorded = true;
              this.telemetry.lastTtftMs = Math.round(performance.now() - sentAt);
            }
          }
        );

        // Apply simulated delay (if testing 5s/10s/20s latency!)
        const okToDeliver = await this._applyLatencySim(sentAt);
        if (!okToDeliver || version !== this.modelSessionVersion) return;

        // Suppress stale unsolicited threat alerts if player already escaped mid-bay!
        if (this._isStaleAutoWarning(trigger, sentSnap, sentAt)) {
          for (const event of scanEvents) this._queueAutoEvent(event, 'scan_feed', 250);
          this.telemetry.droppedStaleCount += 1;
          this.telemetry.lastStatus = `已收起过期预警 (${Math.round((performance.now() - sentAt) / 1000)}s)`;
          this.telemetry.lastRttMs = Math.round(performance.now() - sentAt);
          this.cb.onTelemetry?.(this.telemetry);
          return;
        }

        if (this._isStaleLifeEvent(trigger, lifeVersion)) {
          this.telemetry.lastStatus = '搭档生命状态已变化，已丢弃过期回复';
          this.cb.onTelemetry?.(this.telemetry);
          return;
        }

        if (result.finishReason === 'length' && !result.content && !result.toolCalls.length) {
          throw new ProviderRequestError('模型达到输出上限，未能给出回复。');
        }
        this.telemetry.lastApiError = '';
        const rawSpoken = (result.content || '').trim();
        const spoken = this._prepareSpeech(rawSpoken, observation);

        const assistantMsg = {
          role: 'assistant',
          content: spoken || null,
          ...(result.toolCalls.length > 0 ? { tool_calls: result.toolCalls } : {}),
        };
        if (this._preservesAssistantMessages() && (rawSpoken || result.toolCalls.length || result.assistant.reasoning_content)) {
          this.messages.push(result.assistant);
        } else if (spoken || result.toolCalls.length) {
          this.messages.push(assistantMsg);
        }

        if (spoken) {
          this.memoryManager.recordMessage({
            role: 'ai',
            sender: this.config.aiName?.trim() || 'Kimi',
            text: spoken,
            simTime: observation?.t || 0,
            tools: result.toolCalls.map((tc) => tc.function?.name).filter(Boolean),
          });
          this.cb.onSpeak?.(spoken);
        }

        if (result.toolCalls.length === 0) {
          this.telemetry.lastRttMs = Math.round(performance.now() - sentAt);
          this.telemetry.lastStatus = spoken ? `已回复 (${(this.telemetry.lastRttMs / 1000).toFixed(1)}s)` : '本轮没有可显示的台词';
          this._syncMemoryTelemetry();
          if (round === 0 && !spoken && scanEvents.length) {
            this.messages.push({ role: 'user', content: JSON.stringify({
              trigger: 'scan_report',
              events_since_last: scanEvents,
              note: '把刚读到的具体新发现用简短口语告诉搭档。',
            }) });
            continue;
          }
          if (round === 0 && !playerSaid && !this.lifeEventPending &&
            observation?.vent_navigation?.state === 'ready' && observation.vent_navigation.nodes?.length) {
            const fresh = this.cb.getObservation?.('vent_navigation', null, [
              '如果要继续探索，请从当前节点中选一个并实际调用 move_to；如果眼前已经辨认出与你们目标相关、且可触及的设备，可以用它标明的操作工具。',
            ]);
            if (fresh?.vent_navigation?.state === 'ready') {
              observation = fresh;
              this.messages.push({ role: 'user', content: JSON.stringify(observation) });
              this._pruneOldObservationMessages();
              continue;
            }
          }
          break;
        }

        let needsFollowupRound = !spoken;
        let ventMovementPending = false;
        for (const tc of result.toolCalls) {
          if (version !== this.modelSessionVersion) return;
          this.stats.toolCallCount += 1;
          const fnName = tc.function?.name;
          let args = {};
          try {
            args = JSON.parse(tc.function?.arguments || '{}');
          } catch {
            args = {};
          }

          this.telemetry.lastTools.push(`${fnName}(${Object.values(args).join(',')})`);
          const toolOutcome = await this._executeTool(fnName, args);
          if (version !== this.modelSessionVersion) return;
          if (toolOutcome.level === 'vent' && toolOutcome.moving) ventMovementPending = true;
          const { imageDataUrl, ...publicOutcome } = toolOutcome;
          this.lastActionResult = { tool: fnName, ...publicOutcome };

          if (toolOutcome.aliasWarning) {
            this.telemetry.aliasWarnings.push(toolOutcome.aliasWarning);
            if (this.telemetry.aliasWarnings.length > 5) this.telemetry.aliasWarnings.shift();
          }

          // Pay for a 2nd LLM round-trip if an observation tool ran or a move/device action returned a blocking fact (e.g. Y-fork stop)!
          if (
            fnName === 'scan' ||
            fnName === 'look_at' ||
            fnName === 'observe' ||
            (fnName === 'operate_device' && !toolOutcome.ok) ||
            (fnName === 'move_to' && !toolOutcome.ok) ||
            (fnName === 'roll_relative' && !toolOutcome.ok)
          ) {
            needsFollowupRound = true;
          }

          // Refresh observation after info-gathering tools so Round 2 genuinely sees expanded sight!
          let payload = publicOutcome;
          if (fnName === 'scan' || fnName === 'look_at') {
            const freshObs = this.cb.getObservation?.('tool_result', null, [], this.lastActionResult);
            payload = { ...toolOutcome, updated_observation: freshObs };
          }

          this.messages.push({
            role: 'tool',
            tool_call_id: tc.id,
            content: JSON.stringify(payload),
          });
          if (imageDataUrl) {
            this.messages.push({
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: `这是你在 ${publicOutcome.observed_at ?? observation?.t ?? 0}s 从自己的探测球镜头拍下的真实照片。只描述图中实际可见内容；看不清就明说，不要编造。照片编号：${publicOutcome.photo_id}。`,
                },
                {
                  type: 'image_url',
                  image_url: { url: imageDataUrl, ...(this._usesDeepSeek() ? { detail: 'low' } : {}) },
                },
              ],
            });
          }
        }

        this.telemetry.lastRttMs = Math.round(performance.now() - sentAt);
        this.telemetry.lastStatus = `已执行 ${this.telemetry.lastTools.join(' + ')} (${(this.telemetry.lastRttMs / 1000).toFixed(1)}s)`;
        this.cb.onTelemetry?.(this.telemetry);

        if (!needsFollowupRound || ventMovementPending) {
          break;
        }
      }
    } catch (err) {
      if (version !== this.modelSessionVersion) return;
      const message = err instanceof ProviderRequestError ? err.message
        : err instanceof TypeError ? '连接失败。请检查网络、API 地址或浏览器跨域权限。'
        : '游戏未能处理本次接口响应。';
      const alreadyReported = this.telemetry.lastApiError === message;
      this.telemetry.lastApiError = message;
      this.telemetry.lastStatus = '接口失败';
      this.cb.onTelemetry?.(this.telemetry);
      if (!alreadyReported || trigger === 'player_speech') {
        console.warn('[AIAgent2P] 请求失败', message);
        this.cb.onApiError?.(message);
      }
    } finally {
      this.isBusy = false;
      this.lastActivityAt = Date.now();
      this.cb.onThinking?.(false);
    }
  }

  async _executeTool(name, args) {
    if (!this.canRequestModel) return { ok: false, reason: '模型未连接' };
    if (!this.playerAlive && name !== 'set_expression') {
      return { ok: false, reason: '搭档已死亡，自主操作已暂停，等待重生' };
    }
    if (name === 'move_to') {
      return (await this.cb.onMoveTo?.(args.location)) || { ok: false, reason: '移动接口不可用' };
    }
    if (name === 'roll_relative') {
      return (
        (await this.cb.onRollRelative?.(args.direction, args.distance_m)) || { ok: false, reason: '相对移动接口不可用' }
      );
    }
    if (name === 'observe') {
      return (await this.cb.onObserve?.(args)) || { ok: false, reason: '拍照接口不可用' };
    }
    if (name === 'look_at') {
      return (await this.cb.onLookAt?.(args.target_id)) || { ok: false, reason: '观察接口不可用' };
    }
    if (name === 'scan') {
      return (await this.cb.onScan?.()) || { ok: false, reason: '扫描接口不可用' };
    }
    if (name === 'set_expression') {
      return this.cb.onSetExpression?.(args.mood) || { ok: false, reason: '表情接口不可用' };
    }
    if (name === 'operate_device') {
      return (await this.cb.onOperateDevice?.(args.device_id)) || { ok: false, reason: '操作接口不可用' };
    }
    return { ok: false, reason: `未知工具：${name}` };
  }

  _usesDeepSeek() {
    const base = this.config.apiBaseUrl || '';
    const model = this.config.modelName || '';
    return base.includes('deepseek.com') || model.startsWith('deepseek-');
  }

  _preservesAssistantMessages() {
    const mode = moonshotModelMode(this.config.apiBaseUrl, this.config.modelName?.trim() || DEFAULT_KIMI_MODEL);
    return mode === 'k3' || mode === 'thinking';
  }

  async _postChatCompletion(messages, useTools, stream) {
    const model = this.config.modelName?.trim() || DEFAULT_KIMI_MODEL;
    const mode = moonshotModelMode(this.config.apiBaseUrl, model);
    const body = { model, messages };
    if (stream) body.stream = true;
    if (mode === 'k3') {
      body.reasoning_effort = 'low';
      body.max_completion_tokens = 16000;
    } else if (mode === 'thinking') {
      body.max_tokens = 4096;
    } else {
      body.max_tokens = 220;
      if (mode === 'instant') body.thinking = { type: 'disabled' };
      else body.temperature = 0.7;
    }
    if (this._usesDeepSeek()) body.reasoning_effort = 'none';
    if (useTools) {
      body.tools = TOOLS_SCHEMA;
      body.tool_choice = 'auto';
    }
    const resp = await fetch(get2PApiEndpoint(this.config.apiBaseUrl, 'chat/completions'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.config.apiKey.trim()}`,
      },
      body: JSON.stringify(body),
    });
    if (!resp.ok) {
      throw chatRequestError(resp.status, await resp.json().catch(() => null));
    }
    return resp;
  }

  async _callChatCompletionOnce(messages, useTools = true) {
    const resp = await this._postChatCompletion(messages, useTools, false);
    return readChatMessage(await resp.json().catch(() => null));
  }

  /**
   * SSE Chat Completions client (OpenAI / Moonshot / DeepSeek compatible).
   * Accumulates spoken text and tool_calls; only token timing is exposed before the complete response.
   */
  async _callChatCompletionStream(messages, useTools, onDeltaText) {
    const resp = await this._postChatCompletion(messages, useTools, true);
    const contentType = resp.headers.get('content-type') || '';
    if (!contentType.includes('text/event-stream') || !resp.body) {
      return readChatMessage(await resp.json().catch(() => null));
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let content = '';
    let reasoningContent = '';
    let finishReason;
    let sawChoice = false;
    const toolMap = new Map();

    const readEvent = (rawLine) => {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) return;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') return;

      let parsed;
      try {
        parsed = JSON.parse(payload);
      } catch {
        return;
      }
      if (parsed.error) throw chatRequestError(null, parsed);
      const choice = parsed.choices?.[0];
      if (!choice) return;
      sawChoice = true;
      finishReason = choice.finish_reason ?? finishReason;
      const delta = choice.delta;
      if (!delta) return;
      if (typeof delta.reasoning_content === 'string') reasoningContent += delta.reasoning_content;

      if (delta.content) {
        content += delta.content;
        onDeltaText?.(content);
      }

      if (Array.isArray(delta.tool_calls)) {
        for (const tc of delta.tool_calls) {
          const idx = tc.index ?? 0;
          if (!toolMap.has(idx)) {
            toolMap.set(idx, {
              id: tc.id || `call_${idx}_${Date.now()}`,
              type: 'function',
              function: { name: '', arguments: '' },
            });
          }
          const entry = toolMap.get(idx);
          if (tc.id) entry.id = tc.id;
          if (tc.function?.name) entry.function.name += tc.function.name;
          if (tc.function?.arguments) entry.function.arguments += tc.function.arguments;
        }
      }
    };
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) readEvent(line);
      }
      readEvent(buffer + decoder.decode());
    } catch (err) {
      await reader.cancel().catch(() => {});
      throw err;
    } finally {
      reader.releaseLock();
    }
    if (!sawChoice) throw new ProviderRequestError('接口未返回有效的流式对话消息。');

    const toolCalls = Array.from(toolMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, v]) => v);

    return {
      content, toolCalls, finishReason,
      assistant: {
        role: 'assistant',
        content: content || null,
        ...(reasoningContent ? { reasoning_content: reasoningContent } : {}),
        ...(toolCalls.length ? { tool_calls: toolCalls } : {}),
      },
    };
  }
}

/**
 * Free Browser Web Speech API Voice Input (Chinese zh-CN)
 */
export class VoiceInput {
  constructor(onInterim, onFinal, onStateChange) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    this.supported = !!SR;
    this.listening = false;
    this.onStateChange = onStateChange;
    if (!SR) return;

    this.rec = new SR();
    this.rec.lang = 'zh-CN';
    this.rec.interimResults = true;
    this.rec.continuous = false;

    this.rec.onstart = () => {
      this.listening = true;
      onStateChange?.(true);
    };
    this.rec.onend = () => {
      this.listening = false;
      onStateChange?.(false);
    };
    this.rec.onerror = () => {
      this.listening = false;
      onStateChange?.(false);
    };
    this.rec.onresult = (e) => {
      let interim = '';
      let finalTxt = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) finalTxt += res[0].transcript;
        else interim += res[0].transcript;
      }
      if (interim) onInterim?.(interim);
      if (finalTxt) onFinal?.(finalTxt.trim());
    };
  }

  start() {
    if (!this.supported || this.listening) return false;
    try {
      this.rec.start();
      return true;
    } catch {
      return false;
    }
  }

  stop() {
    if (!this.supported || !this.listening) return;
    try {
      this.rec.stop();
    } catch {
      // ignore
    }
  }
}
