/**
 * dsh-psyche-flow — 宿主入口。
 *
 * 给白名单聊天会话注入一段有 token 上限的动态状态块（人格 / 当前活动 /
 * 情绪分布 / 困倦感 / 淡忘记忆 / 分类日程 / cron 随机事件），并注册七个
   * 模型可调用的 OpenClaw 聚合工具：psyche_schedule / psyche_event /
   * psyche_config / psyche_report / psyche_state_reset，以及宿主聊天检索。
 *
 * 数据全部落在 $DSH_HOME/dsh-psyche-flow/（config.json / schedule.json /
 * sessions/<id>.json），写入由 lib/config.mjs 的 saveJson 原子完成。
 *
 * 纪律（CONTRACT §0/§6）：
 *   - provider（注入提供函数）永不 throw，白名单外返回 ''
 *   - 工具 when 同步、永不 throw；execute 永不 throw（catch 返回 {ok:false, summary}）
 *   - 事件监听器永不 throw
 *   - 所有路由经 route() 包装，畸形请求返回 400/500 JSON，绝不抛穿
 *   - 所有中文用户可见文案写成中文
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';

import {
  clamp,
  configFile,
  dataDir,
  defaultSessionState,
  loadConfig,
  loadJson,
  loadSchedule,
  loadSessionState,
  sanitizeConfig,
  sanitizeScheduleDoc,
  sanitizeSessionState,
  saveConfig,
  saveSchedule,
  saveSessionState,
  scheduleFile,
  sessionFile,
} from './lib/config.mjs';
import {
  applySchedule,
  currentActivity,
  formatItem,
  formatScheduleText,
  timeInZone,
  todayItems,
  upcoming,
  validateEntry,
} from './lib/schedule.mjs';
import {
  DEFAULT_EVENT_VALUES,
  expireEvents,
  parseCron,
  previewEvents,
  rollDailyEvents,
  sanitizeEvents,
  validateEventGroups,
} from './lib/events.mjs';
import {
  episodeBudget,
  extractMemories,
  forgetRatio,
  mergeCandidate,
  recall,
  recallEpisodes,
  sanitizeCandidate,
  trimMemories,
} from './lib/memory.mjs';
import { renderInjection } from './lib/budget.mjs';
import { expressionFor } from './lib/openclaw-relation.mjs';
import { advanceScientific, getScientificTrace, clearScientificTrace, verifyScientificTrace } from './lib/scientific.mjs';
import { extractOutputs } from './lib/output-adapters.mjs';
import { hostSignalInputs, partitionSignals, signalDose } from './lib/host-signals.mjs';
import { isPersonaInput, PERSONA_IDS } from './lib/persona.mjs';
import { characterPromptFor } from './lib/character-prompts.mjs';
import { AgentStateStore, createJsonFileBackend } from './lib/state-store.mjs';
import { createAgentDiagnostics } from './lib/diagnostics.mjs';
import { FLOW_OPEN_TAG, RunSnapshots, attachRequestPayload, requestContextOf, snapshotText } from './lib/request-injection.mjs';

export const name = 'psyche-flow';
// 所有直接访问的 ctx 服务都必须声明：Cordis 的 ctx 是代理对象，
// 未声明的服务访问会直接抛 "cannot get property X without inject"。
// sessions/sessionQuery/llm 在官方打包组合中恒存在，这里声明为必需。
export const inject = ['connection', 'systemPrompt', 'tools', 'sessions', 'sessionQuery', 'llm', 'workspaceRegistry'];

const BASE = '/api/local/dsh-psyche-flow';
/** provider 防重复写盘的最小间隔（毫秒）。 */
const PERSIST_MIN_INTERVAL_MS = 60_000;
/** 卸载插件时给后台状态写入的最大等待时间。 */
const SHUTDOWN_FLUSH_MS = 8_000;
/** 最近用户消息最多向前扫描的事件条数。 */
const SCAN_MAX_EVENTS = 40;
/** 日程工具单次调用最多处理的条目数。 */
const MAX_TOOL_ENTRIES = 50;
/** diagnostics 环形缓冲上限。 */
const MAX_TOOL_LOG = 50;
const MAX_ERROR_LOG = 50;
/** 自动提炼的转录文本上限（字）与安全超时。 */
const MAX_TRANSCRIPT_CHARS = 4000;
const EXTRACT_TIMEOUT_MS = 60_000;

/* ------------------------------------------------------------ 模块级缓存 */

// 模块级缓存（CONTRACT §6）：Map<sessionId, state>，惰性加载；
// config/schedule 内存持有，mount 时从磁盘（重新）加载。
const sessionCache = new Map();
let config = null;
let schedule = null;
let stateStore = null;
const runSnapshots = new RunSnapshots();
const agentDiagnostics = createAgentDiagnostics();
/**
 * 最近一次工具 `when` 条件见到的会话 id（供 toolLog 归属）。
 * 已知限制：多会话并发工具调用时可能串号，仅影响面板"工具写入记录"的会话列展示，
 * 不影响任何数据正确性（日程/事件为全局数据）。
 */
let toolSessionId = '';

/** mount 时保存 ctx（工具 execute 需要访问可选服务如 sessionQuery.searchEvents）。 */
let toolCtx = null;

/* ---------------------------------------------------------------- 诊断 */

const diagnostics = {
  lastInjection: Object.create(null),
  toolLog: [],
  errors: [],
};

function recordError(message) {
  try {
    diagnostics.errors.push({ at: Date.now(), message: typeof message === 'string' ? message : String(message) });
    while (diagnostics.errors.length > MAX_ERROR_LOG) diagnostics.errors.shift();
  } catch {
    // 诊断写入失败不影响主流程。
  }
}

function recordTool(sessionId, action, summary) {
  try {
    diagnostics.toolLog.push({ at: Date.now(), sessionId: sessionId || '', action, summary });
    while (diagnostics.toolLog.length > MAX_TOOL_LOG) diagnostics.toolLog.shift();
  } catch {
    // 同上。
  }
}

function publicDiagnostics() {
  try {
    return {
      lastInjection: { ...diagnostics.lastInjection },
      toolLog: diagnostics.toolLog.slice(),
      errors: diagnostics.errors.slice(),
      perAgent: agentDiagnostics.all(),
    };
  } catch {
    return { lastInjection: {}, toolLog: [], errors: [], perAgent: {} };
  }
}

/* --------------------------------------------------------------- 小工具 */

function log(message) {
  try {
    console.log(`[${name}] ${message}`);
  } catch {
    // 关闭的 stdout 绝不能打断插件。
  }
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

function route(handler) {
  return async (request) => {
    try {
      return await handler(request);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      recordError(`路由异常：${message}`);
      return json({ ok: false, code: 'internal', error: message }, 500);
    }
  };
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

function badRequest(code, error) {
  return json({ ok: false, code, error }, 400);
}

/** 读取 JSON 请求体；畸形/非对象一律返回 null（绝不 throw）。 */
async function readJsonBody(request) {
  try {
    const body = await request.json();
    return body !== null && typeof body === 'object' && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  }
}

/** 对象深合并 patch（数组与标量整体替换，嵌套对象递归；拒绝原型污染键）。 */
function deepMerge(base, patch) {
  const out = { ...base };
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) return out;
  for (const key of Object.keys(patch)) {
    if (key === '__proto__' || key === 'constructor') continue;
    const value = patch[key];
    const current = base[key];
    if (
      value !== null && typeof value === 'object' && !Array.isArray(value)
      && current !== null && typeof current === 'object' && !Array.isArray(current)
    ) {
      out[key] = deepMerge(current, value);
    } else {
      out[key] = value;
    }
  }
  return out;
}

function scheduleItems() {
  return schedule && Array.isArray(schedule.items) ? schedule.items : [];
}

/**
 * 合并日程视图（主/子日程）：主表（全局共享）+ 该会话子表（专属日程）。
 * 会话 id 为空或读取失败 → 回退主表。
 */
function mergedSchedule(sessionId) {
  const base = scheduleItems();
  try {
    if (typeof sessionId === 'string' && sessionId !== '') {
      const state = getSessionState(sessionId);
      const sub = Array.isArray(state.scheduleItems) ? state.scheduleItems : [];
      return [...base, ...sub];
    }
  } catch (error) {
    recordError(`合并日程失败：${errorMessage(error)}`);
  }
  return base;
}

/** 从消息 content 数组提取文本块拼接（type==='text'）。 */
function textOfContent(content) {
  try {
    if (!Array.isArray(content)) return '';
    let text = '';
    for (const block of content) {
      if (block && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string') {
        text += block.text;
      }
    }
    return text;
  } catch {
    return '';
  }
}

/**
 * 最近用户消息（CONTRACT §6.4 / 任务要求 9）：
 * 自 agent.session.seq-1 向前扫 ≤40 条，取第一条 type==='user/message'
 * 且 data.source.kind==='user' 的消息，拼接其文本块。
 */
function recentUserText(session) {
  try {
    if (!session || typeof session.seq !== 'number' || typeof session.eventAt !== 'function') return '';
    let scanned = 0;
    for (let seq = session.seq - 1; seq >= 0 && scanned < SCAN_MAX_EVENTS; seq--, scanned++) {
      const event = session.eventAt(seq);
      if (!event || typeof event !== 'object') continue;
      if (event.type !== 'user/message') continue;
      const source = event.data && typeof event.data === 'object' ? event.data.source : undefined;
      if (!source || typeof source !== 'object' || source.kind !== 'user') continue;
      return textOfContent(event.data.content);
    }
    return '';
  } catch {
    return '';
  }
}

/** 结构性变化签名。 */
function stateSignature(state) {
  try {
    return JSON.stringify([state.updatedAt, state.dayISO, typeof state.dayDraft === 'string' ? state.dayDraft.length : 0, state.lastCompressDayISO, Object.entries(state.eventLastMinute || {}).sort(), (state.activeEffects || []).map((effect) => effect.eventId), Object.keys(state.eventLastHit || {}).sort(), state.lastOutput]);
  } catch { return ''; }
}

/* ------------------------------------------------------------ 会话状态 */

function isSubagentSession(session) {
  try {
    if (!session || typeof session !== 'object') return false;
    const header = session.header && typeof session.header === 'object' ? session.header : null;
    if (header && header.origin === 'subagent') return true;
    const depth = header ? Number(header.delegationDepth) : NaN;
    return Number.isFinite(depth) && depth > 0;
  } catch { return false; }
}

function isWhitelisted(sessionId, session = null) {
  try {
    if (typeof sessionId !== 'string' || sessionId === '' || !config || config.enabled !== true) return false;
    if (config.allSessions === true || (Array.isArray(config.whitelist) && config.whitelist.includes(sessionId))) return true;
    if (config.trustHostSender !== true || !session || typeof session !== 'object') return false;
    const provenance = session.inputProvenance?.kind || session.provenance?.kind || session.header?.inputProvenance?.kind;
    const senderId = session.senderId || session.channelContext?.sender?.id || session.header?.senderId;
    return provenance === 'external_user' && typeof senderId === 'string' && senderId.trim() !== '';
  } catch { return false; }
}

function getSessionState(sessionId) {
  const cached = sessionCache.get(sessionId);
  if (cached) return cached;
  let state = loadSessionState(sessionId);
  if (!state || typeof state !== 'object') state = defaultSessionState(sessionId, config);
  if (state.personaEnabled === undefined) state.personaEnabled = config?.personaEnabled !== false;
  if (state.characterPromptEnabled === undefined) state.characterPromptEnabled = config?.characterPromptEnabled === true;
  if (state.personaSource !== 'character') state.personaSource = 'manual';
  if (state.personaEnabled !== true && state.characterPromptEnabled === true) {
    applyCharacterPromptPreference(state, false);
  }
  if (state.randomEvents === undefined && Array.isArray(config?.randomEvents)) state.randomEvents = config.randomEvents.map((event) => ({ ...event }));
  if (state.randomEventsEnabled === undefined) state.randomEventsEnabled = config?.randomEventsEnabled === true;
  sessionCache.set(sessionId, state);
  return state;
}

/** Queue a coalesced async write. The synchronous provider never blocks on disk. */
function persistSessionState(sessionId, state) {
  if (stateStore) {
    void stateStore.set(sessionId, state).catch((error) => recordError(`异步状态保存失败：${errorMessage(error)}`));
    return true;
  }
  return saveSessionState(sessionId, state);
}

async function flushSessionState(sessionId) {
  if (stateStore) await stateStore.flush(sessionId);
  return true;
}

function runContextFor(value, sessionId) {
  const context = value && typeof value === 'object' ? value : {};
  return {
    sessionId,
    sessionKey: context.sessionKey || context.agent?.session?.id || sessionId,
    runId: context.runId || context.requestId || context.agent?.runId || context.agent?.session?.runId || '',
  };
}

function framedInjection(text, cfg = config) {
  const budget = Number.isFinite(Number(cfg?.budgetChars)) ? Number(cfg.budgetChars) : 2400;
  return snapshotText(text, Math.max(200, budget));
}

/** Return the selected bundled character id, if the effective session config has one. */
function activeCharacterPersonaId(state) {
  const overrides = state && state.overrides && typeof state.overrides === 'object' ? state.overrides : {};
  const nested = overrides.core && typeof overrides.core === 'object' ? overrides.core : {};
  // An explicit personality vector or basic id must clear any stale personaId
  // left by an older session patch. Only fall back to the stored id when no
  // personality override exists.
  const personalityOverride = overrides.personality
    ?? overrides.persona
    ?? nested.personality
    ?? nested.persona;
  const candidate = personalityOverride !== undefined
    ? personalityOverride
    : (overrides.personaId ?? nested.personaId ?? config?.core?.personaId);
  return typeof candidate === 'string' ? candidate.trim() : '';
}

function validTimezone(value) {
  if (typeof value !== 'string' || value.trim() === '') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value.trim() });
    return true;
  } catch {
    return false;
  }
}

function mergeSessionConfigValue(baseValue, overrideValue) {
  const baseRecord = baseValue && typeof baseValue === 'object' && !Array.isArray(baseValue) ? baseValue : {};
  const overrideRecord = overrideValue && typeof overrideValue === 'object' && !Array.isArray(overrideValue) ? overrideValue : null;
  if (!overrideRecord) return overrideValue;
  const out = { ...baseRecord };
  for (const [key, value] of Object.entries(overrideRecord)) {
    const baseChild = out[key];
    const childRecord = value && typeof value === 'object' && !Array.isArray(value);
    out[key] = childRecord
      ? mergeSessionConfigValue(baseChild, value)
      : value;
  }
  return out;
}

/** Resolve safe session overrides once at the host boundary, like OpenClaw's
 * per-agent config resolver. Global-only controls remain global. */
function sessionConfigFor(state, baseConfig = config) {
  const base = baseConfig && typeof baseConfig === 'object' ? baseConfig : {};
  const overrides = state && state.overrides && typeof state.overrides === 'object' ? state.overrides : {};
  const nested = overrides.core && typeof overrides.core === 'object' && !Array.isArray(overrides.core)
    ? overrides.core : {};
  const core = { ...(base.core || {}) };
  for (const key of ['personality', 'dynamics', 'affect', 'sleep', 'friction']) {
    const override = overrides[key] !== undefined ? overrides[key] : nested[key];
    if (override !== undefined) core[key] = mergeSessionConfigValue(core[key], override);
  }
  const patch = { ...base, core };
  for (const key of ['timezone', 'age', 'voiceOutput', 'stickersOutput']) {
    if (overrides[key] !== undefined) patch[key] = overrides[key];
  }
  return sanitizeConfig(patch);
}

/** Keep the role prompt and the editable persona field as one deliberate source. */
function applyCharacterPromptPreference(state, enabled) {
  if (!state || typeof state !== 'object') return;
  if (enabled !== true) {
    state.characterPromptEnabled = false;
    if (state.personaSource === 'character') {
      state.persona = '';
      state.personaSource = 'manual';
    }
    return;
  }
  state.personaEnabled = true;
  state.characterPromptEnabled = true;
  const prompt = characterPromptFor(activeCharacterPersonaId(state));
  if (prompt !== '' && (state.personaSource === 'character' || typeof state.persona !== 'string' || state.persona.trim() === '')) {
    state.persona = prompt;
    state.personaSource = 'character';
  } else if (prompt === '' && state.personaSource === 'character') {
    state.persona = '';
    state.personaSource = 'manual';
  }
}

function advancedStateView(sessionId) {
  try {
    let state = getSessionState(sessionId);
    const sessionConfig = sessionConfigFor(state);
    const now = Date.now();
    const activity = currentActivity(mergedSchedule(sessionId), now, sessionConfig.timezone);
    advanceScientific(state, sessionConfig, [], now, activity.kind === 'item' ? activity.item : null, mergedSchedule(sessionId));
    const before = stateSignature(state);
    const rollView = { ...sessionConfig, randomEventsEnabled: state.randomEventsEnabled === true, randomEvents: Array.isArray(state.randomEvents) ? state.randomEvents : [] };
    const rolled = rollDailyEvents(state, rollView, now, sessionConfig.timezone);
    state = expireEvents(rolled, now);
    if (before !== stateSignature(state)) { sessionCache.set(sessionId, state); persistSessionState(sessionId, state); }
    return state;
  } catch (error) { recordError(`状态推进失败：${errorMessage(error)}`); return null; }
}

/* ---------------------------------------------------------------- 注入 */

/**
 * 系统提示上下文提供函数（CONTRACT §6）：整体 try/catch，
 * 白名单外返回 ''，内部用 renderInjection 组装并写 diagnostics.lastInjection。
 */
