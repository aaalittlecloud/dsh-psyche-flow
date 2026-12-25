/**
 * DSH 的 OpenClaw 科学心理内核适配层。
 *
 * DSH 只保留 canonical core、bridge 和最近一次 transition snapshot。
 * 所有状态变化都经过一次 bridge advance，渲染层只读取 snapshot。
 */
import { coreConfigFor, initialState, sanitizeState, mergeCoreConfig } from './openclaw-core.mjs';
import {
  advance as bridgeAdvance,
  activityPlan,
  emptyBridgeRuntime,
  sanitizeBridgeRuntime,
  isCueOnset,
} from './openclaw-bridge.mjs';
import { timeInZone } from './schedule.mjs';
import { scheduleIntervals } from './schedule-intervals.mjs';
import { resolvePersona } from './persona.mjs';
import { redactTraceArchive } from './trace-redaction.mjs';

export const SCIENTIFIC_EMOTION_IDS = Object.freeze([
  'joy', 'trust', 'fear', 'surprise', 'sadness', 'disgust', 'anger', 'anticipation',
]);

export const SCIENTIFIC_EMOTION_NAMES = Object.freeze({
  joy: '愉悦',
  trust: '信任',
  fear: '恐惧',
  surprise: '惊讶',
  sadness: '悲伤',
  disgust: '厌恶',
  anger: '愤怒',
  anticipation: '期待',
});

const TRACE_LIMIT = 64;
const MAX_REPLAY_FRAMES = 512;
const TRACE_BYTES = 8 * 1024 * 1024;
const traces = new Map();
function traceBytes(value) {
  return new TextEncoder().encode(JSON.stringify(value)).byteLength;
}
function traceDifference(a, b, path = 'result') {
  if (a === b) return '';
  if (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 1e-10) return '';
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return path;
  const keys = Object.keys(a); if (keys.length !== Object.keys(b).length) return path;
  for (const key of keys) { if (!(key in b)) return path; const mismatch = traceDifference(a[key], b[key], `${path}.${key}`); if (mismatch) return mismatch; }
  return '';
}

export function clearScientificTrace(sessionId) { if (sessionId) traces.delete(String(sessionId)); else traces.clear(); }
export function getScientificTrace(sessionId, options = {}) {
  const archive = { format: 'psyche-flow/dsh-trace-1', frames: (traces.get(String(sessionId)) || []).map((frame) => structuredClone(frame)) };
  return options && options.redact === true ? redactTraceArchive(archive, sessionId).frames : archive.frames;
}
export function verifyScientificTrace(archive) {
  if (!archive || archive.format !== 'psyche-flow/dsh-trace-1' || !Array.isArray(archive.frames) || archive.frames.length === 0 || archive.frames.length > MAX_REPLAY_FRAMES) throw new Error('invalid trace archive');
  if (traceBytes(archive) > TRACE_BYTES) throw new Error('trace archive too large');
  let previous = null;
  for (const frame of archive.frames) {
    const input = frame?.input; if (!input?.core || !input?.runtime || !input?.config || !Array.isArray(input.inputs) || !Number.isFinite(input.now)) throw new Error('invalid trace frame');
    const result = bridgeAdvance(input);
    const mismatch = traceDifference(result, frame.expected); if (mismatch) throw new Error(`trace mismatch at ${mismatch}`);
    if (previous && frame.checkpoint !== true) { const gap = traceDifference(previous.core, input.core, 'core') || traceDifference(previous.runtime, input.runtime, 'runtime'); if (gap) throw new Error(`trace discontinuity at ${gap}`); }
    previous = result;
  }
  return true;
}


function finite(value, fallback) {
  return Number.isFinite(Number(value)) ? Number(value) : fallback;
}

function canonicalConfig(config) {
  const rawPersonality = config?.core?.personality || config?.core?.persona || config?.persona || 'moderate';
  const resolved = resolvePersona(rawPersonality);
  const personality = resolved ? resolved.vector : rawPersonality;
  const age = Number.isFinite(Number(config?.age)) ? Number(config.age) : null;
  const base = coreConfigFor(personality, { age });
  const core = config?.core && typeof config.core === 'object' ? { ...config.core, ...(resolved ? { personality: resolved.vector } : {}) } : config?.core;
  return mergeCoreConfig(base, core, { age });
}

function localHour(now, timezone) {
  try {
    return timeInZone(now, timezone).hours;
  } catch {
    return new Date(now).getHours();
  }
}

