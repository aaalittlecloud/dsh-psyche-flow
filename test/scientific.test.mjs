import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultSessionState, sanitizeConfig } from '../lib/config.mjs';
import {
  advanceScientific,
  SCIENTIFIC_EMOTION_IDS,
} from '../lib/scientific.mjs';

test('科学适配层：使用 OpenClaw 八维情绪与 v4 bridge runtime', () => {
  const state = defaultSessionState('scientific-1');
  const config = sanitizeConfig({ persona: 'moderate' });
  const now = 1_700_000_000_000;
  const result = advanceScientific(state, config, [{
    kind: 'appraisal',
    appraisal: { goalImpact: 0.8, relevance: 1, certainty: 0.9, control: 0.5, agency: 'other' },
  }], now);

  assert.deepEqual(Object.keys(state.lastOutput.intensities), SCIENTIFIC_EMOTION_IDS);
  assert.equal(state.bridge.version, 4);
  assert.equal(typeof state.core.logits.joy, 'number');
  assert.equal(typeof state.core.friction, 'number');
  assert.deepEqual(result.output.core.intensities, state.lastOutput.intensities);
  assert.equal(state.bridge.relations && typeof state.bridge.relations, 'object');
});

test('科学适配层：关系事件与睡眠状态在同一次 transition 中推进', () => {
  const state = defaultSessionState('scientific-2');
  const config = sanitizeConfig({ persona: 'reactive' });
  const now = 1_700_000_000_000;
  const result = advanceScientific(state, config, [
    { kind: 'relationDefine', partnerId: 'p1', label: '朋友' },
    { kind: 'relationEvent', partnerId: 'p1', type: 'support', intensity: 0.8 },
  ], now, { id: 'sleep-1', kind: 'sleep' });

  assert.equal(result.runtime.activePartnerId, 'p1');
  assert.ok(result.runtime.relations.p1);
  assert.equal(result.events.some((event) => event.kind === 'sleepTarget'), true);
  assert.ok(state.lastOutput.sleepiness >= 0);
});