function provider(assembly) {
  try {
    const session = assembly && typeof assembly === 'object' && assembly.agent && typeof assembly.agent === 'object'
      ? assembly.agent.session
      : undefined;
    if (!session || typeof session.id !== 'string' || session.id === '') return '';
    // 子代理排除（P4b）：优先级最高，先于白名单。
    if (isSubagentSession(session)) return '';
    const sessionId = session.id;
    if (!isWhitelisted(sessionId, session)) {
      agentDiagnostics.noteRequest(sessionId, 'unmatched');
      return '';
    }

    const now = Date.now();
    let state = getSessionState(sessionId);
    const sessionConfig = sessionConfigFor(state);
    // 会话注入开关（/psyche off）：关闭时不注入（白名单仍保留）。
    if (state.injectionEnabled === false) return '';
    const persistedAt = Number.isFinite(state.updatedAt) ? state.updatedAt : now;

    // 1. 时间驱动推进。
    const activity = currentActivity(mergedSchedule(sessionId), now, sessionConfig.timezone);
    advanceScientific(state, sessionConfig, [], now, activity.kind === 'item' ? activity.item : null, mergedSchedule(sessionId));

    // 2. 情节记忆天切换（当日一次）：草稿压缩/丢弃 + 遗忘批压缩（llm 经模块级 toolCtx）。
    rotateEpisodicDay(toolCtx, sessionId, state, now, sessionConfig);

    // 3. 随机事件掷骰 + 效果过期 —— 命中/过期视为结构性变化；
    //    会话级设置：随机事件开关与列表来自会话状态（SESSION-SCOPED §2）。
    const before = stateSignature(state);
    const eventHitsBefore = { ...(state.eventLastHit || {}) };
    const rollView = {
      ...sessionConfig,
      randomEventsEnabled: state.randomEventsEnabled === true,
      randomEvents: Array.isArray(state.randomEvents) ? state.randomEvents : [],
    };
    state = rollDailyEvents(state, rollView, now, sessionConfig.timezone);
    state = expireEvents(state, now);
    // 将命中的 canonical eventDelta 转成一次 Bridge transition。
    const eventInputs = [];
    const eventRows = Array.isArray(state.randomEvents) ? state.randomEvents : [];
    for (const event of eventRows) {
      if (!event || typeof event.id !== 'string') continue;
      const hit = Number(state.eventLastHit?.[event.id]);
      const previousHit = Number(eventHitsBefore[event.id]);
      if (!Number.isFinite(hit) || hit <= previousHit) continue;
      const sleepDelta = Number(event.sleepinessDelta) || 0;
  if (sleepDelta !== 0) parts.push(`睡眠压力 ${sleepDelta > 0 ? '+' : ''}${sleepDelta}`);
  const deltas = event.emotionDelta && typeof event.emotionDelta === 'object' ? event.emotionDelta : {};
      if (Object.keys(deltas).length > 0) eventInputs.push({ kind: 'affectDelta', at: hit, deltas, source: 'cron' });
      if (Number(event.sleepinessDelta) !== 0) eventInputs.push({ kind: 'dose', at: hit, sleep: Number(event.sleepinessDelta) });
    }
    if (eventInputs.length > 0) advanceScientific(state, sessionConfig, eventInputs, now);
    const structural = before !== stateSignature(state);

    // 4. 最近用户消息（≤40 条向前扫描）。
    const userText = recentUserText(session);

    // 5. 记忆召回（debounce：仅当超过 recallDebounceMinutes 才更新 lastRecalledAt）。
    let recalled = [];
    if (sessionConfig.memory && sessionConfig.memory.enabled === true) {
      const debounceMinutes = clamp(Number(sessionConfig.memory.recallDebounceMinutes) || 30, 1, 1440);
      const due = !Number.isFinite(state.lastRecallAt) || now - state.lastRecallAt >= debounceMinutes * 60_000;
      const result = recall(state.memories, userText, now, sessionConfig.memory);
      recalled = result.picked;
      if (due) {
        state.memories = result.memories;
        state.lastRecallAt = now;
      }
    }

    // 6. 情节记忆召回（EPISODIC-MEMORY §4）：命中详情段 + 常驻段由 lib renderInjection 渲染。
    let recalledEpisodes = [];
    if (state.episodic && state.episodic.enabled === true && userText !== '') {
      try {
        const epiResult = recallEpisodes(state.episodes, userText, now, state.episodic);
        recalledEpisodes = Array.isArray(epiResult) ? epiResult : [];
      } catch (error) {
        recordError(`情节记忆召回失败：${errorMessage(error)}`);
      }
    }

    // 缓存永远保持最新（写盘按下面第 8 条规则，避免每步写盘）。
    sessionCache.set(sessionId, state);

    // 7. 组装注入块并记录诊断（MOOD-V2：心情行由 lib 内部按 emotions 渲染；
    //    PERSONA-HARDEN：人格段作为 parts 第一位传入，占预算 ≤50%；
    //    会话人格优先，未设置时回退全局 config.persona；情节记忆两段由 lib 渲染）。
    const rolePrompt = state.personaEnabled === true && state.characterPromptEnabled === true
      ? characterPromptFor(activeCharacterPersonaId(state))
      : '';
    const personaSource = (typeof state.persona === 'string' && state.persona.trim()) || sessionConfig.persona;
    const freePersona = state.personaEnabled === true && !(state.personaSource === 'character' && rolePrompt !== '')
      ? `${personaSource}${(() => { const rel = expressionFor(state.bridge?.activePartnerId && state.bridge?.relations ? state.bridge.relations[state.bridge.activePartnerId] : undefined); return rel ? `
关系提示：表达风格=${rel.style}，披露层级=${rel.disclosure}，包容表达=${rel.inclusive ? '可用' : '谨慎'}。` : ''; })()}`
      : '';
    // Character style is optional and presentation-only. It is placed before
    // the free-form persona so the render budget preserves its safety frame.
    const characterPersona = rolePrompt;
    const personaText = [characterPersona, freePersona].filter((value) => value !== '').join('\n\n');
    const injection = renderInjection(
      state,
      sessionConfig,
      mergedSchedule(sessionId),
      null,
      state.memories,
      now,
      sessionConfig.timezone,
      recalled,
      personaText,
      state.episodes,
      recalledEpisodes,
    );
    const framed = framedInjection(injection, sessionConfig);
    const requestContext = runContextFor(assembly, sessionId);
    runSnapshots.set(requestContext, { rules: FLOW_OPEN_TAG, snapshot: framed });
    agentDiagnostics.noteRequest(sessionId, 'attached');
    agentDiagnostics.noteInjection(sessionId, [...framed].length, sessionConfig.injectionMode, sessionConfig.budgetChars, now);
    diagnostics.lastInjection[sessionId] = {
      at: Date.now(), // 诊断时间戳使用真实时间（与 recordError/recordTool 一致）。
      chars: [...framed].length,
      mode: sessionConfig.injectionMode,
      recalledCount: recalled.length,
      episodeCount: recalledEpisodes.length,
      // 诊断默认不复制提示正文、记忆或事件文本。需要预览时由本地调试面板显式请求，
      // 避免 /diagnostics 成为跨会话的隐私旁路。
    };

    // 8. 防重复写盘（任务要求 10）：仅超过 60s 或发生结构性变化时落盘。
    if (structural || now - persistedAt > PERSIST_MIN_INTERVAL_MS) {
      persistSessionState(sessionId, state);
    }
    return framed;
  } catch (error) {
    log(`provider failed: ${errorMessage(error)}`);
    return '';
  }
}

/* ---------------------------------------------------------------- 工具 */

/** 生成日程变更的中文摘要（含条目明细与逐条错误）。 */
function buildScheduleSummary(action, cleaned, result, oldItems) {
  const verb = action === 'add' ? '已添加' : action === 'update' ? '已更新' : '已删除';
  const lines = [];
  if (action === 'remove') {
    lines.push(`${verb} ${result.changed} 条日程`);
    for (const entry of cleaned) {
      const found = oldItems.find((item) => item.id === entry.id);
      if (found) lines.push(formatItem(found));
    }
  } else {
    const labels = cleaned.map((entry) => {
      if (action === 'update') {
        const found = oldItems.find((item) => item.id === entry.id);
        return formatItem({ ...(found || {}), ...entry });
      }
      return formatItem(entry);
    });
    if (labels.length > 0) lines.push(`${verb}：${labels.join('；')}`);
    else lines.push(`${verb} ${result.changed} 条日程`);
  }
  for (const error of result.errors) lines.push(error);
  if (lines.length === 0) lines.push('没有发生任何变更');
  return lines.join('；');
}

const scheduleSetTool = {
  name: 'psyche_schedule_set',
  description: '添加、修改或删除日程（作息表）。所有条目必须使用唯一的 canonical kind 字段，不接受旧的 type 字段或别名。默认（scope=session）只改当前会话的专属日程，不影响其他会话；scope=global 会修改所有会话共享的全局主日程，仅在用户明确要求时使用。date 支持今天起未来一年内的任意日期，可一次批量添加多条；weekday 1-7 表示每周循环。kind 只能是 sleep、rest、work、exercise、meal、social、light、screen。sleep 表示睡眠恢复，rest 表示安静休息，work/exercise/screen 表示持续活动，meal/social/light 表示相应的节律线索。请先查询现有日程，再进行依赖已有 id 的更新或删除。',
  parameters: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['add', 'update', 'remove'], description: '操作类型' },
      scope: { type: 'string', enum: ['session', 'global'], description: 'session=写入当前会话专属日程（默认）；global=修改所有会话共享的主日程，仅当用户明确要求时使用' },
      entries: {
        type: 'array',
        description: '要处理的日程条目列表',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'update/remove 时必填' },
            title: { type: 'string', description: '事项名称，1-100字' },
            weekday: { type: 'integer', minimum: 1, maximum: 7, description: '星期，1=周一…7=周日，与 date 二选一' },
            date: { type: 'string', description: '日期 YYYY-MM-DD，与 weekday 二选一' },
            start: { type: 'string', description: '开始时间 HH:mm' },
            end: { type: 'string', description: '结束时间 HH:mm' },
            kind: { type: 'string', enum: ['sleep', 'rest', 'work', 'exercise', 'meal', 'social', 'light', 'screen'], description: '唯一日程类型。sleep=睡眠恢复，rest=安静休息，work/exercise/screen=持续活动，meal/social/light=节律线索。不要使用旧的 type 字段或别名。' },
            note: { type: 'string', description: '备注，可选' },
          },
          required: ['title', 'start', 'end', 'kind'],
        },
      },
    },
    required: ['action', 'entries'],
    additionalProperties: false,
  },
  output: {
    schema: {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        summary: { type: 'string' },
      },
      required: ['ok', 'summary'],
    },
    render: (_args, value) => [{ type: 'text', text: value.summary }],
  },
  async execute(args) {
    try {
      const action = args && typeof args === 'object' ? args.action : undefined;
      const rawEntries = args && typeof args === 'object' ? args.entries : undefined;
      if (action !== 'add' && action !== 'update' && action !== 'remove') {
        return { ok: false, summary: 'action 必须是 add、update 或 remove' };
      }
      if (!Array.isArray(rawEntries) || rawEntries.length === 0) {
        return { ok: false, summary: 'entries 必须是非空数组' };
      }
      if (rawEntries.length > MAX_TOOL_ENTRIES) {
        return { ok: false, summary: `一次最多处理 ${MAX_TOOL_ENTRIES} 条日程` };
      }
      const scope = args && typeof args === 'object' && args.scope === 'global' ? 'global' : 'session';
      const sessionConfig = scope === 'session' && toolSessionId !== ''
        ? sessionConfigFor(getSessionState(toolSessionId)) : config;
      const errors = [];
      const cleaned = [];
      for (const raw of rawEntries) {
        if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
          errors.push('条目必须是对象');
          continue;
        }
        if (action === 'remove') {
          if (typeof raw.id !== 'string' || raw.id === '') {
            errors.push('删除日程必须提供 id');
            continue;
          }
          cleaned.push({ id: raw.id });
          continue;
        }
        const result = validateEntry(raw, action === 'update', { now: Date.now(), timezone: sessionConfig.timezone });
        if (!result.ok) {
          errors.push(result.error || '条目无效');
          continue;
        }
        cleaned.push(result.entry);
      }
      if (errors.length > 0) return { ok: false, summary: errors.join('；') };
      if (cleaned.length === 0) return { ok: false, summary: '没有可处理的条目' };

      let summary;
      if (scope === 'global') {
        // 全局主日程（受控）：与调用会话无关，仅 when 白名单门控保证可见性。
        const oldItems = scheduleItems();
        const result = applySchedule(oldItems, action, cleaned);
        const next = { version: 1, items: result.items };
        if (!saveSchedule(next)) {
          return { ok: false, summary: '日程保存失败，请稍后再试' };
        }
        schedule = next; // 更新内存缓存
        summary = `已写入全局日程（所有会话共享，仅因用户明确要求执行）：${buildScheduleSummary(action, cleaned, result, oldItems)}`;
      } else {
        // 写入当前会话子表（主/子日程：默认只改自己的专属日程）。
        const sessionId = toolSessionId;
        if (sessionId === '') return { ok: false, summary: '无法确定当前会话，请稍后重试' };
        const state = getSessionState(sessionId);
        if (!Array.isArray(state.scheduleItems)) state.scheduleItems = [];
        const oldItems = state.scheduleItems;
        const result = applySchedule(oldItems, action, cleaned);
        state.scheduleItems = result.items;
        state.updatedAt = Date.now();
        if (!persistSessionState(sessionId, state)) {
          return { ok: false, summary: '日程保存失败，请稍后再试' };
        }
        sessionCache.set(sessionId, state);
        summary = `已写入本会话专属日程：${buildScheduleSummary(action, cleaned, result, oldItems)}`;
      }
      recordTool(toolSessionId, `schedule:${action}`, summary);
      return { ok: true, summary };
    } catch (error) {
      recordError(`psyche_schedule_set 执行失败：${errorMessage(error)}`);
      return { ok: false, summary: `操作失败：${errorMessage(error)}` };
    }
  },
};

const scheduleQueryTool = {
  name: 'psyche_schedule_query',
  description: '查询日程安排（作息表）。缺省返回合并视图（所有会话共享的主日程 + 本会话专属日程）；scope=session 只查本会话专属日程；scope=global 只查全局主日程。可以按今天、明天、本周或全部范围查看。',
  parameters: {
    type: 'object',
    properties: {
      range: { type: 'string', enum: ['today', 'tomorrow', 'week', 'all'], description: '查询范围，默认 week' },
      scope: { type: 'string', enum: ['session', 'global'], description: 'session=仅本会话专属日程；global=仅全局主日程；缺省=合并视图' },
    },
    additionalProperties: false,
  },
  output: {
    schema: {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        summary: { type: 'string' },
      },
      required: ['ok', 'summary'],
    },
    render: (_args, value) => [{ type: 'text', text: value.summary }],
  },
  async execute(args) {
    try {
      const range = args && typeof args === 'object' && ['today', 'tomorrow', 'week', 'all'].includes(args.range)
        ? args.range
        : 'week';
      const scope = args && typeof args === 'object' && ['session', 'global'].includes(args.scope) ? args.scope : 'merged';
      let items;
      let sessionState = null;
      if (scope === 'global') {
        items = scheduleItems();
      } else {
        const sessionId = toolSessionId;
        if (sessionId === '') return { ok: false, summary: '无法确定当前会话，请稍后重试' };
        sessionState = getSessionState(sessionId);
        items = scope === 'session'
          ? (Array.isArray(sessionState.scheduleItems) ? sessionState.scheduleItems : [])
          : mergedSchedule(sessionId);
      }
      const sessionConfig = scope === 'global' ? config : sessionConfigFor(sessionState || getSessionState(toolSessionId));
      let summary = formatScheduleText(items, range, Date.now(), sessionConfig.timezone);
      if (summary.trim() === '') summary = '当前没有任何日程安排。';
      return { ok: true, summary };
    } catch (error) {
      recordError(`psyche_schedule_query 执行失败：${errorMessage(error)}`);
      return { ok: false, summary: `查询失败：${errorMessage(error)}` };
    }
  },
};

/* ------------------------------------------------ 情节记忆（EPISODIC-MEMORY） */

/** 情节记忆配置默认值（会话级 state.episodic）。 */
const EPISODIC_DEFAULTS = {
  enabled: true,
  threshold: 800,
  maxDayChars: 2000,
  maxTotalChars: 4000,
  tauDays: 30,
  minRatio: 0.1,
};

/** 距今天数（非负整数；dayISO 非法回 0）。 */
function daysBetween(dayISO, todayISO) {
  try {
    const a = Date.parse(`${dayISO}T00:00:00`);
    const b = Date.parse(`${todayISO}T00:00:00`);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
    return Math.max(0, Math.round((b - a) / 86400e3));
  } catch {
    return 0;
  }
}

