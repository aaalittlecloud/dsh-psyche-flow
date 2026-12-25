/**
 * DSH 的宿主能力提示。
 *
 * 这里只提供表达层建议，不发送消息，也不把语音或表情包变成配额。
 * 真正的发送动作必须由宿主提供，voiceOutput / stickersOutput 只表示
 * 模型可以考虑相应的宿主动作。
 */
import { clamp } from './config.mjs';

export function modalityHint({
  valence = 0,
  restrained = false,
  voiceEnabled = false,
  stickersEnabled = false,
  age = null,
  relation = null,
} = {}) {
  const parts = [];
  const v = clamp(valence, -1, 1);
  const rel = relation && typeof relation === 'object' ? relation : null;
  const close = rel !== null && Number(rel.closeness) >= 0.5;
  const guarded = restrained || v <= -0.25 || (rel !== null && (
    Number(rel.strain) >= 0.35 || Number(rel.trust) < 0.35 || Number(rel.suppression) >= 0.35
  ));

  if (stickersEnabled) {
    if (v <= -0.25) {
      parts.push('情绪偏低时用直接文字更合适，不要用欢快表情包装饰严肃内容。');
    } else if (guarded) {
      parts.push('优先使用清楚的文字，避免把表情符号或表情包当成主要表达。');
    } else if (v >= 0.25 || close) {
      parts.push('温暖或轻松的回复可以优先考虑一个轻量表情或表情包，前提是宿主提供发送动作；严肃或任务型回复保持文字。');
    } else {
      parts.push('非正式、友好的回复在确实合适时可以使用一个轻量表情或表情包，前提是宿主提供发送动作；事实性或敏感内容保持文字。');
    }
    if (!guarded && age !== null && Number(age) < 30) {
      parts.push('快速、轻松的交流中，简短表情可以自然地补充语气。');
    }
  }

  if (voiceEnabled) {
    parts.push('当语气、安慰、幽默或细微情绪比文字更重要时，优先考虑一条简短语音，前提是宿主提供语音发送动作；事实性、较长或敏感内容使用文字。');
  }

  return parts.join(' ');
}
