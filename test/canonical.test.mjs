import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultSessionState, sanitizeConfig, sanitizeScheduleDoc, sanitizeSessionState } from '../lib/config.mjs';
import { renderInjection } from '../lib/budget.mjs';
import { advanceScientific } from '../lib/scientific.mjs';
test('canonical state excludes removed legacy fields', () => { const state = sanitizeSessionState({ sessionId: 'x', emotions: { calm: 1 }, sleepiness: 80, coreState: {} }); assert.equal('emotions' in state, false); assert.equal('sleepiness' in state, false); assert.equal('coreState' in state, false); assert.equal('bridgeRuntime' in state, false); });
test('renderInjection consumes lastOutput without re-stepping', () => { const config = sanitizeConfig({ persona: 'moderate', budgetChars: 600 }); const state = defaultSessionState('x'); advanceScientific(state, config, [], 1700000000000); const before = JSON.stringify(state.core); const text = renderInjection(state, config, [], null, [], 1700000000000, config.timezone, [], '伙伴', [], []); assert.ok(text.includes('心情：')); assert.equal(JSON.stringify(state.core), before); });
test('renderInjection advertises only active aggregate tools', () => { const config = sanitizeConfig({ persona: 'moderate', budgetChars: 1200 }); const state = defaultSessionState('tool-guide'); advanceScientific(state, config, [], 1700000000000); const text = renderInjection(state, config, [], null, [], 1700000000000, config.timezone, [], '伙伴', [], []); assert.match(text, /psyche_report/); assert.match(text, /psyche_help/); assert.equal(text.includes('psyche_schedule_set'), false); });
test('OpenClaw defaults include the canonical schedule and random event fields', () => {
  const config = sanitizeConfig({});
  assert.equal(config.randomEvents[0].durationMinutes, 1440);
  assert.deepEqual(config.randomEvents[0].emotionDelta, { joy: 0.15, sadness: -0.15 });
  assert.equal(config.randomEvents[0].sleepinessDelta, -25);
  assert.equal(sanitizeScheduleDoc(null).items.length, 28);
});
test('persona ids and custom Big Five vectors resolve through the OpenClaw table', () => {
  const named = sanitizeConfig({ core: { personality: 'sherlock' } });
  assert.equal(named.core.personaId, 'sherlock');
  const custom = sanitizeConfig({ core: { personality: { openness: .1, conscientiousness: .2, extraversion: .3, agreeableness: .4, neuroticism: .5 } } });
  assert.deepEqual(custom.core.personality, { openness: .1, conscientiousness: .2, extraversion: .3, agreeableness: .4, neuroticism: .5 });
});