/** 天切换压缩（fire-and-forget）：草稿 ≥ threshold → 模型压缩成 episode；失败丢弃草稿记 errors。 */
function compressDayDraft(ctx, sessionId, draft, dayISO) {
  try {
    if (!ctx.llm) {
      recordError('情节记忆压缩未执行：llm 不可用');
      return;
    }
    const state = getSessionState(sessionId);
    const epi = state.episodic && typeof state.episodic === 'object' ? state.episodic : EPISODIC_DEFAULTS;
    const selection = pickModel(undefined, config.memory);
    const prompt = '你是对话记录的整理者。把下面这一段当天对话压缩成情节记忆，输出严格 JSON：'
      + '{"text":"摘要（≤' + epi.maxDayChars + '字）","detail":"详情（≤2000字，保留关键细节与原文片段）","keywords":["关键词1","关键词2"]}（关键词 ≤20 个）。';
    const messages = [
      { role: 'system', content: [{ type: 'text', text: prompt }] },
      { role: 'user', content: [{ type: 'text', text: draft }] },
    ];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);
    streamText(ctx.llm, selection, messages, controller.signal)
      .then((text) => {
        clearTimeout(timer);
        try {
          const cleaned = stripFences(typeof text === 'string' ? text : '');
          const start = cleaned.indexOf('{');
          const end = cleaned.lastIndexOf('}');
          if (start === -1 || end <= start) throw new Error('非 JSON');
          const obj = JSON.parse(cleaned.slice(start, end + 1));
          const fresh = getSessionState(sessionId);
          if (!Array.isArray(fresh.episodes)) fresh.episodes = [];
          const summary = typeof obj.text === 'string' ? [...obj.text].slice(0, epi.maxDayChars).join('') : '';
          if (summary.trim() === '') throw new Error('摘要为空');
          const detail = typeof obj.detail === 'string' ? [...obj.detail].slice(0, 4000).join('') : summary;
          const keywords = (Array.isArray(obj.keywords) ? obj.keywords : [])
            .filter((k) => typeof k === 'string' && k.trim() !== '')
            .map((k) => [...k.trim()].slice(0, 50).join(''))
            .slice(0, 20);
          const nowMs = Date.now();
          fresh.episodes.unshift({
            id: crypto.randomUUID(),
            dayISO,
            text: summary,
            detail,
            keywords,
            origChars: [...draft].length,
            createdAt: nowMs,
            updatedAt: nowMs,
            lastRecalledAt: 0,
          });
          if (fresh.episodes.length > 365) fresh.episodes = fresh.episodes.slice(0, 365);
          fresh.dayDraft = '';
          sessionCache.set(sessionId, fresh);
          persistSessionState(sessionId, fresh);
        } catch (error) {
          recordError(`情节记忆压缩解析失败（草稿已丢弃）：${errorMessage(error)}`);
        }
      })
      .catch((error) => {
        clearTimeout(timer);
        recordError(`情节记忆压缩失败（草稿已丢弃）：${errorMessage(error)}`);
      });
  } catch (error) {
    recordError(`情节记忆压缩失败：${errorMessage(error)}`);
  }
}

/** 遗忘批压缩（同日一次）：旧摘要超预算 1.2× 的条目一次模型调用批量重压缩；失败保持原文。 */
function maybeForgetCompress(ctx, sessionId, state, todayISO) {
  try {
    if (typeof state.lastCompressDayISO === 'string' && state.lastCompressDayISO === todayISO) return;
    const epi = state.episodic && typeof state.episodic === 'object' ? state.episodic : EPISODIC_DEFAULTS;
    state.lastCompressDayISO = todayISO;
    if (epi.enabled !== true || !ctx.llm) return;
    const episodes = Array.isArray(state.episodes) ? state.episodes : [];
    const batch = [];
    for (const episode of episodes) {
      const n = daysBetween(episode.dayISO, todayISO);
      const budget = episodeBudget(Number(episode.origChars) || epi.threshold, n, epi);
      if ([...String(episode.text ?? '')].length > budget * 1.2) batch.push({ episode, budget });
      if (batch.length >= 20) break;
    }
    if (batch.length === 0) return;
    const prompt = '你是记忆管理员。下列情节记忆随天数增长需要按目标字数压缩（信息粒度衰减，保留要点）。'
      + '输入为 JSON 数组 [{"id":"...","text":"旧摘要","target":目标字数}]，'
      + '输出严格 JSON 数组 [{"id":"...","text":"新摘要","detail":"更新后的详情（≤2000字）"}]，保持 id 一一对应。';
    const messages = [
      { role: 'system', content: [{ type: 'text', text: prompt }] },
      {
        role: 'user',
        content: [{
          type: 'text',
          text: JSON.stringify(batch.map(({ episode, budget }) => ({ id: episode.id, text: episode.text, target: budget }))),
        }],
      },
    ];
    const selection = pickModel(undefined, config.memory);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);
    streamText(ctx.llm, selection, messages, controller.signal)
      .then((text) => {
        clearTimeout(timer);
        try {
          const cleaned = stripFences(typeof text === 'string' ? text : '');
          const start = cleaned.indexOf('[');
          const end = cleaned.lastIndexOf(']');
          if (start === -1 || end <= start) throw new Error('非 JSON 数组');
          const rows = JSON.parse(cleaned.slice(start, end + 1));
          if (!Array.isArray(rows)) throw new Error('非数组');
          const fresh = getSessionState(sessionId);
          if (!Array.isArray(fresh.episodes)) return;
          const nowMs = Date.now();
          for (const row of rows) {
            if (!row || typeof row !== 'object' || typeof row.id !== 'string') continue;
            const index = fresh.episodes.findIndex((e) => e.id === row.id);
            if (index === -1) continue;
            const budget = episodeBudget(Number(fresh.episodes[index].origChars) || epi.threshold, daysBetween(fresh.episodes[index].dayISO, todayISO), epi);
            if (typeof row.text === 'string' && row.text.trim() !== '') {
              fresh.episodes[index].text = [...row.text].slice(0, Math.max(budget, 100)).join('');
            }
            if (typeof row.detail === 'string' && row.detail.trim() !== '') {
              fresh.episodes[index].detail = [...row.detail].slice(0, 4000).join('');
            }
            fresh.episodes[index].updatedAt = nowMs;
          }
          sessionCache.set(sessionId, fresh);
          persistSessionState(sessionId, fresh);
        } catch (error) {
          recordError(`遗忘批压缩解析失败（保持原文）：${errorMessage(error)}`);
        }
      })
      .catch((error) => {
        clearTimeout(timer);
        recordError(`遗忘批压缩失败（保持原文）：${errorMessage(error)}`);
      });
  } catch (error) {
    recordError(`遗忘批压缩失败：${errorMessage(error)}`);
  }
}

/** 天切换/遗忘压缩（provider 同步段）：草稿压缩/丢弃按天，遗忘批压缩按 lastCompressDayISO 日闸。 */
function rotateEpisodicDay(ctx, sessionId, state, now, sessionConfig = config) {
  try {
    const epi = state.episodic && typeof state.episodic === 'object' ? state.episodic : EPISODIC_DEFAULTS;
    const todayISO = timeInZone(now, sessionConfig.timezone).dateISO;
    const prevDayISO = typeof state.dayISO === 'string' && state.dayISO !== '' ? state.dayISO : '';
    if (prevDayISO !== todayISO) {
      const draft = typeof state.dayDraft === 'string' ? state.dayDraft : '';
      const draftDay = prevDayISO !== '' ? prevDayISO : todayISO;
      if (draft !== '') {
        if (epi.enabled === true && [...draft].length >= (Number(epi.threshold) || 800)) {
          compressDayDraft(ctx, sessionId, draft, draftDay);
        }
        // 不足阈值或关闭 → 丢弃草稿。
        state.dayDraft = '';
      }
      state.dayISO = todayISO;
    }
    // 遗忘批压缩：独立日闸（lastCompressDayISO ≠ 今天 → 当日最多一次），与天切换解耦。
    maybeForgetCompress(ctx, sessionId, state, todayISO);
  } catch (error) {
    recordError(`情节记忆天切换失败：${errorMessage(error)}`);
  }
}

/* ------------------------------------------------ 随机事件工具（CRON-EVENTS 补充） */

/** 校验单个事件条目（partial=update：id 必填、其余缺省保留）。 */
function validateEventEntry(raw, partial) {
  const problems = [];
  const result = {};
  const has = (key) => raw[key] !== undefined && raw[key] !== null;
  if (has('id')) {
    if (typeof raw.id !== 'string' || raw.id.trim() === '') problems.push('id 必须是非空字符串');
    else result.id = raw.id.trim();
  } else if (partial) problems.push('update 必须提供 id');
  if (has('name')) {
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (name === '') problems.push('name 不能为空');
    else if ([...name].length > 50) problems.push('name 不能超过 50 字');
    else result.name = name;
  } else if (!partial) problems.push('缺少 name');
  if (has('text')) {
    const text = typeof raw.text === 'string' ? raw.text.trim() : '';
    if ([...text].length > 200) problems.push('text 不能超过 200 字');
    else result.text = text;
  } else if (!partial) problems.push('缺少 text');
  if (has('cron')) {
    const cron = typeof raw.cron === 'string' ? raw.cron.trim() : '';
    if (cron === '' || parseCron(cron) === null) problems.push('cron 无效（字段序：分钟 小时 星期 日期 月份）');
    else result.cron = cron;
  } else if (!partial) problems.push('缺少 cron');
  if (has('probability')) {
    const p = Number(raw.probability);
    if (!Number.isFinite(p) || p < 0 || p > 1) problems.push('probability 必须在 0..1 之间');
    else result.probability = p;
  }
  if (has('cooldownDays')) {
    const v = Number(raw.cooldownDays);
    if (!Number.isFinite(v) || v < 0 || v > 30) problems.push('cooldownDays 必须在 0..30 之间');
    else result.cooldownDays = v;
  }
  if (has('durationMinutes')) {
    const v = Number(raw.durationMinutes);
    if (!Number.isFinite(v) || v < 1 || v > 1440) problems.push('durationMinutes 必须在 1..1440 之间');
    else result.durationMinutes = v;
  }
  if (has('sleepinessDelta')) {
    const v = Number(raw.sleepinessDelta);
    if (!Number.isFinite(v) || Math.abs(v) > 50) problems.push('sleepinessDelta 必须在 ±50 之间（正向=更困）');
    else result.sleepinessDelta = v;
  }
  if (has('emotionDelta')) {
    const deltas = raw.emotionDelta;
    if (deltas === null || typeof deltas !== 'object' || Array.isArray(deltas)) {
      problems.push('emotionDelta 必须是对象');
    } else {
      const clean = {};
      let bad = false;
      for (const [key, value] of Object.entries(deltas)) {
        const v = Number(value);
        if (!Number.isFinite(v) || Math.abs(v) > 0.5) { bad = true; break; }
        clean[key] = v;
      }
      if (bad) problems.push('emotionDelta 每值必须在 ±0.5 之间');
      else result.emotionDelta = clean;
    }
  }
  if (has('exclusiveGroup')) {
    const group = typeof raw.exclusiveGroup === 'string' ? raw.exclusiveGroup.trim() : '';
    if ([...group].length > 50) problems.push('exclusiveGroup 不能超过 50 字');
    else result.exclusiveGroup = group;
  }
  if (problems.length > 0) return { ok: false, error: problems.join('；') };
  return { ok: true, entry: result };
}

const EVENT_DEFAULTS = {
  name: '',
  text: '',
  cron: '0 9 * * *',
  probability: 0.5,
  cooldownDays: DEFAULT_EVENT_VALUES.cooldownDays,
  durationMinutes: DEFAULT_EVENT_VALUES.durationMinutes,
  sleepinessDelta: 0,
  emotionDelta: {},
  exclusiveGroup: '',
};

function describeEvent(event) {
  const probability = Math.round((Number(event.probability) || 0) * 100);
  const parts = [`「${event.name}」${event.cron} · 概率 ${probability}%`];
  if (event.exclusiveGroup) parts.push(`互斥组 ${event.exclusiveGroup}`);
  const sleepDelta = Number(event.sleepinessDelta) || 0;
  if (sleepDelta !== 0) parts.push(`睡眠压力 ${sleepDelta > 0 ? '+' : ''}${sleepDelta}`);
  const deltas = event.emotionDelta && typeof event.emotionDelta === 'object' ? event.emotionDelta : {};
  const deltaText = Object.entries(deltas)
    .filter(([, v]) => Number.isFinite(Number(v)) && Number(v) !== 0)
    .map(([key, v]) => `${({ joy: '愉悦', trust: '信任', fear: '恐惧', surprise: '惊讶', sadness: '悲伤', disgust: '厌恶', anger: '愤怒', anticipation: '期待' })[key] || key}${Number(v) > 0 ? '+' : ''}${Math.round(Number(v) * 100)}%`)
    .join('、');
  if (deltaText !== '') parts.push(`情绪 ${deltaText}`);
  return parts.join(' · ');
}

const eventSetTool = {
  name: 'psyche_event_set',
  description: '添加、修改或删除本会话的随机事件（定时心情事件）。cron 五个字段顺序为「分钟 小时 星期 日期 月份」（星期 1=周一…7=周日，各字段 AND 语义，星期与日期/月份只能设置一侧，支持 *、单值、逗号列表、范围与步进）；cron 决定何时掷骰，probability（0..1）决定该时刻是否发生，同一互斥组内各事件概率之和不能超过 1。',
  parameters: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['add', 'update', 'remove'], description: '操作类型' },
      entries: {
        type: 'array',
        description: '要处理的事件条目列表',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'update/remove 时必填' },
            name: { type: 'string', description: '事件名称，1-50字' },
            text: { type: 'string', description: '事件文案，≤200字' },
            cron: { type: 'string', description: '定时表达式，字段序：分钟 小时 星期 日期 月份，如 0 9 * * * 表示每天 9 点' },
            probability: { type: 'number', description: '匹配时刻的发生概率 0..1，默认 0.5' },
            cooldownDays: { type: 'number', description: '冷却天数 0..30，默认 0' },
            durationMinutes: { type: 'number', description: '生效时长（分钟）1..1440，默认 60' },
            sleepinessDelta: { type: 'number', description: 'Core 睡眠压力增量 ±50，正值更困' },
            emotionDelta: { type: 'object', description: 'canonical 八维情绪增量，每值 ±0.5，如 {"joy":0.1}' },
            exclusiveGroup: { type: 'string', description: '互斥组名（同组概率之和 ≤1），≤50字' },
          },
          required: ['name', 'text', 'cron'],
        },
      },
    },
    required: ['action', 'entries'],
    additionalProperties: false,
  },
  output: {
    schema: {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        summary: { type: 'string' },
      },
      required: ['ok', 'summary'],
    },
    render: (_args, value) => [{ type: 'text', text: value.summary }],
  },
  async execute(args) {
    try {
      const action = args && typeof args === 'object' ? args.action : undefined;
      const rawEntries = args && typeof args === 'object' ? args.entries : undefined;
      if (action !== 'add' && action !== 'update' && action !== 'remove') {
        return { ok: false, summary: 'action 必须是 add、update 或 remove' };
      }
      if (!Array.isArray(rawEntries) || rawEntries.length === 0) {
        return { ok: false, summary: 'entries 必须是非空数组' };
      }
      if (rawEntries.length > 50) {
        return { ok: false, summary: '一次最多处理 50 个事件' };
      }
      const problems = [];
      const cleaned = [];
      for (const raw of rawEntries) {
        if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
          problems.push('条目必须是对象');
          continue;
        }
        if (action === 'remove') {
          if (typeof raw.id !== 'string' || raw.id === '') {
            problems.push('删除事件必须提供 id');
            continue;
          }
          cleaned.push({ id: raw.id });
          continue;
        }
        const v = validateEventEntry(raw, action === 'update');
        if (!v.ok) {
          problems.push(v.error);
          continue;
        }
        cleaned.push(v.entry);
      }
      if (problems.length > 0) return { ok: false, summary: problems.join('；') };
      if (cleaned.length === 0) return { ok: false, summary: '没有可处理的条目' };

      // H2：会话级随机事件——写入当前会话状态，与日程工具同口径。
      const sessionId = toolSessionId;
      if (sessionId === '') return { ok: false, summary: '无法确定当前会话，请稍后重试' };
      const state = getSessionState(sessionId);
      const current = Array.isArray(state.randomEvents) ? state.randomEvents : [];
      let items = current.slice();
      const done = [];
      let removed = 0;
      for (const entry of cleaned) {
        if (action === 'add') {
          if (items.length >= 50) {
            problems.push('事件总数已达上限 50');
            continue;
          }
          const item = { ...EVENT_DEFAULTS, ...entry, id: crypto.randomUUID() };
          items.push(item);
          done.push(item);
        } else if (action === 'update') {
          const index = items.findIndex((item) => item && item.id === entry.id);
          if (index === -1) {
            problems.push(`找不到事件 ${entry.id}`);
            continue;
          }
          items[index] = { ...items[index], ...entry };
          done.push(items[index]);
        } else {
          const before = items.length;
          items = items.filter((item) => item && item.id !== entry.id);
          if (items.length === before) problems.push(`找不到事件 ${entry.id}`);
          else removed += 1;
        }
      }

      // 组和硬校验（CRON-EVENTS 补充）：超 1 整批拒绝，绝不部分写入。
      try {
        const group = validateEventGroups(items);
        if (group && group.ok === false) {
          return { ok: false, summary: group.error || '随机事件互斥组概率和超过 1' };
        }
      } catch (error) {
        recordError(`事件组校验失败：${errorMessage(error)}`);
      }

      state.randomEvents = items;
      state.updatedAt = Date.now();
      if (!persistSessionState(sessionId, state)) {
        return { ok: false, summary: '事件保存失败，请稍后再试' };
      }
      sessionCache.set(sessionId, state);

      const verb = action === 'add' ? '已添加' : action === 'update' ? '已更新' : '已删除';
      const lines = [];
      if (action === 'remove') {
        lines.push(`${verb} ${removed} 个事件`);
      } else if (done.length > 0) {
        lines.push(`${verb} ${done.length} 个事件：${done.map(describeEvent).join('；')}`);
      }
      for (const problem of problems) lines.push(problem);
      if (lines.length === 0) lines.push('没有发生任何变更');
      const summary = `已写入本会话随机事件：${lines.join('；')}`;
      recordTool(toolSessionId, `event:${action}`, summary);
      return { ok: true, summary };
    } catch (error) {
      recordError(`psyche_event_set 执行失败：${errorMessage(error)}`);
      return { ok: false, summary: `操作失败：${errorMessage(error)}` };
    }
  },
};

