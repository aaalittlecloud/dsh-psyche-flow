import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultSessionState, sanitizeConfig, sanitizeScheduleDoc, sanitizeSessionState } from '../lib/config.mjs';
import { __test as indexTest } from '../index.js';
import { buildInjection, renderInjection } from '../lib/budget.mjs';
import { advanceScientific } from '../lib/scientific.mjs';
import { coreConfigFor, initialState } from '../lib/openclaw-core.mjs';
import { CHARACTER_PROMPT_IDS, characterPromptFor, isCharacterPersonaId } from '../lib/character-prompts.mjs';
import { PERSONA_GROUPS } from '../lib/persona.mjs';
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
  assert.equal(text, '当前处于睡眠时段，计划在本地时间 06:00（UTC）醒来，请不要回复普通聊天，其他请求正常处理，需要时可以使用宿主定时任务在醒来后发送普通聊天回复。');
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
  assert.equal(state.personaSource, 'manual');
});
test('persona source is bounded and distinguishes generated character text from manual text', () => {
  const generated = sanitizeSessionState({ sessionId: 'character-source', persona: '角色提示', personaSource: 'character' });
  assert.equal(generated.personaSource, 'character');
  assert.equal(generated.persona, '角色提示');
  const manual = sanitizeSessionState({ sessionId: 'manual-source', persona: '自定义人格', personaSource: 'other' });
  assert.equal(manual.personaSource, 'manual');
});
test('character prompt switch is opt-in and every bundled character has a bounded prompt', () => {
  const off = sanitizeConfig({});
  assert.equal(off.characterPromptEnabled, false);
  const on = sanitizeConfig({ characterPromptEnabled: true });
  assert.equal(on.characterPromptEnabled, true);
  const state = defaultSessionState('character-switch', on);
  assert.equal(state.characterPromptEnabled, true);
  assert.deepEqual(CHARACTER_PROMPT_IDS, [...PERSONA_GROUPS.character].sort());
  for (const id of CHARACTER_PROMPT_IDS) {
    assert.equal(isCharacterPersonaId(id), true);
    const prompt = characterPromptFor(id);
    assert.ok(prompt.length > 120);
    assert.ok(prompt.length <= 1800);
    assert.match(prompt, /安全|safety/);
  }
  assert.equal(characterPromptFor('moderate'), '');
  assert.equal(characterPromptFor('not_a_persona'), '');
});
test('character prompting is a child of persona injection', () => {
  const conflict = sanitizeConfig({ personaEnabled: false, characterPromptEnabled: true });
  assert.equal(conflict.personaEnabled, false);
  assert.equal(conflict.characterPromptEnabled, false);
});
test('session overrides resolve through the same host boundary as OpenClaw agents', () => {
  const base = sanitizeConfig({ timezone: 'UTC', voiceOutput: false, stickersOutput: false, age: null });
  const state = defaultSessionState('session-overrides', base);
  state.overrides = { timezone: 'America/New_York', voiceOutput: true, stickersOutput: true, age: 22, core: { personality: 'sherlock' } };
  const resolved = indexTest.sessionConfigFor(state, base);
  assert.equal(resolved.timezone, 'America/New_York');
  assert.equal(resolved.voiceOutput, true);
  assert.equal(resolved.stickersOutput, true);
  assert.equal(resolved.age, 22);
  assert.equal(resolved.core.personaId, 'sherlock');
});

test('session configuration patches validate atomically at the boundary', () => {
  const base = sanitizeConfig({ timezone: 'UTC', age: null });
  const state = defaultSessionState('atomic-session', base);
  const before = structuredClone(state);
  const error = indexTest.applySessionScopedConfigPatch(state, {
    timezone: 'Asia/Shanghai',
    age: 20.5,
  });
  assert.match(error, /整数/);
  assert.deepEqual(state, before);
  assert.equal(indexTest.validateSessionScopedPatch({ timezone: 'Asia/Shanghai', age: 20 }), '');
});

test('partial core overrides retain sibling fields like OpenClaw agent resolution', () => {
  const base = sanitizeConfig({ timezone: 'UTC', core: {
    personality: 'moderate',
    dynamics: { joy: { baseline: 0.9, halfLifeHours: 11 }, trust: { baseline: 0.8, halfLifeHours: 13 } },
  } });
  const state = defaultSessionState('partial-core', base);
  state.overrides = { dynamics: { joy: { baseline: 0.4 } } };
  const resolved = indexTest.sessionConfigFor(state, base);
  assert.equal(resolved.core.dynamics.joy.baseline, 0.4);
  assert.equal(resolved.core.dynamics.joy.halfLifeHours, 11);
  assert.equal(resolved.core.dynamics.trust.baseline, 0.8);
});

test('null age means no demographic prior instead of numeric zero', () => {
  const config = sanitizeConfig({ age: null, timezone: 'UTC' });
  const state = defaultSessionState('age-null', config);
  const expected = initialState(coreConfigFor('moderate', { age: null }), state.updatedAt);
  assert.deepEqual(state.core.logits, expected.logits);
  assert.deepEqual(state.core.slow, expected.slow);
});
test('sleep guard drops a composed character prompt before any persona text', () => {
  const now = Date.UTC(2026, 11, 21, 23, 30);
  const sleep = { id: 'sleep', title: 'Sleep', start: '23:00', end: '06:00', weekday: 1, kind: 'sleep' };
  const config = sanitizeConfig({ sleepChatGuard: true, timezone: 'UTC', budgetChars: 2400 });
  const state = defaultSessionState('sleep-character');
  advanceScientific(state, config, [], now);
  const composed = `${characterPromptFor('sherlock')}\n\n自由人格`;
  const text = renderInjection(state, config, [sleep], null, [], now, 'UTC', [], composed, [], []);
  assert.equal(text, '当前处于睡眠时段，计划在本地时间 06:00（UTC）醒来，请不要回复普通聊天，其他请求正常处理，需要时可以使用宿主定时任务在醒来后发送普通聊天回复。');
  assert.doesNotMatch(text, /Sherlock|角色|自由人格/);
});
test('character prompt keeps its priority boundary when the persona budget is small', () => {
  const text = buildInjection({ personaText: characterPromptFor('sherlock'), maxChars: 200 });
  assert.match(text, /任务|安全/);
});
test('persona ids and custom Big Five vectors resolve through the OpenClaw table', () => {
  const named = sanitizeConfig({ core: { personality: 'sherlock' } });
  assert.equal(named.core.personaId, 'sherlock');
  const custom = sanitizeConfig({ core: { personality: { openness: .1, conscientiousness: .2, extraversion: .3, agreeableness: .4, neuroticism: .5 } } });
  assert.deepEqual(custom.core.personality, { openness: .1, conscientiousness: .2, extraversion: .3, agreeableness: .4, neuroticism: .5 });
});
