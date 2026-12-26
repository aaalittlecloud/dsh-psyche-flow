/**
 * dsh-psyche-flow — 配置与会话状态的路径、读写与清洗（P1 纯逻辑，CONTRACT §2/§3）。
 *
 * 数据目录：$DSH_HOME/dsh-psyche-flow（DSH_HOME 非空时），否则 ~/.dsh/dsh-psyche-flow。
 * 约定：sanitize 函数绝不 throw；写入用临时文件 + rename 原子替换；本模块不打印日志。
 */
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { sanitizeEvents } from './events.mjs';
import { coreConfigFor, initialState } from './openclaw-core.mjs';
import { DEFAULT_OUTPUT_RATES, resolveOutputRates } from './output-rates.mjs';
import { resolvePersona } from './persona.mjs';
import { sanitizeMemories, trimMemories } from './memory.mjs';
import { sanitizeScheduleItems } from './schedule.mjs';

/** 白名单会话数量上限（清洗后截断；宿主/客户端对齐用）。 */
export const MAX_WHITELIST_SESSIONS = 10;

export const DEFAULT_SCHEDULE_ITEMS = Object.freeze(
  Array.from({ length: 7 }, (_, index) => index + 1).flatMap((weekday) => [
    { id: `sleep-${weekday}`, title: 'Sleep', weekday, start: '23:00', end: '06:00', note: '', kind: 'sleep' },
    { id: `breakfast-${weekday}`, title: 'Breakfast', weekday, start: '07:30', end: '08:00', note: '', kind: 'meal' },
    { id: `lunch-${weekday}`, title: 'Lunch', weekday, start: '12:00', end: '12:30', note: '', kind: 'meal' },
    { id: `dinner-${weekday}`, title: 'Dinner', weekday, start: '18:00', end: '18:30', note: '', kind: 'meal' },
  ]),
);

/** §2 完整默认配置（深冻结，sanitizeConfig 会先深拷贝再合并）。 */
export const DEFAULTS = deepFreeze({
  version: 1,
  enabled: true,
  allSessions: false,
  trustHostSender: true,
  whitelist: [],
  timezone: 'Asia/Shanghai',
  budgetChars: 2400,
  refreshMinutes: 5,
  core: { personality: 'moderate' },
  injectionMode: 'standard',
  initialSleepiness: 0,
  age: null,
  voiceOutput: false,
  stickersOutput: false,
  /** Prompt-only guard for ordinary chat during an explicit sleep slot. */
  sleepChatGuard: false,
  hostSignalsEnabled: false,
  traceEnabled: false,
  loadEnabled: false,
  outputRates: DEFAULT_OUTPUT_RATES,
  randomEventsEnabled: true,
  randomEvents: [
    { id: 'good-sleep', name: '睡了个好觉', text: '昨晚睡得很好，今天精神不错。', cron: '0 7 * * *', probability: 0.6, cooldownDays: 1, durationMinutes: 1440, exclusiveGroup: '', emotionDelta: { joy: 0.15, sadness: -0.15 }, sleepinessDelta: -25 },
    { id: 'nightmare', name: '做了个噩梦', text: '昨晚做了噩梦，有点心神不宁。', cron: '0 3 * * *', probability: 0.4, cooldownDays: 2, durationMinutes: 1440, exclusiveGroup: '', emotionDelta: { fear: 0.2, sadness: 0.1 }, sleepinessDelta: 5 },
    { id: 'small-joy', name: '遇到开心的小事', text: '今天遇到了让人开心的小事。', cron: '0 12 * * *', probability: 0.5, cooldownDays: 1, durationMinutes: 1440, exclusiveGroup: '', emotionDelta: { joy: 0.2, sadness: -0.2 }, sleepinessDelta: 0 },
  ],
  memory: {
    enabled: true, scientificEnabled: true, halfLifeDays: 30, maxRecall: 3, maxRecallChars: 300, dailyQuota: 8,
    autoExtract: false, provider: '', model: '', recallDebounceMinutes: 30,
  },
  injection: { toolHint: true },
  persona: '以自然、简洁、真诚的方式回应，依据当前任务和上下文调整语气与节奏。',
  personaEnabled: true,
  /** Optional fictional-character style prompt, disabled unless explicitly enabled. */
  characterPromptEnabled: false,
});