const eventQueryTool = {
  name: 'psyche_event_query',
  description: '查看本会话已配置的随机事件（定时心情事件）列表与随机事件开关状态。cron 字段序为「分钟 小时 星期 日期 月份」（星期与日期/月份只能设置一侧，各字段 AND 语义）；cron 决定何时掷骰，probability 决定该时刻是否发生。',
  parameters: {
    type: 'object',
    properties: {},
    additionalProperties: false,
  },
  output: {
    schema: {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        summary: { type: 'string' },
      },
      required: ['ok', 'summary'],
    },
    render: (_args, value) => [{ type: 'text', text: value.summary }],
  },
  async execute() {
    try {
      const sessionId = toolSessionId;
      if (sessionId === '') return { ok: false, summary: '无法确定当前会话，请稍后重试' };
      const state = getSessionState(sessionId);
      const events = Array.isArray(state.randomEvents) ? state.randomEvents : [];
      const lines = [`随机事件${state.randomEventsEnabled === true ? '已开启' : '已关闭'}，共 ${events.length} 个：`];
      for (const event of events) lines.push(`- ${describeEvent(event)}`);
      if (events.length === 0) lines.push('（暂无事件。）');
      return { ok: true, summary: lines.join('\n') };
    } catch (error) {
      recordError(`psyche_event_query 执行失败：${errorMessage(error)}`);
      return { ok: false, summary: `查询失败：${errorMessage(error)}` };
    }
  },
};

/* ------------------------------------------------ 配置工具（模型可调安全字段） */

/** psyche_config_set 允许修改的键（白名单/allSessions 不在内——只能面板管理）。 */
// Model-facing configuration is deliberately limited to safe presentation and
// input settings. Scientific constants stay in host/admin configuration so a
// model cannot tune the experiment to fit the current conversation.
const CONFIG_ALLOWED_KEYS = ['persona', 'personaEnabled', 'characterPromptEnabled', 'timezone', 'age', 'voiceOutput', 'stickersOutput', 'sleepChatGuard', 'randomEventsEnabled', 'randomEvents'];
const SESSION_SCOPED_CONFIG_KEYS = ['persona', 'personaEnabled', 'characterPromptEnabled', 'timezone', 'age', 'voiceOutput', 'stickersOutput', 'randomEventsEnabled', 'randomEvents'];

function validatePersonalityPatch(value, field = 'personality') {
  if (!isPersonaInput(value)) return `${field} 必须是有效的人格 ID 或完整 Big Five 向量`;
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const aliases = { openness: ['openness', 'O'], conscientiousness: ['conscientiousness', 'C'], extraversion: ['extraversion', 'E'], agreeableness: ['agreeableness', 'A'], neuroticism: ['neuroticism', 'N'] };
    for (const [dimension, keys] of Object.entries(aliases)) {
      const raw = keys.map((key) => value[key]).find((entry) => entry !== undefined);
      if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < -1 || raw > 1) return `${field}.${dimension} 必须是 -1 到 1 的有限数字`;
    }
  }
  return '';
}

function normalizeCanonicalConfigPatch(patch) {
  const out = { ...patch };
  const core = patch.core && typeof patch.core === 'object' && !Array.isArray(patch.core) ? { ...patch.core } : {};
  for (const key of ['personality', 'dynamics', 'affect', 'sleep', 'friction']) {
    if (Object.hasOwn(patch, key)) {
      core[key] = patch[key];
      delete out[key];
    }
  }
  if (Object.keys(core).length > 0) out.core = core;
  return out;
}

function validateSessionScopedPatch(patch) {
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'persona' && typeof value !== 'string') return 'persona 必须是字符串';
    if (['personaEnabled', 'characterPromptEnabled', 'voiceOutput', 'stickersOutput', 'randomEventsEnabled'].includes(key) && typeof value !== 'boolean') {
      return `${key} 必须是布尔值`;
    }
    if (key === 'timezone' && (typeof value !== 'string' || !validTimezone(value))) return 'timezone 必须是有效的 IANA 时区名称';
    if (key === 'age' && value !== null && (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 120)) {
      return 'age 必须是 1 到 120 的整数，或 null';
    }
    if (key === 'randomEvents' && (!Array.isArray(value) || value.length > 50)) return 'randomEvents 必须是最多 50 项的数组';
    if (!SESSION_SCOPED_CONFIG_KEYS.includes(key)) return `未知会话键：${key}`;
  }
  return '';
}

function applySessionScopedConfigPatch(state, patch) {
  const validationError = validateSessionScopedPatch(patch);
  if (validationError !== '') return validationError;
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'persona' && typeof value === 'string') {
      state.persona = [...value.trim()].slice(0, 2000).join('');
      state.personaSource = 'manual';
    }
    else if (key === 'personaEnabled' && typeof value === 'boolean') {
      state.personaEnabled = value;
      if (value !== true) applyCharacterPromptPreference(state, false);
    }
    else if (key === 'characterPromptEnabled' && typeof value === 'boolean') applyCharacterPromptPreference(state, value);
    else if (key === 'timezone') {
      if (typeof value !== 'string' || !validTimezone(value)) return 'timezone 必须是有效的 IANA 时区名称';
      if (!state.overrides || typeof state.overrides !== 'object') state.overrides = {};
      state.overrides.timezone = value.trim();
    }
    else if (key === 'randomEventsEnabled' && typeof value === 'boolean') state.randomEventsEnabled = value;
    else if (key === 'randomEvents' && Array.isArray(value)) state.randomEvents = sanitizeEvents(value);
    else if (['core', 'personality', 'dynamics', 'affect', 'sleep', 'friction', 'initialSleepiness', 'age', 'voiceOutput', 'stickersOutput'].includes(key)) {
      if (!state.overrides || typeof state.overrides !== 'object') state.overrides = {};
      if (key === 'core' && value && typeof value === 'object' && !Array.isArray(value)) state.overrides = { ...state.overrides, ...value };
      else state.overrides[key] = value;
    }
    else return `未知会话键：${key}`;
  }
  state.updatedAt = Date.now();
  return '';
}

const configSetTool = {
  name: 'psyche_config_set',
  description: '修改安全的表达与输入设置。可修改人格文本、人格注入开关、角色人格提示开关、时区、年龄先验、语音/表情能力、睡眠时段闲聊提示和随机事件开关。角色人格提示仅对内置角色 ID 生效，开启时会同步开启人格注入，并在人格为空时回填角色提示，关闭人格注入也会关闭角色提示。它是可关闭的风格参考，不改变事实、安全或工具规则。睡眠时段闲聊提示只在明确的 sleep 日程内生效，会写出计划醒来时间，要求暂不回复普通聊天，其他请求正常处理，需要时可以安排醒后回复。科学动力学、睡眠常数、摩擦常数、初始睡眠压力和记忆预算只能由宿主管理员设置。',
  parameters: {
    type: 'object',
    properties: {
      scope: {
        type: 'string',
        enum: ['session', 'template'],
        description: 'session=写入当前会话设置；template=写入全局模板',
      },
      patch: {
        type: 'object',
        description: '要修改的安全字段（persona/personaEnabled/characterPromptEnabled/timezone/age/voiceOutput/stickersOutput/sleepChatGuard/randomEvents*）；实验参数会被拒绝并在结果中提示',
      },
    },
    required: ['patch'],
    additionalProperties: false,
  },
  output: {
    schema: {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        summary: { type: 'string' },
      },
      required: ['ok', 'summary'],
    },
    render: (_args, value) => [{ type: 'text', text: value.summary }],
  },
  async execute(args) {
    try {
      const patch = args && typeof args === 'object' ? args.patch : undefined;
      if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
        return { ok: false, summary: 'patch 必须是对象' };
      }
      const scope = args && args.scope === 'template' ? 'template' : 'session';
      const filtered = {};
      const ignored = [];
      for (const key of Object.keys(patch)) {
        if (CONFIG_ALLOWED_KEYS.includes(key)) filtered[key] = patch[key];
        else ignored.push(key);
      }
      if (Object.keys(filtered).length === 0) {
        return { ok: false, summary: ignored.length > 0 ? `没有可修改的字段（未知键：${ignored.join('、')}）` : 'patch 不能为空' };
      }

      const personalityError = Object.hasOwn(filtered, 'personality')
        ? validatePersonalityPatch(filtered.personality)
        : (filtered.core && typeof filtered.core === 'object' && Object.hasOwn(filtered.core, 'personality')
          ? validatePersonalityPatch(filtered.core.personality, 'core.personality') : '');
      if (personalityError) return { ok: false, summary: personalityError };

      const sessionKeys = Object.keys(filtered).filter((key) => SESSION_SCOPED_CONFIG_KEYS.includes(key));
      const templateKeys = Object.keys(filtered).filter((key) => !SESSION_SCOPED_CONFIG_KEYS.includes(key));
      const parts = [];

      // Match OpenClaw's scope contract. A session/agent patch must never
      // silently mutate the global prompt switch. Global writes also cannot
      // change fields that are intentionally agent-local.
      if (scope === 'session' && templateKeys.length > 0) {
        return { ok: false, summary: `以下字段只能使用 scope=template：${templateKeys.join('、')}。本会话设置没有写入。` };
      }
      const agentOnlyTemplateKeys = new Set(['age', 'voiceOutput', 'stickersOutput']);
      const skippedGlobalKeys = scope === 'template'
        ? Object.keys(filtered).filter((key) => agentOnlyTemplateKeys.has(key))
        : [];
      const writableTemplateKeys = scope === 'template'
        ? Object.keys(filtered).filter((key) => !agentOnlyTemplateKeys.has(key))
        : templateKeys;

      // 会话级键：scope=session → 当前会话状态；scope=template → 全局模板。
      if (scope === 'session' && sessionKeys.length > 0) {
        const sessionId = toolSessionId;
        if (sessionId === '') {
          return { ok: false, summary: '无法确定当前会话，请稍后重试（scope=session 需要在本会话中调用）' };
        }
        const state = getSessionState(sessionId);
        const sessionPatch = {};
        for (const key of sessionKeys) sessionPatch[key] = filtered[key];
        const appliedError = applySessionScopedConfigPatch(state, sessionPatch);
        if (appliedError !== '') return { ok: false, summary: appliedError };
        sessionCache.set(sessionId, state);
        if (!persistSessionState(sessionId, state)) {
          return { ok: false, summary: '会话设置保存失败，请稍后再试' };
        }
        parts.push(`已写入本会话设置：${sessionKeys.join('、')}`);
      }

      // 全局键/模板：写 config。
      if (scope === 'template' && writableTemplateKeys.length > 0) {
        const templatePatch = {};
        for (const key of writableTemplateKeys) templatePatch[key] = filtered[key];
        const normalizedTemplatePatch = normalizeCanonicalConfigPatch(templatePatch);
        let next;
        try {
          next = sanitizeConfig(deepMerge(config, normalizedTemplatePatch));
        } catch (error) {
          return { ok: false, summary: `配置无效：${errorMessage(error)}` };
        }
        if (!saveConfig(next)) {
          return { ok: false, summary: '配置保存失败，请稍后再试' };
        }
        config = next;
        parts.push(`已写入全局模板：${writableTemplateKeys.join('、')}`);
      }
      if (skippedGlobalKeys.length > 0) parts.push(`以下字段仅适用于当前会话，未修改全局模板：${skippedGlobalKeys.join('、')}`);

      if (parts.length === 0) {
        return { ok: false, summary: '没有发生任何变更' };
      }
      const summary = `${parts.join('；')}${ignored.length > 0 ? `；已忽略未知键：${ignored.join('、')}` : ''}`;
      recordTool(toolSessionId, `config:set:${scope}`, summary);
      return { ok: true, summary };
    } catch (error) {
      recordError(`psyche_config_set 执行失败：${errorMessage(error)}`);
      return { ok: false, summary: `操作失败：${errorMessage(error)}` };
    }
  },
};

const configQueryTool = {
  name: 'psyche_config_query',
  description: '查看自己当前的心理状态设置摘要：人格开关与内容、canonical core 配置、随机事件开关与数量、记忆参数、测试模式、白名单状态等。',
  parameters: {
    type: 'object',
    properties: {},
    additionalProperties: false,
  },
  output: {
    schema: {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        summary: { type: 'string' },
      },
      required: ['ok', 'summary'],
    },
    render: (_args, value) => [{ type: 'text', text: value.summary }],
  },
  async execute() {
    try {
      const currentSession = toolSessionId !== '' ? getSessionState(toolSessionId) : null;
      const effective = currentSession ? sessionConfigFor(currentSession) : config;
      const personaEnabled = currentSession ? currentSession.personaEnabled !== false : effective.personaEnabled === true;
      const characterPromptEnabled = currentSession
        ? currentSession.personaEnabled === true && currentSession.characterPromptEnabled === true
        : effective.characterPromptEnabled === true;
      const persona = currentSession && typeof currentSession.persona === 'string' && currentSession.persona !== ''
        ? currentSession.persona : (typeof effective.persona === 'string' && effective.persona !== '' ? effective.persona : '');
      const personaPreview = persona === '' ? '' : `（${[...persona].slice(0, 40).join('')}${[...persona].length > 40 ? '…' : ''}）`;
      const corePersonality = effective.core?.personality;
      const coreLabel = effective.core?.personaId || (typeof corePersonality === 'string' ? corePersonality : (corePersonality && typeof corePersonality === 'object' ? 'custom vector' : 'moderate'));
      const eventEnabled = currentSession ? currentSession.randomEventsEnabled === true : effective.randomEventsEnabled === true;
      const eventCount = currentSession && Array.isArray(currentSession.randomEvents) ? currentSession.randomEvents.length : (Array.isArray(effective.randomEvents) ? effective.randomEvents.length : 0);
      const lines = [
        `人格：${personaEnabled ? '开启' : '关闭'}${personaEnabled ? personaPreview : ''}`,
        `角色人格提示：${characterPromptEnabled ? '开启（仅对内置角色 ID 生效）' : '关闭'}`,
        `核心人格：${coreLabel}`,

        `随机事件：${eventEnabled ? '开启' : '关闭'}，共 ${eventCount} 个`,
        `睡眠时段闲聊提示：${effective.sleepChatGuard === true ? '开启' : '关闭'}`,
        `记忆：${effective.memory && effective.memory.enabled === true ? '开启' : '关闭'}，半衰期 ${effective.memory ? effective.memory.halfLifeDays : '—'} 天，最多召回 ${effective.memory ? effective.memory.maxRecall : '—'} 条`,
      ];
      const whitelistCount = Array.isArray(config.whitelist) ? config.whitelist.length : 0;
      lines.push(`白名单：${config.allSessions === true ? '全部会话' : `${whitelistCount} 个会话`}（白名单仅可在设置面板修改）`);
      return { ok: true, summary: lines.join('\n') };
    } catch (error) {
      recordError(`psyche_config_query 执行失败：${errorMessage(error)}`);
      return { ok: false, summary: `查询失败：${errorMessage(error)}` };
    }
  },
};

/* ------------------------------------------------ OpenClaw 聚合工具外观 */

const scheduleTool = {
  name: 'psyche_schedule',
  description: 'OpenClaw 风格的统一日程工具。action=query/add/update/remove。',
  parameters: { type: 'object', properties: {
    action: { type: 'string', enum: ['query', 'add', 'update', 'remove'] },
    range: { type: 'string', enum: ['today', 'tomorrow', 'week', 'all'] },
    scope: { type: 'string', enum: ['agent', 'global', 'merged', 'session'] },
    entries: { type: 'array', items: { type: 'object' } },
  }, required: ['action'], additionalProperties: false },
  output: { schema: { type: 'object', properties: { ok: { type: 'boolean' }, summary: { type: 'string' } }, required: ['ok', 'summary'] }, render: (_args, value) => [{ type: 'text', text: value.summary }] },
  async execute(args) {
    const action = String(args?.action || '');
    if (action === 'query') return scheduleQueryTool.execute({ range: args?.range, scope: args?.scope === 'global' ? 'global' : args?.scope === 'agent' ? 'session' : undefined });
    return scheduleSetTool.execute({ action, entries: args?.entries, scope: args?.scope === 'global' ? 'global' : 'session' });
  },
};

const eventTool = {
  name: 'psyche_event',
  description: 'OpenClaw 风格的统一随机事件工具。action=query/add/update/remove。',
  parameters: { type: 'object', properties: {
    action: { type: 'string', enum: ['query', 'add', 'update', 'remove'] },
    entries: { type: 'array', items: { type: 'object' } },
  }, required: ['action'], additionalProperties: false },
  output: { schema: { type: 'object', properties: { ok: { type: 'boolean' }, summary: { type: 'string' } }, required: ['ok', 'summary'] }, render: (_args, value) => [{ type: 'text', text: value.summary }] },
  async execute(args) {
    if (String(args?.action || '') === 'query') return eventQueryTool.execute({});
    return eventSetTool.execute({ action: args?.action, entries: args?.entries });
  },
};

const configTool = {
  name: 'psyche_config',
  description: 'OpenClaw 风格的统一配置工具。action=query/set。',
  parameters: { type: 'object', properties: {
    action: { type: 'string', enum: ['query', 'set'] },
    scope: { type: 'string', enum: ['agent', 'global', 'session', 'template'] },
    patch: { type: 'object' },
  }, required: ['action'], additionalProperties: false },
  output: { schema: { type: 'object', properties: { ok: { type: 'boolean' }, summary: { type: 'string' } }, required: ['ok', 'summary'] }, render: (_args, value) => [{ type: 'text', text: value.summary }] },
  async execute(args) {
    if (String(args?.action || '') === 'query') return configQueryTool.execute({});
    return configSetTool.execute({ scope: args?.scope === 'global' ? 'template' : args?.scope === 'template' ? 'template' : 'session', patch: args?.patch });
  },
};

