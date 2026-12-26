import test from 'node:test';
import assert from 'node:assert/strict';
import { PERSONAS, PERSONA_GROUPS, PERSONA_IDS } from '../lib/persona.mjs';
import { CHARACTER_PROMPT_IDS, characterPromptFor, isCharacterPersonaId } from '../lib/character-prompts.mjs';

test('every character preset has a deterministic opt-in prompt', () => {
  assert.deepEqual(CHARACTER_PROMPT_IDS, PERSONA_GROUPS.character);
  assert.equal(CHARACTER_PROMPT_IDS.length, PERSONA_IDS.length - PERSONA_GROUPS.basic.length);
  const prompts = new Set();
  for (const id of CHARACTER_PROMPT_IDS) {
    assert.match(id, /^[a-z][a-z0-9_]*$/);
    assert.equal(isCharacterPersonaId(id), true);
    const prompt = characterPromptFor(id);
    assert.ok(prompt && prompt.length >= 200, `${id} prompt is unexpectedly short`);
    assert.match(prompt, new RegExp(PERSONAS[id].label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.match(prompt, /任务要求|事实准确性/);
    assert.match(prompt, /安全规则|隐私/);
    prompts.add(prompt);
  }
  assert.equal(prompts.size, CHARACTER_PROMPT_IDS.length);
});

test('basic and unknown personas do not receive a narrative character prompt', () => {
  for (const id of [...PERSONA_GROUPS.basic, 'not_a_persona']) {
    assert.equal(isCharacterPersonaId(id), false);
    assert.equal(characterPromptFor(id), '');
  }
  assert.equal(characterPromptFor({}), '');
});

