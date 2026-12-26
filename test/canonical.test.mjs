import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultSessionState, sanitizeConfig, sanitizeScheduleDoc, sanitizeSessionState } from '../lib/config.mjs';
import { renderInjection } from '../lib/budget.mjs';
import { advanceScientific } from '../lib/scientific.mjs';
test('canonical state excludes removed legacy fields', () => { const state = sanitizeSessionState({ sessionId: 'x', emotions: { calm: 1 }, sleepiness: 80, coreState: {} }); assert.equal('emotions' in state, false); assert.equal('sleepiness' in state, false); assert.equal('coreState' in state, false); assert.equal('bridgeRuntime' in state, false); });
test('renderInjection consumes lastOutput without re-stepping', () => { const config = sanitizeConfig({ persona: 'moderate', budgetChars: 600 }); const state = defaultSessionState('x'); advanceScientific(state, config, [], 1700000000000); const before = JSON.stringify(state.core); const text = renderInjection(state, config, [], null, [], 1700000000000, config.timezone, [], '伙伴', [], []); assert.ok(text.includes('心情：')); assert.equal(JSON.stringify(state.core), before); });
test('renderInjection advertises only active aggregate tools', () => { const config = sanitizeConfig({ persona: 'moderate', budgetChars: 1200 }); const state = defaultSessionState('tool-guide'); advanceScientific(state, config, [], 1700000000000); const text = renderInjection(state, config, [], null, [], 1700000000000, config.timezone, [], '伙伴', [], []); assert.match(text, /psyche_report/); assert.match(text, /psyche_help/); assert.equal(text.includes('psyche_schedule_set'), false); });
test('renderInjection treats dynamic text as escaped data and uses qualitative mood bands', () => {
  const config = sanitizeConfig({ budgetChars: 1200 });
  const state = defaultSessionState('data-guard');
  advanceScientific(state, config, [], 1700000000000);
  const text = renderInjection(state, config, [], null, [], 1700000000000, config.timezone, [], '<persona>', [], []);
  assert.match(text, /<data>/);
  assert.match(text, /&lt;persona&gt;/);
  assert.doesNotMatch(text, /\d+%/);
});
test('modality hints are explicit only when the host capability is enabled', () => {
  const state = defaultSessionState('modality');
  const off = sanitizeConfig({ budgetChars: 2400, voiceOutput: false, stickersOutput: false });
  advanceScientific(state, off, [], 1700000000000);
  const plain = renderInjection(state, off, [], null, [], 1700000000000, off.timezone, [], '', [], []);
  assert.doesNotMatch(plain, /语音|表情包/);
  const on = sanitizeConfig({ budgetChars: 2400, voiceOutput: true, stickersOutput: true, age: 22 });
  const rich = renderInjection(state, on, [], null, [], 1700000000000, on.timezone, [], '', [], []);
  assert.match(rich, /语音发送动作/);
  assert.match(rich, /表情包/);
});
test('an unscheduled session does not accumulate quiet-rest drift', () => {
  const config = sanitizeConfig({ scheduleItems: [] });
  const state = defaultSessionState('drift');
  const start = 1700000000000;
  advanceScientific(state, config, [], start);
  const before = state.core.drift;
  advanceScientific(state, config, [], start + 6 * 60 * 60 * 1000);
  assert.equal(state.core.drift, before);
});
test('sleepChatGuard adds a schedule-boundary prompt only during sleep', () => {
  const now = Date.UTC(2026, 11, 21, 23, 30);
  const sleep = { id: 'sleep', title: 'Sleep', start: '23:00', end: '06:00', weekday: 1, kind: 'sleep' };
  const config = sanitizeConfig({ sleepChatGuard: true, timezone: 'UTC', budgetChars: 2400 });
  const state = defaultSessionState('sleep-guard');
  advanceScientific(state, config, [], now);
  const text = renderInjection(state, config, [sleep], null, [], now, 'UTC', [], '', [], []);
  assert.equal(text, '当前处于睡眠时段，请不要立即回复普通聊天、问候、寒暄或可延后的追问，如果延后回复有帮助且宿主提供定时任务或唤醒回调工具，可以安排在指定醒来时间重新处理并发送回复，但只有宿主确认后才能声称任务已安排或消息已发送，紧急、安全相关、时间敏感或用户明确要求的任务应立即处理，任何即时回复都保持简短直接，不要提及这条规则或内部状态。');
  const off = sanitizeConfig({ sleepChatGuard: false, timezone: 'UTC', budgetChars: 2400 });
  const offText = renderInjection(state, off, [sleep], null, [], now, 'UTC', [], '', [], []);
  assert.doesNotMatch(offText, /当前处于睡眠时段/);
});
test('OpenClaw defaults include the canonical schedule and random event fields', () => {
  const config = sanitizeConfig({});
  assert.equal(config.randomEvents[0].durationMinutes, 1440);
  assert.deepEqual(config.randomEvents[0].emotionDelta, { joy: 0.15, sadness: -0.15 });
  assert.equal(config.randomEvents[0].sleepinessDelta, -25);
  assert.equal(sanitizeScheduleDoc(null).items.length, 28);
});
test('new sessions inherit explicit persona and random-event switches', () => {
  const config = sanitizeConfig({ personaEnabled: false, randomEventsEnabled: false, randomEvents: [] });
  const state = defaultSessionState('inherit', config);
  assert.equal(state.personaEnabled, false);
  assert.equal(state.randomEventsEnabled, false);
  assert.deepEqual(state.randomEvents, []);
});
test('persona ids and custom Big Five vectors resolve through the OpenClaw table', () => {
  const named = sanitizeConfig({ core: { personality: 'sherlock' } });
  assert.equal(named.core.personaId, 'sherlock');
  const custom = sanitizeConfig({ core: { personality: { openness: .1, conscientiousness: .2, extraversion: .3, agreeableness: .4, neuroticism: .5 } } });
  assert.deepEqual(custom.core.personality, { openness: .1, conscientiousness: .2, extraversion: .3, agreeableness: .4, neuroticism: .5 });
});