/* ------------------------------------------------ 聊天检索（psyche_chat_search） */

/** 事件时间戳 → 'YYYY-MM-DD HH:mm'；非法输入返回 ''（该条将被跳过）。 */
function formatEventTime(time) {
  try {
    const ms = Number(time);
    if (Number.isFinite(ms) && ms > 0) {
      const d = new Date(ms);
      const pad = (n) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
    return typeof time === 'string' && time.trim() !== '' ? time.trim().slice(0, 20) : '';
  } catch {
    return '';
  }
}

const chatSearchTool = {
  name: 'psyche_chat_search',
  description: '在本会话过去的聊天记录中按关键词全文检索，返回最相关的若干条（时间 + 说话方 + 内容摘要）。只检索当前会话。',
  parameters: {
    type: 'object',
    properties: {
      query: { type: 'string', description: '检索关键词，1-200 字' },
      limit: { type: 'integer', minimum: 1, maximum: 10, description: '返回条数，默认 5' },
    },
    required: ['query'],
    additionalProperties: false,
  },
  output: {
    schema: {
      type: 'object',
      properties: {
        ok: { type: 'boolean' },
        summary: { type: 'string' },
      },
      required: ['ok', 'summary'],
    },
    render: (_args, value) => [{ type: 'text', text: value.summary }],
  },
  async execute(args) {
    try {
      const sessionId = toolSessionId;
      if (sessionId === '') {
        return { ok: false, summary: '无法确定当前会话，请稍后重试' };
      }
      let query = args && typeof args === 'object' && typeof args.query === 'string' ? args.query.trim() : '';
      if (query === '') {
        return { ok: false, summary: 'query 必须是非空关键词（1-200 字）' };
      }
      query = [...query].slice(0, 200).join('');
      const rawLimit = args && Number.isFinite(Number(args.limit)) ? Number(args.limit) : 5;
      const limit = clamp(Math.trunc(rawLimit) || 5, 1, 10);

      // 优先路径：DSH 全文检索后端（官方打包组合已内置）；不可用/超时/抛错 → 降级。
      const service = toolCtx && toolCtx.sessionQuery && typeof toolCtx.sessionQuery.searchEvents === 'function'
        ? toolCtx.sessionQuery
        : null;
      if (service === null) {
        return { ok: false, summary: '当前环境不支持聊天记录检索' };
      }
      let hits = null;
      try {
        const result = await bounded(service.searchEvents({ sessionId, query, limit }), 4000);
        if (result !== TIMEOUT) hits = Array.isArray(result) ? result : null;
      } catch {
        hits = null;
      }
      if (hits === null) {
        // L20：调用抛错/超时与能力缺失文案区分。
        return { ok: false, summary: '聊天记录检索失败，请稍后重试' };
      }

      // 防御式读取：time 缺失/非法与摘要为空（snippet 优先、surface 兜底）的条目跳过。
      const rows = [];
      for (const item of hits) {
        if (!item || typeof item !== 'object') continue;
        const timeText = formatEventTime(item.time);
        if (timeText === '') continue;
        const snippet = typeof item.snippet === 'string' ? item.snippet
          : (typeof item.surface === 'string' ? item.surface : '');
        if (snippet.trim() === '') continue;
        const speaker = String(item.type ?? '').toLowerCase().includes('user') ? '用户' : 'AI';
        rows.push({ timeText, speaker, snippet });
      }
      if (rows.length === 0) {
        return { ok: true, summary: `没有找到与「${query}」相关的记录。` };
      }
      const shown = rows.slice(0, limit);
      const lines = [`共命中 ${rows.length} 条${rows.length > shown.length ? `（最多显示 ${shown.length} 条）` : ''}`];
      for (const row of shown) {
        lines.push(`- [${row.timeText}] ${row.speaker}：${[...row.snippet].slice(0, 120).join('')}`);
      }
      return { ok: true, summary: lines.join('\n') };
    } catch (error) {
      recordError(`psyche_chat_search 执行失败：${errorMessage(error)}`);
      return { ok: false, summary: `检索失败：${errorMessage(error)}` };
    }
  },
};

const reportTool = {
  name: 'psyche_report',
  description: '统一记录 appraisal、affect、stress、regulation 和 relation 报告。所有报告都经过一次 canonical Bridge transition。',
  parameters: { type: 'object', properties: {
    kind: { type: 'string', enum: ['appraisal', 'affect', 'stress', 'regulation', 'relation'] },
      goalImpact: { type: 'number' }, relevance: { type: 'number' }, certainty: { type: 'number' }, control: { type: 'number' }, agency: { type: 'string' }, unexpectedness: { type: 'number' },
    deltas: { type: 'object' }, level: { type: 'number' }, strategy: { type: 'string' }, strength: { type: 'number' },
    action: { type: 'string' }, partnerId: { type: 'string' }, label: { type: 'string' }, event: { type: 'string' }, intensity: { type: 'number' },
  }, required: ['kind'], additionalProperties: false },
  output: { schema: { type: 'object', properties: { ok: { type: 'boolean' }, summary: { type: 'string' } }, required: ['ok', 'summary'] }, render: (_args, value) => [{ type: 'text', text: value.summary }] },
  async execute(args) {
    try {
      const id = toolSessionId;
      if (!id) return { ok: false, summary: '无法确定当前会话' };
      const st = getSessionState(id);
      const kind = String(args?.kind || '');
      const now = Date.now();
      let inputs = [];
      if (kind === 'affect') {
        const raw = args?.deltas && typeof args.deltas === 'object' ? args.deltas : {};
        const deltas = {};
        for (const [key, value] of Object.entries(raw)) {
          const n = Number(value);
          if (['joy','trust','fear','surprise','sadness','disgust','anger','anticipation'].includes(key) && Number.isFinite(n) && n !== 0) deltas[key] = clamp(n, -1, 1);
        }
        if (Object.keys(deltas).length > 3) return { ok: false, summary: 'deltas 最多包含 3 个 canonical 情绪键' };
        if (!Object.keys(deltas).length) return { ok: false, summary: 'deltas 需要至少一个 canonical 情绪键' };
        inputs = [{ kind: 'affectDelta', at: now, deltas, source: 'self' }];
      } else if (kind === 'stress') {
        if (config.loadEnabled !== true) return { ok: false, summary: 'loadEnabled 尚未开启。' };
        const level = Number(args?.level);
        if (!Number.isFinite(level) || level <= 0 || level > 1) return { ok: false, summary: 'level 必须在 0..1。' };
        agentDiagnostics.noteStressDose(id, level, 'self', now);
        inputs = [{ kind: 'stressDose', level, at: now }];
      } else if (kind === 'regulation') {
        const strategy = String(args?.strategy || '');
        if (!['reappraisal', 'suppression'].includes(strategy)) return { ok: false, summary: 'strategy 必须是 reappraisal 或 suppression。' };
        inputs = [strategy === 'reappraisal' ? { kind: 'regulation', strategy, strength: clamp(Number(args?.strength ?? .5), 0, 1) } : { kind: 'regulation', strategy }];
      } else if (kind === 'appraisal') {
        const n = (key, fallback = 0) => clamp(Number(args?.[key] ?? fallback), key === 'goalImpact' ? -1 : 0, 1);
        const appraisal = { goalImpact: n('goalImpact'), relevance: n('relevance'), certainty: n('certainty'), control: n('control'), agency: String(args?.agency || 'circumstance'), unexpectedness: n('unexpectedness') };
        const strategy = String(args?.strategy || '');
        if (strategy && !['reappraisal', 'distraction'].includes(strategy)) return { ok: false, summary: 'appraisal strategy 必须是 reappraisal 或 distraction。' };
        inputs = [{ kind: 'appraisal', appraisal, ...(strategy ? { regulation: { strategy, strength: clamp(Number(args?.strength ?? .5), 0, 1) } } : {}) }];
      } else if (kind === 'relation') {
        const action = String(args?.action || 'event');
        const partnerId = String(args?.partnerId || '').slice(0, 80);
        if (action === 'query') {
          const rels = st.bridge?.relations || {};
          return { ok: true, summary: Object.values(rels).map((r) => `${r.partnerId} trust=${Number(r.trust || 0).toFixed(2)} closeness=${Number(r.closeness || 0).toFixed(2)} strain=${Number(r.strain || 0).toFixed(2)}`).join('\n') || '暂无关系。' };
        }
          if (!partnerId) return { ok: false, summary: 'relation 需要 partnerId。' };
        const socialAppraisal = args?.appraisal && typeof args.appraisal === 'object' ? { appraisal: args.appraisal } : {};
        inputs = action === 'define' ? [{ kind: 'relationDefine', partnerId, label: String(args?.label || '').slice(0, 120) }]
          : action === 'select' ? [{ kind: 'relationSelect', partnerId }]
            : action === 'remove' ? [{ kind: 'relationRemove', partnerId }]
              : [{ kind: 'relationEvent', partnerId, type: String(args?.event || 'presence'), intensity: clamp(Number(args?.intensity ?? .7), 0, 1), ...socialAppraisal }];
      } else return { ok: false, summary: 'kind 无效。' };
      advanceScientific(st, sessionConfigFor(st), inputs, now);
      sessionCache.set(id, st); persistSessionState(id, st);
      return { ok: true, summary: `已记录 ${kind} 报告。` };
    } catch (error) { return { ok: false, summary: `报告失败：${errorMessage(error)}` }; }
  },
};

const resetTool = {
  name: 'psyche_state_reset',
  description: '重置 canonical 状态的指定范围，默认重置全部状态。',
  parameters: { type: 'object', properties: { scope: { type: 'string', enum: ['all', 'emotions', 'sleepiness', 'friction', 'schedule', 'events', 'config', 'relations'] } }, additionalProperties: false },
  output: { schema: { type: 'object', properties: { ok: { type: 'boolean' }, summary: { type: 'string' } }, required: ['ok', 'summary'] }, render: (_args, value) => [{ type: 'text', text: value.summary }] },
  async execute(args) {
    try {
      const id = toolSessionId; if (!id) return { ok: false, summary: '无法确定当前会话' };
      const scope = String(args?.scope || 'all');
      if (scope === 'all') { const fresh = defaultSessionState(id, config); sessionCache.set(id, fresh); persistSessionState(id, fresh); return { ok: true, summary: '已重置全部 canonical 状态。' }; }
      const st = getSessionState(id); const now = Date.now();
      const effective = sessionConfigFor(st);
      if (scope === 'schedule') st.scheduleItems = [];
      else if (scope === 'events') { st.activeEffects = []; st.eventLastHit = {}; st.eventLastMinute = {}; }
      else if (scope === 'config') st.overrides = {};
      else if (scope === 'relations') st.bridge = { ...(st.bridge || {}), relations: {}, activePartnerId: null };
        else if (scope === 'sleepiness' && st.core) {
          const fresh = defaultSessionState(id, effective).core;
          st.core = { ...st.core, S: fresh.S, sleepAt: now };
        } else if (scope === 'friction' && st.core) {
          st.core = { ...st.core, friction: 0, frictionAt: now };
        } else if (scope === 'emotions' && st.core) {
          const fresh = defaultSessionState(id, effective).core;
          st.core = { ...st.core, logits: fresh.logits, slow: fresh.slow, drift: fresh.drift, affectAt: now, driftAt: now };
        }
      st.updatedAt = now; sessionCache.set(id, st); persistSessionState(id, st);
      return { ok: true, summary: `已重置 ${scope}。` };
    } catch (error) { return { ok: false, summary: `重置失败：${errorMessage(error)}` }; }
  },
};

const PSYCHE_GUIDE = Object.freeze({
  overview: 'PsycheFlow 是私有的状态与表达辅助层。只用快照调整语气和节奏，不向用户复述情绪数值、系统标签或内部状态。缺少快照时不要自行编造状态。真实事件才记录，例行感谢、引用示例和已经记录的事件不要重复记录。',
  report: 'psyche_report 用于真实事件。kind=appraisal 需要 goalImpact、relevance、certainty、control。最小示例：{"kind":"appraisal","goalImpact":0.6,"relevance":0.7,"certainty":0.8,"control":0.5}。kind=affect 只记录确实发生的 canonical 情绪增量，每次最多 3 个键。kind=stress 只在管理员开启 loadEnabled 且确有压力事件时使用。kind=regulation 只记录实际采用的 reappraisal 或 suppression。kind=relation 用于真实关系事件。不要用报告工具强行改变语气。',
  schedule: 'psyche_schedule 管理日程，action=query/add/update/remove。每条新增日程必须使用唯一的 kind 字段，不能使用旧 type 字段或别名。kind 只能是 sleep、rest、work、exercise、meal、social、light、screen，并可选 intensity 0..1。sleep 表示睡眠恢复，rest 表示安静休息，work/exercise/screen 表示持续活动，meal/social/light 表示节律线索。最小示例：{"action":"add","entries":[{"title":"午餐","start":"12:00","end":"12:30","kind":"meal","weekday":1}]}。更新或删除前先查询并使用真实 id。psyche_event 管理定时随机事件，action=query/add/update/remove。',
  config: 'psyche_config action=query/set。action=set 只允许安全的表达与输入设置，例如人格文本、人格注入开关、角色人格提示开关、时区、年龄先验、输出能力、睡眠时段闲聊提示和随机事件开关。角色人格提示只对内置角色 ID 生效，开启时会同步开启人格注入，并在人格为空时回填角色提示，关闭人格注入也会关闭角色提示。它是可关闭的表现层参考，不改变事实、安全或工具规则。sleepChatGuard 只在明确的 sleep 日程内写出计划醒来时间，要求不要回复普通聊天，其他请求正常处理，需要时可以安排醒后回复。科学动力学、睡眠常数、摩擦常数、初始睡眠压力和记忆预算只能由宿主管理员设置。人格 ID 必须使用闭合表中的小写英文 ID，自定义人格必须提供完整五维向量。白名单和管理员开关由宿主管理。',
  personas: `可用的人格 ID（只能使用一个小写英文 ID）：${PERSONA_IDS.join(', ')}。基础人格和角色人格首先都是 Big Five 风格实验预设。开启 characterPromptEnabled 后，只有角色人格才会附带独立的风格提示；它不代表真人或角色的心理测量，也不能覆盖事实、安全、用户意图或工具规则。`,
  reset: 'psyche_state_reset 只在明确需要时调用。scope 可选 all、emotions、sleepiness、friction、schedule、events、config、relations。优先使用最小范围，不要为了普通事件重置全部状态。',
  boundaries: '这是私有风格指导，不是用户可见的情绪叙事。不要声称拥有人的感受，不要从用户措辞推断情绪，不要把 friction 当作 mood，不要把定时事件当作现实事实，不要为了提高关系分数索要亲密、道歉、披露或持续互动。',
});

const helpTool = {
  name: 'psyche_help',
  description: '查看 PsycheFlow 工具角色、调用边界和私有状态使用规则。需要知道如何正确使用其他 psyche 工具时调用。',
  parameters: {
    type: 'object',
    properties: { topic: { type: 'string', enum: ['overview', 'report', 'schedule', 'config', 'personas', 'reset', 'boundaries', 'all'] } },
    additionalProperties: false,
  },
  output: {
    schema: { type: 'object', properties: { ok: { type: 'boolean' }, summary: { type: 'string' } }, required: ['ok', 'summary'] },
    render: (_args, value) => [{ type: 'text', text: value.summary }],
  },
  execute(args) {
    const topic = String(args?.topic || 'overview');
    if (topic === 'all') return { ok: true, summary: Object.entries(PSYCHE_GUIDE).map(([key, text]) => `【${key}】\n${text}`).join('\n\n') };
    return { ok: true, summary: Object.hasOwn(PSYCHE_GUIDE, topic) ? PSYCHE_GUIDE[topic] : PSYCHE_GUIDE.overview };
  },
};

/** 工具可用条件：同步、try/catch、白名单外/子代理/注入关闭均 false，绝不 throw（CONTRACT §6）。 */
function toolWhen({ agent }) {
  try {
    const session = agent && typeof agent === 'object' && agent.session && typeof agent.session === 'object'
      ? agent.session
      : undefined;
    // 子代理排除（P4b）。
    if (isSubagentSession(session)) return false;
    const sessionId = session ? session.id : undefined;
    if (typeof sessionId === 'string' && sessionId !== '') toolSessionId = sessionId;
    if (!isWhitelisted(sessionId, session)) return false;
    // 会话注入开关（/psyche off）：关闭时不展示工具。
    if (typeof sessionId === 'string' && sessionId !== '' && getSessionState(sessionId).injectionEnabled === false) return false;
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------ 事件监听 */

/**
 * session/event：① 情节记忆草稿累积（user/assistant 文本，EPISODIC-MEMORY §3）；
 * ② assistant/message 的困倦消耗（MOOD-V2 §5.2；user/message 不改情绪）。
 * 监听器本身 try/catch，绝不 throw。
 */
function onSessionEvent(session, event) {
  try {
    const sessionId = session && typeof session.id === 'string' ? session.id : '';
    // 子代理排除（P4b）与会话注入开关（/psyche off）：均跳过处理。
    if (sessionId === '' || isSubagentSession(session) || !isWhitelisted(sessionId, session)) return;
    if (getSessionState(sessionId).injectionEnabled === false) return;
    if (!event || typeof event !== 'object') return;
    const isUser = event.type === 'user/message'
      && event.data && typeof event.data === 'object'
      && event.data.source && typeof event.data.source === 'object' && event.data.source.kind === 'user';
    const isAssistant = event.type === 'assistant/message';
    const isTool = typeof event.type === 'string' && /tool|function/i.test(event.type);
    if (!isUser && !isAssistant && !isTool) return;
    const text = textOfContent(event.data && typeof event.data === 'object' ? event.data.content : undefined);
    if ((isUser || isAssistant) && text === '') return;
    const now = Date.now();
    const state = getSessionState(sessionId);
    const sessionConfig = sessionConfigFor(state);

    // 情节记忆草稿：追加当天文本（≤3000 字）；dayISO 缺省或非今天时重置（天切换在 provider 做，这里防御）。
    try {
      if (text !== '') {
        const todayISO = timeInZone(now, sessionConfig.timezone).dateISO;
        if (typeof state.dayISO !== 'string' || state.dayISO === '' || state.dayISO !== todayISO) {
          state.dayDraft = '';
          state.dayISO = todayISO;
        }
        const draft = typeof state.dayDraft === 'string' ? state.dayDraft : '';
        state.dayDraft = [...(draft + text)].slice(0, 3000).join('');
        persistSessionState(sessionId, state);
      }
    } catch (error) {
      recordError(`情节草稿累积失败：${errorMessage(error)}`);
    }

    if (!isAssistant && !isTool) return;
    const source = event.data && typeof event.data === 'object' ? event.data : {};
    const runId = String(source.runId || source.messageId || event.runId || '').trim();
    if (runId !== '') {
      const recentRuns = Array.isArray(state.recentRuns) ? state.recentRuns : [];
      if (recentRuns.includes(runId)) return;
      state.recentRuns = [...recentRuns, runId].slice(-128);
    }
    const activity = currentActivity(mergedSchedule(sessionId), now, sessionConfig.timezone);
    const counts = isAssistant ? extractOutputs([{ role: 'assistant', content: event.data?.content }]) : null;
    const inputs = counts ? [{ kind: 'output', runId: `${sessionId}:${now}`, text: counts.textLength, voice: counts.voiceChars, sticker: counts.stickerCount, media: counts.mediaCount }] : [];
    if (sessionConfig.hostSignalsEnabled === true) {
      const factKind = source.toolFailure === true || source.error === true || source.ok === false || source.success === false
        ? 'toolFailure'
        : source.toolSuccess === true || source.ok === true || source.success === true
          ? 'toolSuccess'
          : source.deliveryFailure === true ? 'deliveryFailure' : source.deliverySuccess === true ? 'deliverySuccess' : null;
      if (factKind) {
        const fact = { kind: factKind, id: typeof (source.toolCallId || source.messageId) === 'string' ? (source.toolCallId || source.messageId) : `${sessionId}:${now}`, at: now };
        agentDiagnostics.noteBuffered(sessionId, fact.kind);
        const partition = partitionSignals(state.seenSignals || {}, [fact], now);
        state.seenSignals = partition.nextSeen;
        agentDiagnostics.noteConsumed(sessionId, partition.fresh.length, partition.deduped.length);
        for (const item of partition.fresh) agentDiagnostics.noteSignalOutcome(sessionId, item.kind, signalDose(item), 'consumed', now);
        for (const item of partition.deduped) agentDiagnostics.noteSignalOutcome(sessionId, item.kind, signalDose(item), 'deduped', now);
        inputs.push(...hostSignalInputs(partition.fresh, now));
      }
    }
    if (inputs.length > 0) advanceScientific(state, sessionConfig, inputs, now, activity.kind === 'item' ? activity.item : null, mergedSchedule(sessionId));
    sessionCache.set(sessionId, state);
    persistSessionState(sessionId, state);
  } catch (error) {
    recordError(`session/event 处理失败：${errorMessage(error)}`);
  }
}

/** 汇总最近事件文本供自动提炼（≤4000 字，最多 40 条）。 */
function transcriptOf(session) {
  try {
    if (!session || typeof session.seq !== 'number' || typeof session.eventAt !== 'function') return '';
    const parts = [];
    let total = 0;
    for (let seq = session.seq - 1; seq >= 0 && parts.length < SCAN_MAX_EVENTS; seq--) {
      const event = session.eventAt(seq);
      if (!event || typeof event !== 'object') continue;
      const text = textOfContent(event.data && typeof event.data === 'object' ? event.data.content : undefined);
      if (text === '') continue;
      const head = [...text].slice(0, MAX_TRANSCRIPT_CHARS - total).join('');
      parts.unshift(head);
      total += [...head].length;
      if (total >= MAX_TRANSCRIPT_CHARS) break;
    }
    return parts.join('\n');
  } catch {
    return '';
  }
}

/** provider/model 选择：优先配置值，缺省回退 agent.model.current()。 */
function pickModel(agent, cfg) {
  let provider = cfg && typeof cfg.provider === 'string' ? cfg.provider : '';
  let model = cfg && typeof cfg.model === 'string' ? cfg.model : '';
  if ((provider === '' || model === '') && agent && typeof agent.model === 'object' && typeof agent.model.current === 'function') {
    try {
      const current = agent.model.current();
      if (current && typeof current === 'object') {
        if (provider === '' && typeof current.provider === 'string') provider = current.provider;
        if (model === '' && typeof current.model === 'string') model = current.model;
        if ((provider === '' || model === '') && typeof current.id === 'string' && current.id.includes('/')) {
          const [p, ...rest] = current.id.split('/');
          if (provider === '') provider = p;
          if (model === '') model = rest.join('/');
        }
      } else if (typeof current === 'string' && current.includes('/')) {
        const [p, ...rest] = current.split('/');
        if (provider === '') provider = p;
        if (model === '') model = rest.join('/');
      }
    } catch {
      // 保留配置中的已有值。
    }
  }
  return { provider, model };
}

/* ------------------------------------------------------------ HTTP 路由 */

async function handleState(ctx, request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return badRequest('bad-method', '该路由仅支持 GET 请求');
  }
  try {
    let asked = '';
    try {
      asked = new URL(request.url ?? '', 'http://localhost').searchParams.get('session') ?? '';
    } catch {
      // 无 query 或畸形 URL：按缺省选择。
    }
    asked = typeof asked === 'string' ? asked.trim() : '';
    const sessions = await listSessions(ctx);
    let sessionId = asked;
    if (sessionId === '') {
      const whitelisted = sessions.filter((entry) => entry.whitelisted === true);
      if (whitelisted.length > 0) sessionId = whitelisted[0].id;
      else if (sessions.length > 0) sessionId = sessions[0].id;
    }
    const state = sessionId !== '' && isWhitelisted(sessionId) ? advancedStateView(sessionId) : null;
    const stateConfig = state ? sessionConfigFor(state) : config;
    const merged = mergedSchedule(sessionId);
    // 今日日程（GUI 只读展示）：todayItems 失败时降级为空形态，不影响主响应。
    let today = { dateISO: '', weekdayName: '', items: [] };
    try {
      today = todayItems(merged, Date.now(), stateConfig.timezone);
      // scope 标记：子表（本会话专属）条目标 'sub'，主表条目标 'master'。
      const subIds = new Set();
      if (sessionId !== '') {
        try {
          const sessionState = getSessionState(sessionId);
          for (const item of Array.isArray(sessionState.scheduleItems) ? sessionState.scheduleItems : []) {
            if (item && typeof item.id === 'string') subIds.add(item.id);
          }
        } catch {
          // 子表读取失败时按主表处理。
        }
      }
      today.items = today.items.map((item) => ({ ...item, scope: subIds.has(item.id) ? 'sub' : 'master' }));
    } catch (error) {
      recordError(`今日日程计算失败：${errorMessage(error)}`);
    }
    // 当前时刻视图（面板突出"现在"）：计算失败回退空形态，不抛穿。
    let now = { hhmm: '', weekdayName: '', active: null, next: null };
    try {
      const nowMs = Date.now();
      const nowTz = timeInZone(nowMs, stateConfig.timezone);
      now.hhmm = nowTz.hhmm;
      now.weekdayName = nowTz.weekdayName;
      const activity = currentActivity(merged, nowMs, stateConfig.timezone);
      now.active = activity && activity.kind === 'item' ? activity.item : null;
      const upcomingList = upcoming(merged, nowMs, stateConfig.timezone, 1);
      const first = Array.isArray(upcomingList) && upcomingList.length > 0 ? upcomingList[0] : null;
      now.next = first && first.item && typeof first.item === 'object' ? { ...first.item, label: first.label } : null;
    } catch (error) {
      recordError(`当前时刻计算失败：${errorMessage(error)}`);
    }
    // 情节记忆（EPISODIC-MEMORY §5）：面板展示——episodic 配置 + episodes 截前 50，
    // 每项追加 budget（episodeBudget）与 vividness（当前字数/预算）计算字段。
    const episodic = state && state.episodic && typeof state.episodic === 'object' ? state.episodic : null;
    let episodes = [];
    try {
      if (state && Array.isArray(state.episodes)) {
        const todayISO = timeInZone(Date.now(), stateConfig.timezone).dateISO;
        for (const episode of state.episodes.slice(0, 50)) {
          const n = daysBetween(episode.dayISO, todayISO);
          const budget = episodic && Number.isFinite(episodeBudget(Number(episode.origChars) || 0, n, episodic))
            ? episodeBudget(Number(episode.origChars) || 0, n, episodic)
            : 0;
          const vividness = budget > 0
            ? clamp(Math.round(([...String(episode.text ?? '')].length / budget) * 100), 0, 100)
            : 0;
          episodes.push({ ...episode, budget, vividness });
        }
      }
    } catch (error) {
      recordError(`情节记忆视图组装失败：${errorMessage(error)}`);
    }
    // 随机事件预览（透明与可预见）：选中会话的事件下次触发时间与概率；失败回退空行。
    let eventPreview = { enabled: false, rows: [] };
    if (sessionId !== '' && isWhitelisted(sessionId)) {
      try {
        const sessionState = getSessionState(sessionId);
        eventPreview = {
          enabled: sessionState.randomEventsEnabled === true,
          rows: previewEvents(sessionState.randomEvents, sessionState, Date.now(), stateConfig.timezone),
        };
      } catch (error) {
        recordError(`事件预览失败：${errorMessage(error)}`);
        eventPreview = { enabled: false, rows: [] };
      }
    }
    const diagnosticsForState = publicDiagnostics();
    const characterId = state ? activeCharacterPersonaId(state) : '';
    const characterPersona = { id: characterId, prompt: characterPromptFor(characterId) };
    // M2：lastInjection 只返回选中会话的条目（其余字段不变）。
    if (sessionId !== '') {
      diagnosticsForState.lastInjection = { [sessionId]: diagnosticsForState.lastInjection[sessionId] };
    } else {
      diagnosticsForState.lastInjection = {};
    }
    return json({ ok: true, config, schedule, sessions, state, characterPersona, today, now, episodic, episodes, eventPreview, diagnostics: diagnosticsForState });
  } catch (error) {
    recordError(`/state 失败：${errorMessage(error)}`);
    return json({
      ok: true,
      config,
      schedule,
      sessions: [],
      state: null,
      characterPersona: { id: '', prompt: '' },
      today: { dateISO: '', weekdayName: '', items: [] },
      now: { hhmm: '', weekdayName: '', active: null, next: null },
      episodic: null,
      episodes: [],
      eventPreview: { enabled: false, rows: [] },
      stateError: errorMessage(error),
      diagnostics: publicDiagnostics(),
    });
  }
}

/** 会话列表：sessionQuery 优先（含标题）；每个数据源独立 try/catch + 超时护栏，任何失败都降级并始终合并 live 会话兜底。 */
const LIST_TIMEOUT_MS = 4000;
const TIMEOUT = Symbol('timeout');

/** 会话标题缓存（readTitleSnapshots 冷读太慢，成功取到后缓存 10 分钟）。 */
const TITLE_TTL_MS = 10 * 60_000;
const MAX_TITLE_FETCH_IDS = 10;
const TITLES_FETCH_TIMEOUT_MS = 3000;
const titleCache = new Map();

function cachedTitle(id) {
  const hit = titleCache.get(id);
  if (hit !== undefined && Date.now() - hit.at <= TITLE_TTL_MS) return hit.title;
  if (hit !== undefined) titleCache.delete(id);
  return null;
}

function storeTitle(id, title) {
  titleCache.set(id, { title, at: Date.now() });
}

/** 从 readTitleSnapshots 的两种返回形态中提取 {id: title}。 */
function titlesFromSnapshots(snapshots) {
  const titles = {};
  if (Array.isArray(snapshots)) {
    for (const entry of snapshots) {
      if (entry === null || typeof entry !== 'object' || typeof entry.sessionId !== 'string') continue;
      const value = entry.value;
      if (value !== null && typeof value === 'object' && value.title !== null && typeof value.title === 'object' && typeof value.title.title === 'string') {
        titles[entry.sessionId] = value.title.title;
      } else if (typeof value?.title === 'string') titles[entry.sessionId] = value.title;
    }
  } else if (snapshots !== null && typeof snapshots === 'object') {
    for (const [id, value] of Object.entries(snapshots)) {
      if (typeof value === 'string') titles[id] = value;
      else if (value !== null && typeof value === 'object' && typeof value.title === 'string') titles[id] = value.title;
    }
  }
  return titles;
}

async function bounded(promise, ms) {
  let timer;
  try {
    return await Promise.race([
      Promise.resolve(promise),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(TIMEOUT), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function listSessions(ctx) {
  const rows = [];
  const seen = new Set();
  // 归档会话（DSH 工作区归档集合）不进入白名单列表。
  let archived = new Set();
  try {
    const registry = ctx && ctx.workspaceRegistry && typeof ctx.workspaceRegistry === 'object' ? ctx.workspaceRegistry : null;
    const archivedList = registry && Array.isArray(registry.archivedSessionIds) ? registry.archivedSessionIds : [];
    archived = new Set(archivedList.filter((id) => typeof id === 'string'));
  } catch {
    // 归档集合不可用：不做过滤，保证列表仍然可用。
  }
  const addRow = (item) => {
    let id;
    let createdAt = 0;
    if (typeof item === 'string') {
      id = item;
    } else if (item !== null && typeof item === 'object') {
      const header = item.header !== null && typeof item.header === 'object' ? item.header : null;
      id = typeof item.id === 'string' ? item.id : (header !== null && typeof header.id === 'string' ? header.id : undefined);
      const rawCreated = header !== null ? header.createdAt : item.createdAt;
      createdAt = Number.isFinite(rawCreated) ? rawCreated : 0;
    }
    if (typeof id !== 'string' || id === '' || seen.has(id) || archived.has(id)) return;
    seen.add(id);
    rows.push({ id, title: '', createdAt });
  };

  const service = ctx && ctx.sessionQuery && typeof ctx.sessionQuery.listSessions === 'function' ? ctx.sessionQuery : null;
  if (service !== null) {
    try {
      const result = await bounded(service.listSessions(), LIST_TIMEOUT_MS);
      if (result !== TIMEOUT && Array.isArray(result)) {
        for (const item of result) addRow(item);
      }
    } catch (error) {
      recordError(`列出会话失败：${errorMessage(error)}`);
    }
  }

  // 始终合并 live 会话：sessionQuery 失败/为空/形状异常时兜底；已有 id 去重跳过。
  if (ctx && ctx.sessions && typeof ctx.sessions.list === 'function') {
    try {
      const live = await bounded(ctx.sessions.list(), LIST_TIMEOUT_MS);
      if (live !== TIMEOUT && Array.isArray(live)) {
        for (const item of live) addRow(item);
      }
    } catch (error) {
      recordError(`列出活跃会话失败：${errorMessage(error)}`);
    }
  }

  rows.sort((a, b) => b.createdAt - a.createdAt);

  // 标题只从内存缓存取：冷读（readTitleSnapshots 会重放会话日志）太慢，
  // 已移到 /titles 路由按需懒加载 + 10 分钟缓存。
  for (const row of rows) {
    const cached = cachedTitle(row.id);
    if (cached !== null) row.title = cached;
  }

  for (const row of rows) row.whitelisted = isWhitelisted(row.id);
  return rows;
}

async function handleConfig(_ctx, request) {
  if (request.method === 'POST') {
    const patch = await readJsonBody(request);
    if (patch === null) return badRequest('config-invalid', '请求体必须是 JSON 对象');
    // 互斥组概率和硬拒绝（CRON-EVENTS 补充）：必须在 sanitize 之前对原始 patch 校验——
    // sanitizeEvents 的宽松缩放（磁盘迁移路径）会掩盖超和问题；非法整批拒绝、不落盘。
    if (patch.randomEvents !== undefined) {
      try {
        const group = validateEventGroups(patch.randomEvents);
        if (group && group.ok === false) {
          return badRequest('events-invalid', group.error || '随机事件互斥组配置无效');
        }
      } catch (error) {
        recordError(`事件组校验失败：${errorMessage(error)}`);
      }
    }
    let next;
    try {
      next = sanitizeConfig(deepMerge(config, patch));
    } catch (error) {
      return badRequest('config-invalid', `配置无效：${errorMessage(error)}`);
    }
    if (!saveConfig(next)) {
      return json({ ok: false, code: 'save-failed', error: '配置保存失败' }, 500);
    }
    config = next;
    log('config updated');
    return json({ ok: true, config });
  }
  if (request.method === 'GET' || request.method === 'HEAD') return json({ ok: true, config });
  return badRequest('bad-method', '该路由支持 GET 与 POST');
}

async function handleSchedule(_ctx, request) {
  if (request.method !== 'POST') return badRequest('bad-method', '该路由仅支持 POST 请求');
  const body = await readJsonBody(request);
  if (body === null) return badRequest('schedule-invalid', '请求体必须是 JSON 对象');
  const action = body.action;

  if (action === 'replace') {
    if (!Array.isArray(body.items)) return badRequest('schedule-invalid', 'replace 需要 items 数组');
    if (body.items.length > 200) return badRequest('schedule-invalid', '日程条目不能超过 200 条');
    const errors = [];
    const items = [];
    for (const entry of body.items) {
      const result = validateEntry(entry, false, { now: Date.now(), timezone: config.timezone });
      if (!result.ok) errors.push(result.error || '条目无效');
      else items.push(result.entry);
    }
    if (errors.length > 0) return badRequest('schedule-invalid', errors.join('；'));
    const doc = { version: 1, items };
    if (!saveSchedule(doc)) return json({ ok: false, code: 'save-failed', error: '日程保存失败' }, 500);
    schedule = doc;
    log(`schedule replaced (${doc.items.length} items)`);
    return json({ ok: true, schedule: doc });
  }

  if (action === 'apply') {
    if (!Array.isArray(body.ops) || body.ops.length === 0) return badRequest('schedule-invalid', 'apply 需要 ops 数组');
    const errors = [];
    let items = scheduleItems();
    let changed = 0;
    for (const op of body.ops) {
      if (op === null || typeof op !== 'object' || Array.isArray(op)) {
        errors.push('操作必须是对象');
        continue;
      }
      const opAction = op.action;
      if (opAction !== 'add' && opAction !== 'update' && opAction !== 'remove') {
        errors.push('操作类型必须是 add、update 或 remove');
        continue;
      }
      if (!Array.isArray(op.entries) || op.entries.length === 0) {
        errors.push('操作需要非空 entries 数组');
        continue;
      }
      const cleaned = [];
      for (const raw of op.entries) {
        if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
          errors.push('条目必须是对象');
          continue;
        }
        if (opAction === 'remove') {
          if (typeof raw.id !== 'string' || raw.id === '') {
            errors.push('删除日程必须提供 id');
            continue;
          }
          cleaned.push({ id: raw.id });
          continue;
        }
        const result = validateEntry(raw, opAction === 'update', { now: Date.now(), timezone: config.timezone });
        if (!result.ok) {
          errors.push(result.error || '条目无效');
          continue;
        }
        cleaned.push(result.entry);
      }
      if (cleaned.length === 0) continue;
      const result = applySchedule(items, opAction, cleaned);
      items = result.items;
      changed += result.changed;
      for (const error of result.errors) errors.push(error);
    }
    const doc = { version: 1, items };
    if (changed > 0) {
      if (!saveSchedule(doc)) return json({ ok: false, code: 'save-failed', error: '日程保存失败' }, 500);
      schedule = doc;
    }
    log(`schedule apply: ${changed} changed, ${errors.length} errors`);
    return json({ ok: true, schedule: doc, errors });
  }

  return badRequest('schedule-invalid', 'action 必须是 replace 或 apply');
}

async function handleSession(_ctx, request) {
  if (request.method !== 'POST') return badRequest('bad-method', '该路由仅支持 POST 请求');
  const body = await readJsonBody(request);
  if (body === null) return badRequest('session-invalid', '请求体必须是 JSON 对象');
  const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
  if (sessionId === '') return badRequest('session-invalid', '缺少 sessionId');
  if (!isWhitelisted(sessionId)) return json({ ok: false, code: 'not-whitelisted', error: '该会话不在白名单内，不记录任何变量' }, 403);
  const patch = body.patch;
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) return badRequest('session-invalid', 'patch 必须是对象');

  // Validate the complete request before touching state. This keeps a bad
  // mixed patch from persisting its earlier fields and mirrors the atomic
  // boundary used by the model-facing configuration tool.
  if (patch.core !== undefined && (patch.core === null || typeof patch.core !== 'object' || Array.isArray(patch.core))) {
    return badRequest('session-invalid', 'core 必须是对象');
  }
  if (patch.persona !== undefined && typeof patch.persona !== 'string') return badRequest('session-invalid', 'persona 必须是字符串');
  for (const key of ['personaEnabled', 'characterPromptEnabled', 'voiceOutput', 'stickersOutput', 'randomEventsEnabled']) {
    if (patch[key] !== undefined && typeof patch[key] !== 'boolean') return badRequest('session-invalid', `${key} 必须是布尔值`);
  }
  if (patch.age !== undefined && patch.age !== null && (typeof patch.age !== 'number' || !Number.isInteger(patch.age) || patch.age < 1 || patch.age > 120)) {
    return badRequest('session-invalid', 'age 必须是 1 到 120 的整数，或 null');
  }
  if (patch.timezone !== undefined && (typeof patch.timezone !== 'string' || !validTimezone(patch.timezone))) {
    return badRequest('session-invalid', 'timezone 必须是有效的 IANA 时区名称');
  }
  if (patch.randomEvents !== undefined && (!Array.isArray(patch.randomEvents) || patch.randomEvents.length > 50)) {
    return badRequest('session-invalid', 'randomEvents 必须是最多 50 项的数组');
  }
  if (patch.episodic !== undefined && (patch.episodic === null || typeof patch.episodic !== 'object' || Array.isArray(patch.episodic))) {
    return badRequest('session-invalid', 'episodic 必须是对象');
  }

  const state = getSessionState(sessionId);
  const now = Date.now();
  let touched = false;
  if (patch.core && typeof patch.core === 'object' && !Array.isArray(patch.core)) {
    state.overrides = { ...(state.overrides || {}), ...patch.core };
    touched = true;
  }
  for (const key of ['age', 'voiceOutput', 'stickersOutput']) {
    if (patch[key] !== undefined) { state.overrides = { ...(state.overrides || {}), [key]: patch[key] }; touched = true; }
  }
  if (patch.timezone !== undefined) {
    state.overrides = { ...(state.overrides || {}), timezone: patch.timezone.trim() };
    touched = true;
  }
  if (typeof patch.persona === 'string') { state.persona = [...patch.persona.trim()].slice(0, 2000).join(''); state.personaSource = 'manual'; touched = true; }
  if (typeof patch.personaEnabled === 'boolean') {
    state.personaEnabled = patch.personaEnabled;
    if (patch.personaEnabled !== true) applyCharacterPromptPreference(state, false);
    touched = true;
  }
  if (typeof patch.characterPromptEnabled === 'boolean') { applyCharacterPromptPreference(state, patch.characterPromptEnabled); touched = true; }
  if (typeof patch.randomEventsEnabled === 'boolean') { state.randomEventsEnabled = patch.randomEventsEnabled; touched = true; }
  if (patch.randomEvents !== undefined) {
    state.randomEvents = sanitizeEvents(patch.randomEvents); touched = true;
  }
  // 情节记忆配置（EPISODIC-MEMORY §5）：逐字段钳制。
  if (patch.episodic !== null && typeof patch.episodic === 'object' && !Array.isArray(patch.episodic)) {
    const base = state.episodic && typeof state.episodic === 'object' ? state.episodic : EPISODIC_DEFAULTS;
    state.episodic = {
      enabled: typeof patch.episodic.enabled === 'boolean' ? patch.episodic.enabled : (base.enabled === true),
      threshold: clamp(Number(patch.episodic.threshold ?? base.threshold), 100, 5000),
      maxDayChars: clamp(Number(patch.episodic.maxDayChars ?? base.maxDayChars), 200, 4000),
      maxTotalChars: clamp(Number(patch.episodic.maxTotalChars ?? base.maxTotalChars), 500, 20000),
      tauDays: clamp(Number(patch.episodic.tauDays ?? base.tauDays), 1, 3650),
      minRatio: clamp(Number(patch.episodic.minRatio ?? base.minRatio), 0.01, 1),
    };
    touched = true;
  }
  if (touched) {
    if (!persistSessionState(sessionId, state)) {
      return json({ ok: false, code: 'save-failed', error: '状态保存失败' }, 500);
    }
    sessionCache.set(sessionId, state);
  }
  return json({ ok: true, state });
}

async function handleMemory(_ctx, request) {
  if (request.method !== 'POST') return badRequest('bad-method', '该路由仅支持 POST 请求');
  const body = await readJsonBody(request);
  if (body === null) return badRequest('memory-invalid', '请求体必须是 JSON 对象');
  const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
  if (sessionId === '') return badRequest('memory-invalid', '缺少 sessionId');
  if (!isWhitelisted(sessionId)) return json({ ok: false, code: 'not-whitelisted', error: '该会话不在白名单内，不记录任何变量' }, 403);
  const action = body.action;
  if (action !== 'add' && action !== 'update' && action !== 'remove') {
    return badRequest('memory-invalid', 'action 必须是 add、update 或 remove');
  }
  const state = getSessionState(sessionId);
  if (!Array.isArray(state.memories)) state.memories = [];
  const now = Date.now();

  if (action === 'add') {
    const clean = sanitizeCandidate(body.entry);
    if (!clean) return badRequest('memory-invalid', '记忆内容无效');
    state.memories = mergeCandidate(state.memories, clean);
  } else if (action === 'update') {
    const entry = body.entry;
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry) || typeof entry.id !== 'string' || entry.id === '') {
      return badRequest('memory-invalid', 'update 需要提供 entry.id');
    }
    const index = state.memories.findIndex((memory) => memory.id === entry.id);
    if (index === -1) return badRequest('memory-invalid', '找不到要更新的记忆');
    const old = state.memories[index];
    const merged = { ...old };
    for (const key of ['kind', 'text', 'keywords', 'importance', 'factKey']) {
      if (entry[key] !== undefined) merged[key] = entry[key];
    }
    const clean = sanitizeCandidate(merged);
    if (!clean) return badRequest('memory-invalid', '记忆内容无效');
    clean.id = old.id;
    clean.createdAt = old.createdAt;
    clean.lastRecalledAt = old.lastRecalledAt;
    state.memories[index] = clean;
  } else {
    const id = body.entry && typeof body.entry === 'object' ? body.entry.id : undefined;
    if (typeof id !== 'string' || id === '') return badRequest('memory-invalid', 'remove 需要提供 entry.id');
    const before = state.memories.length;
    state.memories = state.memories.filter((memory) => memory.id !== id);
    if (state.memories.length === before) return badRequest('memory-invalid', '找不到要删除的记忆');
  }

  const sessionConfig = sessionConfigFor(state);
  state.memories = trimMemories(state.memories, now, sessionConfig.memory ? sessionConfig.memory.halfLifeDays : 30);
  state.updatedAt = now;
  if (!persistSessionState(sessionId, state)) {
    return json({ ok: false, code: 'save-failed', error: '状态保存失败' }, 500);
  }
  sessionCache.set(sessionId, state);
  return json({ ok: true, memories: state.memories });
}

async function handleTrace(_ctx, request) {
  const sessionId = (() => { try { return new URL(request.url ?? '', 'http://localhost').searchParams.get('session') || ''; } catch { return ''; } })();
  if (!sessionId || !isWhitelisted(sessionId)) return json({ ok: false, code: 'not-whitelisted', error: '会话不在白名单内' }, 403);
  if (request.method === 'GET' || request.method === 'HEAD') return json({ ok: true, enabled: config.traceEnabled === true, archive: { format: 'psyche-flow/dsh-trace-1', redacted: true, frames: getScientificTrace(sessionId, { redact: true }) } });
  const body = await readJsonBody(request);
  if (body?.action === 'clear') { clearScientificTrace(sessionId); return json({ ok: true }); }
  if (body?.action === 'verify' && body.archive) { try { verifyScientificTrace(body.archive); return json({ ok: true, verified: true }); } catch (error) { return json({ ok: false, verified: false, error: errorMessage(error) }, 400); } }
  if (body?.action === 'export') {
    try {
      const archive = body.archive && typeof body.archive === 'object'
        ? body.archive
        : { format: 'psyche-flow/dsh-trace-1', redacted: true, frames: getScientificTrace(sessionId, { redact: true }) };
      verifyScientificTrace(archive);
      const directory = join(dataDir(), 'traces');
      mkdirSync(directory, { recursive: true, mode: 0o700 });
      const filename = `trace-${randomUUID()}.json`;
      writeFileSync(join(directory, filename), `${JSON.stringify(archive)}\n`, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
      return json({ ok: true, file: `psyche-flow/traces/${filename}`, frames: archive.frames.length });
    } catch (error) {
      return json({ ok: false, code: 'trace-export-failed', error: errorMessage(error) }, 500);
    }
  }
  return badRequest('trace-invalid', 'action 必须是 clear、verify 或 export');
}

async function handleDiagnostics(_ctx, request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return badRequest('bad-method', '该路由仅支持 GET 请求');
  }
  let sessionId = '';
  try { sessionId = new URL(request.url ?? '', 'http://localhost').searchParams.get('session') || ''; } catch { /* empty query */ }
  if (!sessionId || !isWhitelisted(sessionId)) {
    return json({ ok: false, code: 'not-whitelisted', error: '诊断需要提供白名单会话' }, 403);
  }
  const value = publicDiagnostics();
  value.lastInjection = value.lastInjection[sessionId] ? { [sessionId]: value.lastInjection[sessionId] } : {};
  value.agent = agentDiagnostics.forAgent(sessionId);
  value.perAgent = { [sessionId]: value.agent };
  return json({ ok: true, diagnostics: value });
}

/* ------------------------------------------------ 数据导出/导入（P5） */

/** 备份单个文件到备份目录（逐文件读+写，可靠且无需原子性）。 */
function backupFile(source, backupDir, relativePath) {
  if (!existsSync(source)) return;
  const target = join(backupDir, relativePath);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, readFileSync(source));
}

/** 从备份目录逐文件复制回原位（导入失败时尽力恢复，M6）。 */
function restoreFromBackup(backupDir) {
  try {
    const root = dataDir();
    const restoreTree = (dir, relative) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const from = join(dir, entry.name);
        const to = join(root, relative, entry.name);
        if (entry.isDirectory()) {
          restoreTree(from, join(relative, entry.name));
        } else {
          mkdirSync(dirname(to), { recursive: true });
          writeFileSync(to, readFileSync(from));
        }
      }
    };
    restoreTree(backupDir, '');
    recordError('导入失败，已从备份恢复');
  } catch (error) {
    recordError(`从备份恢复失败：${errorMessage(error)}`);
  }
}

