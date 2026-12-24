/** Redact trace identifiers while keeping the archive replayable. */
import { createHmac, randomBytes } from 'node:crypto';
import { modelForLabel } from './openclaw-bridge.mjs';

const keys = new Map();

function keyFor(sessionId) {
  const id = String(sessionId ?? '');
  let key = keys.get(id);
  if (!key) {
    key = randomBytes(32);
    keys.set(id, key);
    if (keys.size > 64) keys.delete(keys.keys().next().value);
  }
  return key;
}

function aliasOf(key, id, prefix = 'p') {
  return `${prefix}${createHmac('sha256', key).update(String(id)).digest('hex').slice(0, 16)}`;
}

function clone(value) {
  return value && typeof value === 'object' ? structuredClone(value) : value;
}

function redactRuntime(runtime, key) {
  const out = clone(runtime) || {};
  const relations = {};
  for (const relation of Object.values(out.relations || {})) {
    if (!relation || typeof relation !== 'object') continue;
    const raw = String(relation.partnerId ?? '');
    if (!raw) continue;
    const partnerId = aliasOf(key, raw);
    relations[partnerId] = { ...relation, partnerId, label: '' };
  }
  out.relations = relations;
  out.activePartnerId = out.activePartnerId ? aliasOf(key, out.activePartnerId) : null;
  out.cueAt = Object.fromEntries(Object.entries(out.cueAt || {}).map(([id, value]) => [aliasOf(key, id, 'c'), value]));
  return out;
}

function redactRelationOutput(value, key) {
  if (!value || typeof value !== 'object') return value;
  return { ...value, partnerId: value.partnerId ? aliasOf(key, value.partnerId) : value.partnerId, label: '' };
}

function redactInput(input, key) {
  const out = clone(input) || {};
  const known = new Set(Object.keys(input?.runtime?.relations || {}));
  const rows = [];
  for (const item of Array.isArray(out.inputs) ? out.inputs : []) {
    if (!item || typeof item !== 'object' || typeof item.partnerId !== 'string') {
      rows.push(item);
      continue;
    }
    const rawId = item.partnerId;
    const partnerId = aliasOf(key, rawId);
    if (item.kind === 'relationEvent' && !known.has(rawId)) {
      rows.push({ kind: 'relationDefine', partnerId, label: '', model: item.model || modelForLabel(item.label || rawId) });
      known.add(rawId);
    }
    const next = { ...item, partnerId };
    if (next.kind === 'relationDefine') {
      next.label = '';
      if (!next.model) next.model = modelForLabel(item.label || rawId);
      known.add(rawId);
    }
    rows.push(next);
  }
  out.inputs = rows;
  out.runtime = redactRuntime(input?.runtime, key);
  if (out.cueKey) out.cueKey = aliasOf(key, out.cueKey, 'c');
  return out;
}

export function redactTraceFrame(frame, sessionId) {
  const key = keyFor(sessionId);
  const out = clone(frame) || {};
  out.input = redactInput(frame?.input, key);
  out.expected = clone(frame?.expected) || {};
  out.expected.runtime = redactRuntime(frame?.expected?.runtime, key);
  if (out.expected.output && typeof out.expected.output === 'object') {
    out.expected.output = { ...out.expected.output };
    if (out.expected.output.relation) out.expected.output.relation = redactRelationOutput(out.expected.output.relation, key);
  }
  return out;
}

export function redactTraceArchive(archive, sessionId) {
  return {
    ...clone(archive),
    redacted: true,
    frames: Array.isArray(archive?.frames) ? archive.frames.map((frame) => redactTraceFrame(frame, sessionId)) : [],
  };
}

export function clearTraceRedaction(sessionId) {
  if (sessionId === undefined) keys.clear();
  else keys.delete(String(sessionId));
}
