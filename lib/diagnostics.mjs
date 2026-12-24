/**
 * Bounded per-session observability for the DSH host adapter.
 *
 * This mirrors OpenClaw's per-agent diagnostics shape while keeping DSH's
 * existing panel diagnostics separate. It never stores message text or raw
 * host identifiers beyond the session key supplied by the host.
 */

const SIGNAL_KINDS = Object.freeze(['toolFailure', 'toolSuccess', 'deliveryFailure', 'deliverySuccess']);
const MAX_AGENTS = 64;
const MAX_RECORDS = 16;

function emptySignals() {
  return {
    buffered: 0,
    consumed: 0,
    deduped: 0,
    byKind: Object.fromEntries(SIGNAL_KINDS.map((kind) => [kind, 0])),
    recent: [],
  };
}

function emptyStress() {
  return { doses: 0, totalLevel: 0, recent: [] };
}

function emptyAgent() {
  return {
    requests: { attached: 0, present: 0, unmatched: 0 },
    signals: emptySignals(),
    stress: emptyStress(),
    injections: [],
    lastInjectionAt: 0,
  };
}

function cleanAgentId(value) {
  const id = typeof value === 'string' ? value.trim() : '';
  return id === '' ? '' : id.slice(0, 200);
}

function cloneAgent(value) {
  return {
    requests: { ...value.requests },
    signals: {
      ...value.signals,
      byKind: { ...value.signals.byKind },
      recent: value.signals.recent.map((row) => ({ ...row })),
    },
    stress: {
      ...value.stress,
      recent: value.stress.recent.map((row) => ({ ...row })),
    },
    injections: value.injections.map((row) => ({ ...row })),
    lastInjectionAt: value.lastInjectionAt,
  };
}

export function createAgentDiagnostics() {
  const agents = new Map();

  function get(agentId) {
    const id = cleanAgentId(agentId);
    if (id === '') return null;
    let value = agents.get(id);
    if (!value) {
      if (agents.size >= MAX_AGENTS) agents.delete(agents.keys().next().value);
      value = emptyAgent();
      agents.set(id, value);
    } else {
      agents.delete(id);
      agents.set(id, value);
    }
    return value;
  }

  function noteRequest(agentId, status) {
    const value = get(agentId);
    if (!value || !Object.hasOwn(value.requests, status)) return;
    value.requests[status] += 1;
  }

  function noteBuffered(agentId, kind) {
    const value = get(agentId);
    if (!value || !SIGNAL_KINDS.includes(kind)) return;
    value.signals.buffered += 1;
    value.signals.byKind[kind] += 1;
  }

  function noteConsumed(agentId, consumed, deduped) {
    const value = get(agentId);
    if (!value) return;
    if (Number.isFinite(consumed)) value.signals.consumed += Math.max(0, Math.round(consumed));
    if (Number.isFinite(deduped)) value.signals.deduped += Math.max(0, Math.round(deduped));
  }

  function noteSignalOutcome(agentId, kind, dose, status, at = Date.now()) {
    const value = get(agentId);
    if (!value || !SIGNAL_KINDS.includes(kind) || !['consumed', 'deduped'].includes(status)) return;
    value.signals.recent.unshift({
      at: Number.isFinite(at) ? at : Date.now(),
      kind,
      dose: Number.isFinite(dose) ? Math.max(0, Math.round(dose * 1000) / 1000) : 0,
      status,
    });
    value.signals.recent.length = Math.min(value.signals.recent.length, MAX_RECORDS);
  }

  function noteStressDose(agentId, level, source = 'self', at = Date.now()) {
    const value = get(agentId);
    if (!value || !['self', 'host'].includes(source)) return;
    const clean = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0;
    value.stress.doses += 1;
    value.stress.totalLevel = Math.round((value.stress.totalLevel + clean) * 1000) / 1000;
    value.stress.recent.unshift({
      at: Number.isFinite(at) ? at : Date.now(),
      level: Math.round(clean * 1000) / 1000,
      source,
    });
    value.stress.recent.length = Math.min(value.stress.recent.length, MAX_RECORDS);
  }

  function noteInjection(agentId, chars, mode, limit, at = Date.now()) {
    const value = get(agentId);
    if (!value) return;
    const row = {
      at: Number.isFinite(at) ? at : Date.now(),
      chars: Number.isFinite(chars) ? Math.max(0, Math.round(chars)) : 0,
      mode: typeof mode === 'string' ? mode : 'standard',
      limit: Number.isFinite(limit) ? Math.max(0, Math.round(limit)) : 0,
    };
    value.injections.unshift(row);
    value.injections.length = Math.min(value.injections.length, MAX_RECORDS);
    value.lastInjectionAt = row.at;
  }

  function forAgent(agentId) {
    const value = agents.get(cleanAgentId(agentId));
    return value ? cloneAgent(value) : emptyAgent();
  }

  function all() {
    const out = {};
    for (const [id, value] of agents) out[id] = cloneAgent(value);
    return out;
  }

  function clear(agentId) {
    if (agentId === undefined) agents.clear();
    else agents.delete(cleanAgentId(agentId));
  }

  return Object.freeze({ noteRequest, noteBuffered, noteConsumed, noteSignalOutcome, noteStressDose, noteInjection, forAgent, all, clear });
}

export { SIGNAL_KINDS };