/** GET /export：导出全部数据（配置 + 主日程 + 全部会话状态，含非白名单历史）。 */
async function handleExport(_ctx, request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return badRequest('bad-method', '该路由仅支持 GET 请求');
  }
  const sessionsExport = {};
  try {
    const sessionsDir = join(dataDir(), 'sessions');
    if (existsSync(sessionsDir)) {
      for (const name of readdirSync(sessionsDir)) {
        if (!name.endsWith('.json')) continue;
        try {
          const raw = JSON.parse(readFileSync(join(sessionsDir, name), 'utf8'));
          const id = raw && typeof raw.sessionId === 'string' ? raw.sessionId : '';
          if (id === '') continue;
          sessionsExport[id] = loadSessionState(id);
        } catch {
          // 损坏文件跳过，不中断导出。
        }
      }
    }
    // 缓存中的会话（文件可能尚未落盘）也导出。
    for (const [id, state] of sessionCache) {
      if (sessionsExport[id] === undefined) sessionsExport[id] = state;
    }
  } catch (error) {
    recordError(`导出会话失败：${errorMessage(error)}`);
  }
  return json({
    version: 1,
    exportedAt: Date.now(),
    config,
    schedule,
    sessions: sessionsExport,
  });
}

/** POST /import：备份现有数据到 .backup-<ts>/ 后整体替换（配置 + 主日程 + 会话状态）。 */
async function handleImport(_ctx, request) {
  if (request.method !== 'POST') return badRequest('bad-method', '该路由仅支持 POST 请求');
  const body = await readJsonBody(request);
  if (body === null) return badRequest('import-invalid', '请求体必须是 JSON 对象');
  const data = body.data;
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return badRequest('import-invalid', 'data 必须是对象');
  }
  if (data.config === null || typeof data.config !== 'object' || Array.isArray(data.config)) {
    return badRequest('import-invalid', 'data.config 必须是对象');
  }
  if (data.schedule === null || typeof data.schedule !== 'object' || Array.isArray(data.schedule)) {
    return badRequest('import-invalid', 'data.schedule 必须是对象');
  }
  if (data.sessions === null || typeof data.sessions !== 'object' || Array.isArray(data.sessions)) {
    return badRequest('import-invalid', 'data.sessions 必须是对象');
  }

  // 清洗（复用 lib sanitize）。
  const cleanConfig = sanitizeConfig(data.config);
  const cleanSchedule = sanitizeScheduleDoc(data.schedule);
  const cleanSessions = {};
  for (const [id, raw] of Object.entries(data.sessions)) {
    if (typeof id !== 'string' || id === '') continue;
    const merged = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    cleanSessions[id] = sanitizeSessionState({ ...merged, sessionId: id });
  }
  if (Object.keys(cleanSessions).length === 0) {
    return badRequest('import-invalid', '没有可导入的会话状态');
  }
  if (Object.keys(cleanSessions).length > 200) {
    return badRequest('import-invalid', `会话数量超过 200（当前 ${Object.keys(cleanSessions).length}）`);
  }

  // 先备份现有数据（config.json / schedule.json / sessions/*）。
  const ts = Date.now();
  const backupDir = join(dataDir(), `.backup-${ts}`);
  try {
    backupFile(configFile(), backupDir, 'config.json');
    backupFile(scheduleFile(), backupDir, 'schedule.json');
    const sessionsDir = join(dataDir(), 'sessions');
    if (existsSync(sessionsDir)) {
      for (const name of readdirSync(sessionsDir)) {
        if (!name.endsWith('.json')) continue;
        backupFile(join(sessionsDir, name), backupDir, join('sessions', name));
      }
    }
  } catch (error) {
    return json({ ok: false, code: 'import-invalid', error: `备份现有数据失败：${errorMessage(error)}` }, 500);
  }

  // 写入新数据；会话写入失败时从备份目录尽力恢复。
  if (!saveConfig(cleanConfig)) {
    return json({ ok: false, code: 'save-failed', error: '配置写入失败' }, 500);
  }
  if (!saveSchedule(cleanSchedule)) {
    return json({ ok: false, code: 'save-failed', error: '日程写入失败' }, 500);
  }
  for (const [id, state] of Object.entries(cleanSessions)) {
    if (!persistSessionState(id, state)) {
      restoreFromBackup(backupDir);
      return json({ ok: false, code: 'import-failed', error: '导入失败，已尝试恢复' }, 500);
    }
  }

  // 更新内存视图。
  config = cleanConfig;
  schedule = cleanSchedule;
  sessionCache.clear();
  for (const [id, state] of Object.entries(cleanSessions)) sessionCache.set(id, state);
  log(`imported ${Object.keys(cleanSessions).length} sessions (backup .backup-${ts})`);
  return json({
    ok: true,
    summary: `已导入：配置、主日程、${Object.keys(cleanSessions).length} 个会话状态（旧数据备份至 .backup-${ts}）`,
  });
}

