import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { AgentStateStore, createJsonFileBackend } from '../lib/state-store.mjs';
import { createAgentDiagnostics } from '../lib/diagnostics.mjs';
import { RunSnapshots, attachRequestPayload, snapshotText } from '../lib/request-injection.mjs';
import { defaultSessionState, sanitizeSessionState } from '../lib/config.mjs';
import { advanceScientific, getScientificTrace, verifyScientificTrace } from '../lib/scientific.mjs';
import { sanitizeConfig } from '../lib/config.mjs';

test('request injection attaches once across a nested request payload', () => {
  const payload = { body: { messages: [{ role: 'system', content: 'host rules' }] } };
  const snapshot = snapshotText('心情：平静。');
  const first = attachRequestPayload(payload, { rules: 'host rules', snapshot });
  assert.equal(first.status, 'attached');
  assert.match(payload.body.messages[0].content, /<dsh-psyche-flow>/);
  const second = attachRequestPayload(payload, { rules: 'host rules', snapshot });
  assert.equal(second.status, 'present');
  assert.equal((payload.body.messages[0].content.match(/<dsh-psyche-flow>/g) || []).length, 1);
});

test('run snapshots are frozen, bounded and keyed by session plus run', () => {
  const snapshots = new RunSnapshots();
  assert.equal(snapshots.set({ sessionId: 's1', runId: 'r1' }, { rules: 'x', snapshot: '<dsh-psyche-flow>x' }), true);
  assert.equal(snapshots.get({ sessionId: 's1', runId: 'r1' }).snapshot, '<dsh-psyche-flow>x');
  assert.equal(snapshots.get({ sessionId: 's1', runId: 'r2' }), undefined);
});

test('async state store serializes mutations and persists the newest snapshot', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-psyche-state-'));
  try {
    const store = new AgentStateStore({
      backend: createJsonFileBackend({ fileOf: (id) => join(root, `${id}.json`) }),
      sanitize: sanitizeSessionState,
      defaults: (id) => defaultSessionState(id),
    });
    await Promise.all([
      store.mutate('s1', (state) => { state.core.S += 1; }),
      store.mutate('s1', (state) => { state.core.S += 1; }),
      store.mutate('s1', (state) => { state.core.S += 1; }),
    ]);
    await store.flush('s1', 1000);
    const restarted = new AgentStateStore({
      backend: createJsonFileBackend({ fileOf: (id) => join(root, `${id}.json`) }),
      sanitize: sanitizeSessionState,
      defaults: (id) => defaultSessionState(id),
    });
    assert.equal((await restarted.get('s1')).core.S, 3);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('state cache promotes hot sessions before approximate LRU eviction', async () => {
  const records = new Map();
  for (let i = 0; i < 64; i += 1) {
    const state = defaultSessionState(`session-${i}`);
    state.core.S = 100 + i;
    records.set(`agent:session-${i}`, state);
  }
  let lookups = 0;
  const store = new AgentStateStore({
    backend: {
      lookup: async (key) => { lookups += 1; return records.get(key); },
      register: async (key, value) => { records.set(key, value); },
    },
    sanitize: sanitizeSessionState,
    defaults: (id) => defaultSessionState(id),
  });
  for (let i = 0; i < 64; i += 1) await store.get(`session-${i}`);
  await store.get('session-0');
  await store.get('session-64');
  assert.equal((await store.get('session-0')).core.S, 100);
  assert.equal(lookups, 65);
});

test('async state store commitWithRun is idempotent across store instances', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-run-state-'));
  try {
    const make = () => new AgentStateStore({
      backend: createJsonFileBackend({ fileOf: (id) => join(root, `${id}.json`) }),
      sanitize: sanitizeSessionState,
      defaults: (id) => defaultSessionState(id),
    });
    const first = make();
    const build = (state) => { state.core.S += 1; return state; };
    assert.equal(await first.commitWithRun('s1', 'run-1', build), true);
    assert.equal(await first.commitWithRun('s1', 'run-1', build), false);
    assert.equal(await first.commitWithRun('s1', 'run-2', build), true);
    const second = make();
    assert.equal(await second.commitWithRun('s1', 'run-1', build), false);
    assert.equal((await second.get('s1')).core.S, 2);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('per-agent diagnostics are bounded and text-free', () => {
  const diagnostics = createAgentDiagnostics();
  diagnostics.noteRequest('s1', 'attached');
  diagnostics.noteBuffered('s1', 'toolFailure');
  diagnostics.noteConsumed('s1', 1, 0);
  diagnostics.noteSignalOutcome('s1', 'toolFailure', 0.15, 'consumed', 10);
  diagnostics.noteStressDose('s1', 0.4, 'self', 20);
  diagnostics.noteInjection('s1', 80, 'standard', 2400, 30);
  const value = diagnostics.forAgent('s1');
  assert.equal(value.requests.attached, 1);
  assert.equal(value.signals.recent[0].kind, 'toolFailure');
  assert.equal(value.stress.recent[0].level, 0.4);
  assert.equal('text' in value.injections[0], false);
});

test('redacted trace aliases relation identifiers and still replays', () => {
  const config = sanitizeConfig({ traceEnabled: true });
  const state = defaultSessionState('trace-agent', config);
  advanceScientific(state, config, [
    { kind: 'relationDefine', partnerId: 'private-partner', label: '朋友' },
    { kind: 'relationEvent', partnerId: 'private-partner', type: 'support', intensity: 0.8 },
  ], 1700000000000);
  const frames = getScientificTrace('trace-agent', { redact: true });
  const encoded = JSON.stringify(frames);
  assert.equal(encoded.includes('private-partner'), false);
  assert.equal(frames[0].input.runtime.relations['private-partner'], undefined);
  assert.equal(verifyScientificTrace({ format: 'psyche-flow/dsh-trace-1', frames }), true);
});
