/**
 * Request-shape injection helpers for DSH.
 *
 * The normal DSH path is still a systemPrompt context provider. When a host
 * exposes llm/request middleware, these helpers can attach the same frozen
 * snapshot to the request's system/developer field without stepping state a
 * second time.
 */

export const FLOW_OPEN_TAG = '<dsh-psyche-flow>';
export const FLOW_CLOSE_TAG = '</dsh-psyche-flow>';
const MAX_RUNS = 256;
const RUN_TTL_MS = 30 * 60_000;

const record = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

function runKey(context) {
  if (!record(context)) return '';
  const sessionId = String(context.sessionId ?? context.agentId ?? '').trim();
  const runId = String(context.runId ?? '').trim();
  if (!sessionId || !runId) return '';
  return JSON.stringify([sessionId, String(context.sessionKey ?? ''), runId]);
}

export function snapshotText(text, maxChars = Infinity) {
  const raw = typeof text === 'string' ? text : '';
  if (!raw) return '';
  const wrapped = raw.includes(FLOW_OPEN_TAG) ? raw : `${FLOW_OPEN_TAG}\n${raw}\n${FLOW_CLOSE_TAG}`;
  if (!Number.isFinite(maxChars) || maxChars <= 0 || [...wrapped].length <= maxChars) return wrapped;
  const suffix = `\n${FLOW_CLOSE_TAG}`;
  const keep = Math.max(0, Math.floor(maxChars) - [...suffix].length);
  return `${[...wrapped].slice(0, keep).join('')}${suffix}`;
}

export class RunSnapshots {
  constructor() {
    this.entries = new Map();
  }

  set(context, snapshot) {
    const key = runKey(context);
    if (!key || !record(snapshot) || typeof snapshot.snapshot !== 'string' || snapshot.snapshot === '') return false;
    const now = Date.now();
    for (const [id, entry] of this.entries) {
      if (entry.expires > now) break;
      this.entries.delete(id);
    }
    this.entries.delete(key);
    if (this.entries.size >= MAX_RUNS) this.entries.delete(this.entries.keys().next().value);
    this.entries.set(key, { ...snapshot, expires: now + RUN_TTL_MS });
    return true;
  }

  get(context) {
    const key = runKey(context);
    if (!key) return undefined;
    const entry = this.entries.get(key);
    if (entry && Date.now() < entry.expires) return { rules: entry.rules, snapshot: entry.snapshot };
    this.entries.delete(key);
    return undefined;
  }

  drop(context) {
    const key = runKey(context);
    if (key) this.entries.delete(key);
  }

  clear() { this.entries.clear(); }
}

function* textFields(value, replace) {
  if (typeof value === 'string') {
    yield { text: value, replace };
    return;
  }
  if (!Array.isArray(value)) return;
  for (const [index, part] of value.entries()) {
    if (!record(part) || typeof part.text !== 'string') continue;
    if (part.type !== undefined && part.type !== 'text' && part.type !== 'input_text') continue;
    yield { text: part.text, replace: (text) => replace(value.with(index, { ...part, text })) };
  }
}

function* systemFields(payload) {
  for (const field of ['instructions', 'system']) {
    yield* textFields(payload[field], (next) => ({ ...payload, [field]: next }));
  }
  for (const field of ['messages', 'input']) {
    const rows = payload[field];
    if (!Array.isArray(rows)) continue;
    for (const [index, row] of rows.entries()) {
      if (!record(row) || (row.role !== 'system' && row.role !== 'developer')) continue;
      yield* textFields(row.content, (content) => ({ ...payload, [field]: rows.with(index, { ...row, content }) }));
    }
  }
  const instruction = payload.systemInstruction;
  if (record(instruction)) yield* textFields(instruction.parts, (parts) => ({ ...payload, systemInstruction: { ...instruction, parts } }));
}

/** Attach once. If the host has no system/developer field, return unmatched. */
export function attachSnapshot(payload, { rules = FLOW_OPEN_TAG, snapshot = '' } = {}) {
  if (!record(payload) || !snapshot || typeof snapshot !== 'string') return { status: 'unmatched' };
  let target;
  for (const field of systemFields(payload)) {
    if (field.text.includes(FLOW_OPEN_TAG)) return { status: 'present', payload };
    if (!target && ((rules && field.text.includes(rules)) || !rules)) target = field;
  }
  if (!target) return { status: 'unmatched' };
  const text = target.text.includes(snapshot) ? target.text : `${target.text}\n\n${snapshot}`;
  return { status: 'attached', payload: target.replace(text) };
}

/** Try common DSH request wrappers and mutate the root object when possible. */
export function attachRequestPayload(request, snapshot) {
  if (!record(request)) return { status: 'unmatched', payload: request };
  for (const field of ['payload', 'body', 'request']) {
    if (!record(request[field])) continue;
    const result = attachSnapshot(request[field], snapshot);
    if (result.status === 'attached') {
      request[field] = result.payload;
      return { status: result.status, payload: request };
    }
    if (result.status === 'present') return { status: result.status, payload: request };
  }
  const result = attachSnapshot(request, snapshot);
  if (result.status === 'attached') {
    for (const [key, value] of Object.entries(result.payload)) request[key] = value;
    return { status: result.status, payload: request };
  }
  return result;
}

export function requestContextOf(options) {
  if (!record(options)) return {};
  const nested = [options.payload, options.body, options.request].find(record) || {};
  const sessionId = options.sessionId ?? options.agent?.session?.id ?? options.session?.id ?? options.context?.sessionId
    ?? nested.sessionId ?? nested.agent?.session?.id ?? nested.session?.id ?? nested.context?.sessionId;
  const runId = options.runId ?? options.requestId ?? options.context?.runId ?? options.agent?.runId
    ?? nested.runId ?? nested.requestId ?? nested.context?.runId ?? nested.agent?.runId;
  return { sessionId, runId, sessionKey: options.sessionKey ?? options.context?.sessionKey ?? nested.sessionKey ?? nested.context?.sessionKey };
}