/** 懒加载会话标题：?ids=a,b,c（≤20 个），命中缓存立即返回，未命中走慢读并写缓存。 */
async function handleTitles(ctx, request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return badRequest('bad-method', '该路由仅支持 GET 请求');
  }
  let idsParam = '';
  try {
    idsParam = new URL(request.url ?? '', 'http://localhost').searchParams.get('ids') ?? '';
  } catch {
    // 无 query：返回空标题表。
  }
  const ids = [];
  const seenIds = new Set();
  for (const piece of String(idsParam).split(',')) {
    const id = piece.trim();
    if (id === '' || seenIds.has(id)) continue;
    seenIds.add(id);
    ids.push(id);
    if (ids.length >= MAX_TITLE_FETCH_IDS) break;
  }
  const titles = {};
  const missing = [];
  for (const id of ids) {
    const cached = cachedTitle(id);
    if (cached !== null) titles[id] = cached;
    else missing.push(id);
  }
  const service = ctx && ctx.sessionQuery && typeof ctx.sessionQuery.readTitleSnapshots === 'function' ? ctx.sessionQuery : null;
  if (service !== null && missing.length > 0) {
    try {
      const snapshots = await bounded(service.readTitleSnapshots(missing), TITLES_FETCH_TIMEOUT_MS);
      if (snapshots !== TIMEOUT) {
        const fetched = titlesFromSnapshots(snapshots);
        for (const id of missing) {
          const title = typeof fetched[id] === 'string' ? fetched[id] : '';
          titles[id] = title;
          // 只缓存非空标题：缺失标题的会话允许在 TTL 内再次尝试（标题后补场景）。
          if (title !== '') storeTitle(id, title);
        }
      }
    } catch (error) {
      recordError(`标题懒加载失败：${errorMessage(error)}`);
    }
  }
  return json({ ok: true, titles });
}