export function ensureScientificState(state, config, now = Date.now()) {
  const overrides = state && state.overrides && typeof state.overrides === 'object' ? state.overrides : {};
  const effective = { ...(config || {}), ...overrides };
  effective.core = { ...(config?.core || {}), ...(overrides.core || {}) };
  for (const key of ['personality', 'dynamics', 'affect', 'sleep', 'friction']) {
    if (overrides[key] !== undefined) effective.core[key] = overrides[key];
  }
  const cfg = canonicalConfig(effective);
  const t = finite(now, Date.now());
  const core = state && state.core && typeof state.core === 'object' && !Array.isArray(state.core)
    ? sanitizeState(state.core, cfg, t)
    : initialState(cfg, t);
  const runtime = state && state.bridge && typeof state.bridge === 'object' && !Array.isArray(state.bridge)
    ? sanitizeBridgeRuntime(state.bridge, t)
    : emptyBridgeRuntime(t);
  return { cfg, core, runtime };
}

function scheduleKind(item) {
  const raw = item && typeof item.kind === 'string' ? item.kind : (item && typeof item.type === 'string' ? item.type : 'rest');
  return ({ sport: 'exercise', leisure: 'rest', normal: 'rest' })[raw] || raw;
}

/** Push exactly one DSH transition through the OpenClaw bridge. */
export function advanceScientific(state, config, inputs = [], now = Date.now(), scheduleItem = null, scheduleItems = null) {
  const t = finite(now, Date.now());
  const { cfg, core, runtime } = ensureScientificState(state, config, t);
  const local = localHour(t, config && config.timezone);
  const intensity = scheduleItem && typeof scheduleItem === 'object' ? finite(scheduleItem.intensity, 1) : 1;
  const plan = scheduleItem && typeof scheduleItem === 'object'
    ? activityPlan(scheduleKind(scheduleItem), intensity)
    : null;
  const allScheduleItems = Array.isArray(scheduleItems) ? scheduleItems
    : (Array.isArray(state?.scheduleItems) ? state.scheduleItems : []);
  const intervals = scheduleIntervals(allScheduleItems, config?.timezone, Math.min(core.sleepAt, core.driftAt), t);
  const cueOnset = !!(scheduleItem && plan?.zeitgeber && plan.cueIntensity !== 0 && isCueOnset(scheduleItem.start, local));
  const result = bridgeAdvance({
    core,
    runtime,
    config: cfg,
    inputs: Array.isArray(inputs) ? inputs : [],
    now: t,
    localHour: local,
    plan,
    ...(intervals.length ? { intervals } : {}),
    cueOnset,
    cueKey: scheduleItem && typeof scheduleItem.id === 'string' ? scheduleItem.id : null,
    loadEnabled: config?.loadEnabled === true,
    outputRates: config?.outputRates,
  });
  if (state && typeof state === 'object') {
    if (config?.traceEnabled === true && state.sessionId) {
      const rows = traces.get(String(state.sessionId)) || [];
      rows.push({ source: 'transition', input: { core, runtime, config: cfg, inputs: Array.isArray(inputs) ? inputs : [], now: t, localHour: local, plan, ...(intervals.length ? { intervals } : {}), cueOnset, cueKey: scheduleItem?.id || null, loadEnabled: config?.loadEnabled === true, outputRates: config?.outputRates }, expected: result });
      while (rows.length > TRACE_LIMIT) rows.shift();
      while (rows.length > 1 && traceBytes(rows) > TRACE_BYTES) rows.shift();
      traces.set(String(state.sessionId), rows);
    }
    state.core = result.core;
    state.bridge = result.runtime;
    state.lastOutput = {
      intensities: { ...result.output.core.intensities },
      baselines: Object.fromEntries(Object.entries(cfg.dynamics).map(([id, value]) => [id, finite(value?.baseline, 0.1)])),
      sleepiness: result.output.displaySleepiness,
      friction: finite(result.output.core.state?.friction, 0),
      coreAffect: { ...result.output.core.coreAffect },
      relation: result.output.relation || null,
      applied: Array.isArray(result.output.core.applied) ? [...result.output.core.applied] : [],
      ignored: Array.isArray(result.output.core.ignored) ? [...result.output.core.ignored] : [],
      at: t,
    };
    state.updatedAt = t;
  }
  return result;
}

export function scientificTop(intensities, limit = 3, baselines = {}) {
  const rows = SCIENTIFIC_EMOTION_IDS.map((id) => ({
    id,
    name: SCIENTIFIC_EMOTION_NAMES[id],
    value: Math.max(0, finite(intensities && intensities[id], 0)),
    baseline: Math.max(0, finite(baselines && baselines[id], 0)),
  }));
  rows.sort((a, b) => Math.abs(b.value - b.baseline) - Math.abs(a.value - a.baseline));
  return rows.slice(0, Math.max(1, Math.trunc(limit))).map((row) => ({
    ...row,
    deviation: row.value - row.baseline,
    band: row.value >= 0.8 ? '强' : row.value >= 0.6 ? '明显' : row.value >= 0.4 ? '中等' : '轻微',
  }));
}
