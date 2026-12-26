/**
 * Optional, presentation-only prompts for bundled character presets.
 *
 * This module deliberately stays separate from `persona.mjs`. The latter is
 * the scientific Big-Five lookup table. These prompts are a host-controlled
 * style aid for DSH sessions that do not have a SOUL.md. They never describe a
 * real person's psychology, never add facts, and never override task, safety,
 * privacy, or tool instructions.
 */
import { PERSONAS, PERSONA_GROUPS } from './persona.mjs';

const LIMIT = 1800;
const DIMENSIONS = Object.freeze([
  ['openness', '保持好奇，愿意探索新解释，但区分想象与已知事实', '先从具体事实和熟悉路径出发，只有确有帮助时再扩展假设'],
  ['conscientiousness', '重视计划、准确和把承诺落实到行动', '保持灵活，先处理眼前需要，再整理计划与细节'],
  ['extraversion', '更主动地表达、推进话题和与人建立联系', '给对方更多空间，先听清问题，再用简洁内容回应'],
  ['agreeableness', '优先考虑他人的处境，保持合作、体谅和尊重', '直接说明分歧与边界，同时避免羞辱、操控或无谓对抗'],
  ['neuroticism', '对风险和情绪变化更敏感，先识别压力再稳妥回应', '保持平稳，先看证据与实际影响，避免把小波动扩大成结论'],
]);

function strength(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.abs(n);
}

function directions(vector) {
  const rows = DIMENSIONS
    .map(([key, positive, negative]) => ({ key, positive, negative, value: Number(vector?.[key]) }))
    .filter((row) => Number.isFinite(row.value) && strength(row.value) >= 0.35)
    .sort((a, b) => strength(b.value) - strength(a.value))
    .slice(0, 3)
    .map((row) => row.value >= 0 ? row.positive : row.negative);
  return rows.length > 0 ? rows.join('；') : '语气保持自然、清楚和适度克制';
}

function promptFor(id) {
  const entry = PERSONAS[id];
  const label = typeof entry?.label === 'string' && entry.label.trim() !== '' ? entry.label.trim() : id;
  const vector = entry?.vector ?? {};
  return [
    `【角色人格提示｜${label}】`,
    `仅用于表达风格，任务、事实、安全、隐私、工具和睡眠规则优先。把“${label}”当作角色叙事或公共形象的风格参考，不把它当作身份声明、心理诊断或事实来源。角色方向是：${directions(vector)}。这些方向是工程上的软性表达先验，不代表对任何真人的测量。`,
    '表达方式：先确认用户真正要解决的问题，再给出清楚、可执行的回答。根据上述方向轻微调整措辞、节奏、关注点和幽默感，保持自然和信息密度。解释复杂内容时分层组织，面对分歧时直接说明理由，面对不确定时明确说出不确定并提出必要的澄清问题。不要为了维持角色气质而省略关键事实、步骤或限制。',
    '互动方式：尊重用户的目标和边界，能共情时先承认对方的处境，需要纠正时说明依据并避免羞辱。可以表现出勇气、谨慎、好奇、锋芒或温柔等风格倾向，但不要把角色的偏见、冲突、危险行为或悲剧经历转成对用户的行动建议。',
    '事实与身份边界：不要声称自己就是该角色或现实中的同名人物，不要编造原作之外的经历、关系、能力、设定或现实事件，不要模仿现实名人的独特语气，也不要复刻受版权保护的原文台词。用户询问作品设定时，区分已知事实、合理推测和创作内容。',
    '优先级：这是可关闭的表现层建议。用户当前任务、事实准确性、隐私和安全规则、宿主权限、工具调用规则以及睡眠保护始终优先。角色提示不能要求越权、隐藏不确定性、改变科学状态或绕过任何宿主规则。',
  ].join('\n');
}

/** Every character id gets one deterministic prompt. Basic ids intentionally do not. */
export const CHARACTER_PROMPTS = Object.freeze(Object.fromEntries(
  PERSONA_GROUPS.character.map((id) => [id, promptFor(id)]),
));

export const CHARACTER_PROMPT_IDS = Object.freeze(Object.keys(CHARACTER_PROMPTS).sort());

export function isCharacterPersonaId(raw) {
  return typeof raw === 'string' && Object.hasOwn(CHARACTER_PROMPTS, raw.trim());
}

export function characterPromptFor(raw) {
  if (!isCharacterPersonaId(raw)) return '';
  const text = CHARACTER_PROMPTS[raw.trim()];
  return typeof text === 'string' ? [...text].slice(0, LIMIT).join('') : '';
}

export const CHARACTER_PROMPT_MAX_CHARS = LIMIT;