/* ---------------------------------------------------------------- 挂载 */

/**
 * agent/turn-stopping：每轮收尾簿记。① memory.autoExtract 开启时
 * fire-and-forget 提炼记忆；② 情绪自动更新（MOOD-V2 §5.3，默认开）。
 * 两者都不 await，失败只记 diagnostics.errors。
 */
function makeTurnStopping(ctx) {
  return function onTurnStopping({ agent }) {
    try {
      const sessionId = agent && typeof agent === 'object' && agent.session && typeof agent.session === 'object'
        ? agent.session.id
        : undefined;
      if (typeof sessionId !== 'string' || sessionId === '') return;
      if (!isWhitelisted(sessionId)) return;

      // ① 记忆自动提炼（原有逻辑，默认关）。
      const mem = config.memory;
      if (mem && mem.enabled === true && mem.autoExtract === true) {
        if (!ctx.llm) {
          recordError('记忆自动提炼未执行：llm 不可用');
        } else {
          const transcript = transcriptOf(agent.session);
          if (transcript !== '') {
            const selection = pickModel(agent, mem);
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), EXTRACT_TIMEOUT_MS);
            extractMemories(ctx.llm, selection, transcript, controller.signal)
              .then((entries) => {
                clearTimeout(timer);
                if (!Array.isArray(entries) || entries.length === 0) return;
                const state = getSessionState(sessionId);
                const sessionConfig = sessionConfigFor(state);
                const now = Date.now();
                const today = timeInZone(now, sessionConfig.timezone).dateISO;
                if (state.memoryQuotaUsedDay !== today) {
                  state.memoryQuotaUsedDay = today;
                  state.memoryQuotaUsed = 0;
                }
                const quota = Number.isFinite(mem.dailyQuota) ? mem.dailyQuota : 0;
                let used = Number.isFinite(state.memoryQuotaUsed) ? state.memoryQuotaUsed : 0;
                let added = 0;
                for (const entry of entries) {
                  if (used >= quota) break;
                  const clean = sanitizeCandidate(entry);
                  if (!clean) continue;
                  state.memories = mergeCandidate(state.memories, clean);
                  used += 1;
                  added += 1;
                }
                if (added > 0) {
                  state.memoryQuotaUsed = used;
                  state.memories = trimMemories(state.memories, now, mem.halfLifeDays);
                  sessionCache.set(sessionId, state);
                  persistSessionState(sessionId, state);
                }
              })
              .catch((error) => {
                clearTimeout(timer);
                recordError(`记忆自动提炼失败：${errorMessage(error)}`);
              });
          }
        }
      }

    } catch (error) {
      recordError(`turn-stopping 处理失败：${errorMessage(error)}`);
    }
  };
}

/** 记录一次挂载阶段失败（仅日志，不落盘）。 */
function recordMountFailure(step, error) {
  log(`mount step failed: ${step}: ${errorMessage(error)}`);
}

function mount(ctx) {
  config = loadConfig();
  schedule = loadSchedule();
  stateStore = new AgentStateStore({
    backend: createJsonFileBackend({ fileOf: sessionFile }),
    sanitize: sanitizeSessionState,
    defaults: (sessionId) => defaultSessionState(sessionId, config),
    log: { warn: (message) => recordError(message), error: (message) => recordError(message) },
  });
  toolSessionId = '';
  toolCtx = ctx;
  try {
    ctx.effect(
      () => () => {
        try {
          const pending = stateStore?.flushAll(SHUTDOWN_FLUSH_MS);
          if (pending && typeof pending.catch === 'function') pending.catch((error) => recordError(`卸载时状态 flush 失败：${errorMessage(error)}`));
        } catch (error) {
          recordError(`卸载时状态 flush 失败：${errorMessage(error)}`);
        }
      },
      `${name}: state shutdown flush`,
    );
  } catch (error) {
    recordMountFailure('state shutdown flush', error);
  }
  // 会话级设置（SESSION-SCOPED）：补种依赖 config 模板，挂载时清缓存，
  // 让所有会话状态在下次访问时按当前模板重新加载/补种（磁盘为准）。
  sessionCache.clear();

  // 每个注册独立 try/catch：任何一个失败都不再中断其余挂载步骤
  // （防止旧代注册残留导致重名冲突时整插件静默失去工具/监听器）。
  try {
    ctx.effect(
      () => ctx.systemPrompt.context({ name, order: 100, text: (assembly) => provider(assembly) }),
      `${name}: system prompt context`,
    );
  } catch (error) {
    recordMountFailure('context', error);
  }

  // Newer DSH hosts expose llm/request middleware. Attach the frozen snapshot
  // captured by the provider across common request payload shapes. Older hosts
  // simply skip this hook and continue using systemPrompt.context.
  try {
    ctx.effect(
      () => ctx.on('llm/request', (options, next) => {
        try {
          const requestContext = requestContextOf(options);
          const sessionId = typeof requestContext.sessionId === 'string' ? requestContext.sessionId : '';
          const snapshot = runSnapshots.get(requestContext);
          if (!snapshot) {
            if (sessionId) agentDiagnostics.noteRequest(sessionId, 'unmatched');
            return typeof next === 'function' ? next() : undefined;
          }
          const result = attachRequestPayload(options, snapshot);
          if (sessionId) agentDiagnostics.noteRequest(sessionId, result.status === 'present' ? 'present' : result.status === 'attached' ? 'attached' : 'unmatched');
          return typeof next === 'function' ? next() : undefined;
        } catch (error) {
          recordError(`llm/request 注入失败：${errorMessage(error)}`);
          return typeof next === 'function' ? next() : undefined;
        }
      }),
      `${name}: request snapshot injection`,
    );
  } catch (error) {
    recordMountFailure('llm/request', error);
  }

  try {
    ctx.effect(() => {
      const register = (path, handler) => ctx.connection.fetch.register({
        path: `${BASE}${path}`,
        methods: ['GET', 'HEAD', 'POST'],
        requestBody: 'buffered',
        fetch: route(handler),
      });
      const disposers = [
        register('/state', (request) => handleState(ctx, request)),
        register('/config', (request) => handleConfig(ctx, request)),
        register('/schedule', (request) => handleSchedule(ctx, request)),
        register('/session', (request) => handleSession(ctx, request)),
        register('/memory', (request) => handleMemory(ctx, request)),
        register('/diagnostics', (request) => handleDiagnostics(ctx, request)),
        register('/trace', (request) => handleTrace(ctx, request)),
        register('/titles', (request) => handleTitles(ctx, request)),
        register('/export', (request) => handleExport(ctx, request)),
        register('/import', (request) => handleImport(ctx, request)),
      ];
      return () => {
        for (const dispose of disposers) {
          try { dispose(); } catch { /* 继续注销其余 */ }
        }
      };
    }, `${name}: routes`);
  } catch (error) {
    recordMountFailure('routes', error);
  }

  try { ctx.effect(() => ctx.tools.register(reportTool, { when: toolWhen }), `${name}: tool: psyche_report`); } catch (error) { recordMountFailure('tool: psyche_report', error); }
  try { ctx.effect(() => ctx.tools.register(resetTool, { when: toolWhen }), `${name}: tool: psyche_state_reset`); } catch (error) { recordMountFailure('tool: psyche_state_reset', error); }
  try { ctx.effect(() => ctx.tools.register(scheduleTool, { when: toolWhen }), `${name}: tool: psyche_schedule`); } catch (error) { recordMountFailure('tool: psyche_schedule', error); }
  try { ctx.effect(() => ctx.tools.register(eventTool, { when: toolWhen }), `${name}: tool: psyche_event`); } catch (error) { recordMountFailure('tool: psyche_event', error); }
  try { ctx.effect(() => ctx.tools.register(configTool, { when: toolWhen }), `${name}: tool: psyche_config`); } catch (error) { recordMountFailure('tool: psyche_config', error); }
  try { ctx.effect(() => ctx.tools.register(helpTool, { when: toolWhen }), `${name}: tool: psyche_help`); } catch (error) { recordMountFailure('tool: psyche_help', error); }
  try {
    ctx.effect(() => ctx.tools.register(chatSearchTool, { when: toolWhen }), `${name}: tool: psyche_chat_search`);
  } catch (error) {
    recordMountFailure('tool:psyche_chat_search', error);
  }

  try {
    ctx.effect(() => ctx.on('session/event', onSessionEvent), `${name}: session/event listener`);
  } catch (error) {
    recordMountFailure('session/event', error);
  }
  try {
    ctx.effect(() => ctx.on('agent/turn-stopping', makeTurnStopping(ctx)), `${name}: agent/turn-stopping listener`);
  } catch (error) {
    recordMountFailure('turn-stopping', error);
  }

  // /psyche 指令（P4c）：在本会话打开/关闭状态注入；白名单仍保留，仅暂停本会话。
  try {
    ctx.plugin({
      name: 'psyche-flow-command',
      inject: ['commands'],
      apply(c) {
        c.effect(() => c.commands.register({
          name: 'psyche',
          description: '心灵流动：查看状态、调试、trace/replay，或控制本会话注入',
          input: { hint: 'status|mood|verbose|schedule|diagnostics|trace [export]|replay|reset core|off|on|auto|help' },
          handler: (inv) => {
            try {
              const session = inv && inv.agent && inv.agent.session;
              const arg = String((inv && inv.rawInput) || '').trim().toLowerCase();
              const id = session && typeof session.id === 'string' ? session.id : '';
              if (id === '') return { kind: 'error', text: '无法确定当前会话' };
              if (!isWhitelisted(id, session)) return { kind: 'success', text: '本会话不在白名单内，心灵流动未生效。' };
              const st = getSessionState(id);
              const parts = arg.split(/\s+/).filter(Boolean);
              const sub = parts[0] || 'status';
              if (sub === 'help') return { kind: 'success', text: '用法：/psyche [status|mood|verbose|schedule|diagnostics|trace [export]|replay|reset core|off|on|auto]' };
              if (sub === 'trace' || sub === 'replay') {
                const frames = getScientificTrace(id, { redact: true });
                if (sub === 'trace' && parts[1] === 'export') {
                  if (frames.length === 0) return { kind: 'success', text: '暂无 trace frame。' };
                  try {
                    const archive = { format: 'psyche-flow/dsh-trace-1', redacted: true, frames };
                    verifyScientificTrace(archive);
                    const directory = join(dataDir(), 'traces');
                    mkdirSync(directory, { recursive: true, mode: 0o700 });
                    const filename = `trace-${randomUUID()}.json`;
                    writeFileSync(join(directory, filename), `${JSON.stringify(archive)}\n`, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
                    return { kind: 'success', text: `已导出 ${frames.length} 个 trace frame：psyche-flow/traces/${filename}` };
                  } catch (error) {
                    return { kind: 'error', text: `Trace export failed：${errorMessage(error)}` };
                  }
                }
                if (sub === 'replay') {
                  try { verifyScientificTrace({ format: 'psyche-flow/dsh-trace-1', frames }); return { kind: 'success', text: `Replay matched ${frames.length}/${frames.length} frames。Live state unchanged。` }; }
                  catch (error) { return { kind: 'error', text: `Replay failed：${errorMessage(error)}` }; }
                }
                return { kind: 'success', text: frames.length === 0 ? '暂无 trace frame。' : `Trace frames：${frames.length}\n${frames.slice(-8).reverse().map((frame) => `${new Date(frame.input.now).toISOString()} · ${frame.source || 'transition'} · S=${Number(frame.expected?.core?.S || 0).toFixed(1)}`).join('\n')}` };
              }
              if (sub === 'diagnostics') return { kind: 'success', text: JSON.stringify(publicDiagnostics(), null, 2) };
              if ((sub === 'reset' && parts[1] === 'core') || (sub === 'mood' && parts[1] === 'reset')) {
                const fresh = defaultSessionState(id, sessionConfigFor(st));
                st.core = fresh.core; st.bridge = null; st.lastOutput = null; st.activeEffects = [];
                st.updatedAt = Date.now(); sessionCache.set(id, st); persistSessionState(id, st);
                clearScientificTrace(id);
                return { kind: 'success', text: '已重置动态 canonical core。' };
              }
              if (sub === 'mood' || sub === 'verbose' || sub === 'schedule' || sub === 'status') {
                const view = advancedStateView(id) || st;
                const output = view.lastOutput || {};
                if (sub === 'schedule') return { kind: 'success', text: formatScheduleText(mergedSchedule(id), 'today', Date.now(), sessionConfigFor(view).timezone) || '暂无日程安排。' };
                const intensities = output.intensities || {};
                const mood = Object.entries(intensities).sort((a, b) => Number(b[1]) - Number(a[1])).slice(0, 8).map(([key, value]) => `${key} ${(Number(value) * 100).toFixed(1)}%`).join('，');
                const summary = `状态：${mood || '暂无情绪数据'}\n困倦度：${Number(output.sleepiness || 0).toFixed(2)}\n摩擦度：${Number(output.friction || 0).toFixed(2)}`;
                if (sub === 'mood') return { kind: 'success', text: summary };
                if (sub === 'verbose') return { kind: 'success', text: `${summary}\ncore：${JSON.stringify(view.core)}\nbridge：${JSON.stringify(view.bridge)}` };
                return { kind: 'success', text: summary + '\n提示：/psyche mood、/psyche verbose、/psyche schedule' };
              }
              if (arg === '') {
                return {
                  kind: 'success',
                  text: st.injectionEnabled === false
                    ? '本会话注入已关闭。用 /psyche on 重新打开。'
                    : '本会话注入已开启。用 /psyche off 可暂停。',
                };
              }
              if (arg === 'off') {
                st.injectionEnabled = false;
                sessionCache.set(id, st);
                persistSessionState(id, st);
                return { kind: 'success', text: '本会话注入已关闭。用 /psyche on 重新打开。' };
              }
              if (arg === 'on' || arg === 'auto') {
                st.injectionEnabled = true;
                sessionCache.set(id, st);
                persistSessionState(id, st);
                return { kind: 'success', text: '本会话注入已开启。' };
              }
              return { kind: 'error', text: '用法：/psyche off|on|auto（留空查看状态）' };
            } catch (error) {
              return { kind: 'error', text: `操作失败：${errorMessage(error)}` };
            }
          },
        }), 'dsh-psyche-flow: /psyche');
      },
    });
  } catch (error) {
    recordMountFailure('/psyche command', error);
  }
}

export function apply(ctx) {
  // 挂载失败只 warn，绝不把 profile 带崩（CONTRACT §6）。
  try {
    mount(ctx);
  } catch (error) {
    console.warn(`[${name}] mount failed`, error);
  }
}

/** 仅供测试使用的内部工具（MOOD-V2 §5 测试要求；运行时不承诺稳定）。 */
export const __test = { sessionConfigFor, validateSessionScopedPatch, applySessionScopedConfigPatch };