/** 数值钳制：非有限数返回 min；min>max 自动交换。 */
export function clamp(v, min, max) {
  const n = Number(v);
  if (!Number.isFinite(n)) return min;
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  return Math.min(hi, Math.max(lo, n));
}

/** 数值字段：非有限数回退默认值，否则钳制到 [min,max]。 */
function num(v, def, min, max) {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return clamp(n, min, max);
}

function deepClone(value) {
  if (Array.isArray(value)) return value.map(deepClone);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = deepClone(v);
    return out;
  }
  return value;
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

/** 时区字符串合法性验证（Intl 校验，非法返回 false）。 */
function isValidTimezone(tz) {
  if (typeof tz !== 'string' || tz.trim() === '') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** 数据根目录。 */
export function dataDir() {
  const home = process.env.DSH_HOME;
  if (home && String(home).trim() !== '') return path.join(String(home), 'dsh-psyche-flow');
  return path.join(os.homedir(), '.dsh', 'dsh-psyche-flow');
}

/** 配置文件路径。 */
export function configFile() {
  return path.join(dataDir(), 'config.json');
}

/** 日程文件路径。 */
export function scheduleFile() {
  return path.join(dataDir(), 'schedule.json');
}

/**
 * 会话状态文件路径：文件名 = id 去 /[^a-zA-Z0-9._-]/g→'_' 后截断 120 字符。
 */
export function sessionFile(sessionId) {
  const clean = String(sessionId ?? '').replace(/[^a-zA-Z0-9._-]/g, '_');
  const name = [...clean].slice(0, 120).join('');
  return path.join(dataDir(), 'sessions', `${name}.json`);
}

/**
 * 读 JSON：文件不存在返回 fallback；解析失败将文件重命名为 <原路径>.corrupt-<ts> 后返回 fallback。
 */
export function loadJson(file, fallback) {
  try {
    if (!fs.existsSync(file)) return fallback;
    const raw = fs.readFileSync(file, 'utf8');
    try {
      return JSON.parse(raw);
    } catch {
      try {
        fs.renameSync(file, `${file}.corrupt-${Date.now()}`);
      } catch {
        /* 备份失败忽略 */
      }
      return fallback;
    }
  } catch {
    return fallback;
  }
}

/** 写 JSON：临时文件 + rename 原子替换；任何失败返回 false。 */
export function saveJson(file, value) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp-${crypto.randomUUID()}`;
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
    fs.renameSync(tmp, file);
    return true;
  } catch {
    return false;
  }
}

/** 清洗 OpenClaw core 配置。 */
export function sanitizeCoreConfig(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const rawPersonality = r.personality ?? r.persona;
  const resolved = resolvePersona(rawPersonality);
  const personality = resolved ? resolved.vector : 'moderate';
  const out = { personality, ...(typeof rawPersonality === 'string' && resolved ? { personaId: rawPersonality.trim(), personaLabel: resolved.label } : {}) };
  for (const key of ['dynamics', 'affect', 'sleep', 'friction']) {
    if (r[key] && typeof r[key] === 'object' && !Array.isArray(r[key])) out[key] = deepClone(r[key]);
  }
  return out;
}

/**
 * 深合并 DEFAULTS 并清洗：未知字段丢弃、缺省字段补默认、数值钳制、version 恒写 1。
 */
export function sanitizeConfig(raw) {
  const r = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  const base = deepClone(DEFAULTS);
  const out = { ...base };

  out.version = 1;
  out.enabled = typeof r.enabled === 'boolean' ? r.enabled : base.enabled;
  out.allSessions = typeof r.allSessions === 'boolean' ? r.allSessions : base.allSessions;
  out.trustHostSender = typeof r.trustHostSender === 'boolean' ? r.trustHostSender : base.trustHostSender;
  out.randomEventsEnabled = typeof r.randomEventsEnabled === 'boolean' ? r.randomEventsEnabled : base.randomEventsEnabled;
  out.injectionMode = ['lean', 'standard', 'max'].includes(r.injectionMode) ? r.injectionMode : base.injectionMode;
  out.initialSleepiness = Math.round(num(r.initialSleepiness, base.initialSleepiness, 0, 100));
  out.age = r.age === null ? null : (Number.isFinite(Number(r.age)) && Number(r.age) >= 1 && Number(r.age) <= 120 ? Math.round(Number(r.age)) : base.age);
  for (const key of ['voiceOutput', 'stickersOutput', 'sleepChatGuard', 'hostSignalsEnabled', 'traceEnabled', 'loadEnabled']) out[key] = typeof r[key] === 'boolean' ? r[key] : base[key];
  out.outputRates = resolveOutputRates(r, base.outputRates);

  // whitelist：string[] 去重去空，截断到最多 MAX_WHITELIST_SESSIONS 个
  if (Array.isArray(r.whitelist)) {
    const seen = new Set();
    out.whitelist = [];
    for (const item of r.whitelist) {
      if (typeof item !== 'string') continue;
      const s = item.trim();
      if (!s || seen.has(s)) continue;
      seen.add(s);
      out.whitelist.push(s);
      if (out.whitelist.length >= MAX_WHITELIST_SESSIONS) break;
    }
  }

  out.timezone = isValidTimezone(r.timezone) ? String(r.timezone).trim() : 'Asia/Shanghai';
  const modeBudget = { lean: 1200, standard: 2400, max: 6000 }[out.injectionMode] || base.budgetChars;
  out.budgetChars = Math.round(num(r.budgetChars, modeBudget, 200, 6000));
  out.refreshMinutes = Math.round(num(r.refreshMinutes, base.refreshMinutes, 1, 60));

  out.core = sanitizeCoreConfig(r.core);
  out.randomEvents = Array.isArray(r.randomEvents) ? sanitizeEvents(r.randomEvents) : deepClone(base.randomEvents);

  // memory 子配置（无独立 sanitize 函数，此处按字段钳制）
  const m = (r.memory && typeof r.memory === 'object' && !Array.isArray(r.memory)) ? r.memory : {};
  out.memory = {
    enabled: typeof m.enabled === 'boolean' ? m.enabled : base.memory.enabled,
    halfLifeDays: num(m.halfLifeDays, base.memory.halfLifeDays, 1, 365),
    maxRecall: Math.round(num(m.maxRecall, base.memory.maxRecall, 0, 20)),
    maxRecallChars: Math.round(num(m.maxRecallChars, base.memory.maxRecallChars, 50, 2000)),
    dailyQuota: Math.round(num(m.dailyQuota, base.memory.dailyQuota, 0, 100)),
    autoExtract: typeof m.autoExtract === 'boolean' ? m.autoExtract : base.memory.autoExtract,
    provider: typeof m.provider === 'string' ? m.provider.trim().slice(0, 200) : base.memory.provider,
    model: typeof m.model === 'string' ? m.model.trim().slice(0, 200) : base.memory.model,
    recallDebounceMinutes: Math.round(num(m.recallDebounceMinutes, base.memory.recallDebounceMinutes, 1, 1440)),
    scientificEnabled: m.scientificEnabled !== false,
  };

  const inj = (r.injection && typeof r.injection === 'object' && !Array.isArray(r.injection)) ? r.injection : {};
  out.injection = {
    toolHint: typeof inj.toolHint === 'boolean' ? inj.toolHint : base.injection.toolHint,
  };

  // persona：用户自定义表达说明——留空即默认（非字符串或 trim 后为空 → 默认文本），否则按字符截断 2000
  if (typeof r.persona === 'string' && r.persona.trim() !== '') {
    out.persona = [...r.persona].slice(0, 2000).join('');
  } else {
    out.persona = base.persona;
  }
  // personaEnabled：人格开关（非布尔回 true；是否注入由宿主按此开关决定）
  out.personaEnabled = typeof r.personaEnabled === 'boolean' ? r.personaEnabled : base.personaEnabled;
  // characterPromptEnabled：角色风格提示开关，默认关闭，避免角色叙事改变默认行为。
  out.characterPromptEnabled = typeof r.characterPromptEnabled === 'boolean'
    ? r.characterPromptEnabled
    : base.characterPromptEnabled;
  // 角色提示属于人格注入的子层。关闭人格注入时，角色提示也必须关闭，
  // 这样配置文件、面板和运行时不会出现“看似关闭、实际仍注入”的分裂状态。
  if (out.personaEnabled !== true) out.characterPromptEnabled = false;

  return out;
}

/** 读并清洗配置。 */
export function loadConfig() {
  return sanitizeConfig(loadJson(configFile(), null));
}

/** 清洗后原子写配置。 */
export function saveConfig(config) {
  return saveJson(configFile(), sanitizeConfig(config));
}

/** 清洗日程文档 → {version:1, items}。 */
export function sanitizeScheduleDoc(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { version: 1, items: sanitizeScheduleItems(DEFAULT_SCHEDULE_ITEMS) };
  return { version: 1, items: sanitizeScheduleItems(raw.items) };
}

/** 读并清洗日程。 */
export function loadSchedule() {
  return sanitizeScheduleDoc(loadJson(scheduleFile(), null));
}

/** 清洗后原子写日程。 */
export function saveSchedule(doc) {
  return saveJson(scheduleFile(), sanitizeScheduleDoc(doc));
}

/** Canonical session state factory. */
export function defaultSessionState(sessionId, config = DEFAULTS) {
  const now = Date.now();
  const personality = config?.core?.personality || config?.core?.persona || config?.persona || 'moderate';
  const age = config?.age === null || config?.age === undefined
    ? null
    : (Number.isFinite(Number(config.age)) ? Number(config.age) : null);
  const coreConfig = coreConfigFor(personality, { age });
  const core = initialState(coreConfig, now);
  if (Number.isFinite(Number(config?.initialSleepiness))) core.S = Math.max(coreConfig.sleep.floor, Math.min(coreConfig.sleep.ceiling, Number(config.initialSleepiness)));
  return {
    version: 1, sessionId: String(sessionId ?? ''), updatedAt: now,
    core, bridge: null, lastOutput: null, recentRuns: [],
    activeEffects: [], eventLastHit: {}, eventLastMinute: {}, lastRecallAt: 0,
    persona: '', personaSource: 'manual', personaEnabled: config?.personaEnabled !== false,
    characterPromptEnabled: config?.characterPromptEnabled === true,
    injectionEnabled: true,
    randomEventsEnabled: config?.randomEventsEnabled === true,
    randomEvents: Array.isArray(config?.randomEvents) ? deepClone(config.randomEvents) : deepClone(DEFAULTS.randomEvents),
    overrides: {}, seenSignals: {}, scheduleItems: [], episodic: { enabled: true, threshold: 800, maxDayChars: 2000, maxTotalChars: 4000, tauDays: 30, minRatio: 0.1 },
    episodes: [], dayDraft: '', dayISO: '', lastCompressDayISO: '', memories: [],
    memoryQuotaUsedDay: '', memoryQuotaUsed: 0,
  };
}

/** 清洗 canonical 会话状态，丢弃旧情绪、困倦和关系顶层字段。 */
export function sanitizeSessionState(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const now = Date.now();
  const fallback = defaultSessionState(r.sessionId ?? '');
  const activeEffects = Array.isArray(r.activeEffects) ? r.activeEffects.filter((e) => e && typeof e === 'object').slice(0, 100).map((e) => ({
    eventId: typeof e.eventId === 'string' ? e.eventId : typeof e.id === 'string' ? e.id : '',
    id: typeof e.id === 'string' ? e.id : crypto.randomUUID(),
    name: typeof e.name === 'string' ? e.name : '', text: typeof e.text === 'string' ? e.text : '',
    endsAt: Number.isFinite(e.endsAt) ? e.endsAt : now,
  })) : [];
  const eventLastHit = {};
  if (r.eventLastHit && typeof r.eventLastHit === 'object' && !Array.isArray(r.eventLastHit)) {
    for (const [k, v] of Object.entries(r.eventLastHit).slice(0, 200)) if (Number.isFinite(Number(v))) eventLastHit[k] = Number(v);
  }
  const eventLastMinute = {};
  if (r.eventLastMinute && typeof r.eventLastMinute === 'object' && !Array.isArray(r.eventLastMinute)) {
    for (const [k, v] of Object.entries(r.eventLastMinute).slice(0, 200)) if (typeof v === 'string' && v.trim()) eventLastMinute[k] = v.trim();
  }
  const recentRuns = Array.isArray(r.recentRuns)
    ? r.recentRuns.filter((value) => typeof value === 'string' && value.trim() !== '').map((value) => value.trim()).slice(-128)
    : [];
  let memories = sanitizeMemories(r.memories);
  if (memories.length > 500) memories = trimMemories(memories, now, 30, 500);
  const epRaw = r.episodic && typeof r.episodic === 'object' && !Array.isArray(r.episodic) ? r.episodic : {};
  const episodic = { enabled: epRaw.enabled !== false, threshold: Math.round(num(epRaw.threshold, 800, 100, 5000)), maxDayChars: Math.round(num(epRaw.maxDayChars, 2000, 200, 4000)), maxTotalChars: Math.round(num(epRaw.maxTotalChars, 4000, 500, 8000)), tauDays: Math.round(num(epRaw.tauDays, 30, 1, 365)), minRatio: num(epRaw.minRatio, 0.1, 0.05, 1) };
  const episodes = Array.isArray(r.episodes) ? r.episodes.filter((e) => e && typeof e === 'object' && /^\d{4}-\d{2}-\d{2}$/.test(e.dayISO || '')).slice(0, 365).map((e) => ({ ...e })) : [];
  return {
    version: 1, sessionId: typeof r.sessionId === 'string' ? r.sessionId : fallback.sessionId,
    updatedAt: Number.isFinite(r.updatedAt) ? r.updatedAt : now,
    core: r.core && typeof r.core === 'object' && !Array.isArray(r.core) ? deepClone(r.core) : deepClone(fallback.core),
    bridge: r.bridge && typeof r.bridge === 'object' && !Array.isArray(r.bridge) ? deepClone(r.bridge) : null,
    lastOutput: r.lastOutput && typeof r.lastOutput === 'object' && !Array.isArray(r.lastOutput) ? deepClone(r.lastOutput) : null,
    recentRuns,
    activeEffects, eventLastHit, eventLastMinute, lastRecallAt: Number.isFinite(r.lastRecallAt) && r.lastRecallAt > 0 ? r.lastRecallAt : 0,
    persona: typeof r.persona === 'string' ? [...r.persona.trim()].slice(0, 2000).join('') : '',
    personaSource: r.personaSource === 'character' ? 'character' : 'manual',
    personaEnabled: typeof r.personaEnabled === 'boolean' ? r.personaEnabled : true,
    characterPromptEnabled: typeof r.characterPromptEnabled === 'boolean' ? r.characterPromptEnabled : false,
    injectionEnabled: typeof r.injectionEnabled === 'boolean' ? r.injectionEnabled : true,
    randomEventsEnabled: typeof r.randomEventsEnabled === 'boolean' ? r.randomEventsEnabled : true,
    randomEvents: Array.isArray(r.randomEvents) ? sanitizeEvents(r.randomEvents) : deepClone(fallback.randomEvents),
    overrides: r.overrides && typeof r.overrides === 'object' && !Array.isArray(r.overrides) ? deepClone(r.overrides) : {},
    seenSignals: r.seenSignals && typeof r.seenSignals === 'object' && !Array.isArray(r.seenSignals) ? deepClone(r.seenSignals) : {},
    scheduleItems: sanitizeScheduleItems(r.scheduleItems), episodic, episodes,
    dayDraft: typeof r.dayDraft === 'string' ? [...r.dayDraft].slice(0, 3000).join('') : '',
    dayISO: typeof r.dayISO === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.dayISO) ? r.dayISO : '',
    lastCompressDayISO: typeof r.lastCompressDayISO === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.lastCompressDayISO) ? r.lastCompressDayISO : '',
    memories, memoryQuotaUsedDay: typeof r.memoryQuotaUsedDay === 'string' ? r.memoryQuotaUsedDay : '',
    memoryQuotaUsed: Math.max(0, Math.round(num(r.memoryQuotaUsed, 0, 0, 1e9))),
  };
}

/** 读会话状态；文件不存在返回默认状态；文件内缺 sessionId 时回填传入 id。 */
export function loadSessionState(sessionId) {
  const parsed = loadJson(sessionFile(sessionId), null);
  const state = sanitizeSessionState(parsed);
  if (!state.sessionId) state.sessionId = String(sessionId ?? '');
  return state;
}

/** 清洗后原子写会话状态。 */
export function saveSessionState(sessionId, state) {
  const cleaned = sanitizeSessionState(state);
  if (!cleaned.sessionId) cleaned.sessionId = String(sessionId ?? '');
  return saveJson(sessionFile(sessionId), cleaned);
}
