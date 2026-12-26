import { gateRelations } from '../lib/openclaw-relation.mjs';

const DAY = 86_400_000;

/** Return the deterministic 60-day relationship series used by the homepage. */
export function relationshipStudy() {
  const series = (repair) => {
    const start = Date.UTC(2026, 0, 1, 23);
    const partnerId = 'P01';
    const social = (eventType) => ({ partnerId, eventType, intensity: 1 });
    const schedule = {
      0: { op: 'define', partnerId, model: 'communal', anxiety: 0.25 },
      1: social('disclosure'), 2: social('support'), 3: social('followThrough'),
      4: social('disclosure'), 5: social('affection'), 6: social('followThrough'),
      7: social('disclosure'), 8: social('affection'), 9: social('followThrough'),
      10: { ...social('breach'), appraisal: { relevance: 0.95, goalImpact: -0.85, certainty: 1, control: 0.2, agency: 'other', unexpectedness: 0.7 } },
      11: social('apology'), 17: social('restitution'), 18: social('support'),
      19: social('disclosure'),
      60: { ...social('conflict'), appraisal: { relevance: 0.7, goalImpact: -0.6, certainty: 0.45, control: 0.3, agency: 'unknown', unexpectedness: 0.2 } },
    };
    for (let day = 12; day <= 16; day += 1) schedule[day] = social(repair ? 'followThrough' : 'presence');
    let relations = {};
    const points = [];
    for (let day = 0; day <= 60; day += 1) {
      const now = start + day * DAY;
      relations = gateRelations(schedule[day] ? [schedule[day]] : [], relations, partnerId, now, {}).relations;
      const relation = relations[partnerId] ?? {};
      points.push({
        day,
        x: day * 600 / 60,
        value: relation.trust ?? 0,
        trust: relation.trust ?? 0,
        closeness: relation.closeness ?? 0,
        strain: relation.strain ?? 0,
      });
    }
    return points;
  };
  return { routine: series(false), repaired: series(true) };
}

/** Render the 60-day relationship experiment used by the DSH relation core. */
export function trustChart() {
  const { routine, repaired } = relationshipStudy();
  const y = (value) => 100 * (1 - Math.max(0, Math.min(1, value)));
  const stepPath = (points) => {
    if (!points.length) return '';
    let d = `M${points[0].x.toFixed(2)} ${y(points[0].value).toFixed(2)}`;
    for (let i = 1; i < points.length; i += 1) {
      const previous = points[i - 1];
      const current = points[i];
      if (current.value !== previous.value) d += `H${current.x.toFixed(2)}V${y(current.value).toFixed(2)}`;
    }
    return `${d}H600`;
  };
  const levels = [1, .75, .5, .25, 0];
  const finalValues = [routine.at(-1)?.value ?? 0, repaired.at(-1)?.value ?? 0];
  return `<div class="plot">
    <div class="scale" aria-hidden="true">${levels.map((v) => `<span style="top:${y(v)}%">${v.toFixed(2)}</span>`).join('')}</div>
    <svg class="trust" viewBox="0 0 600 100" preserveAspectRatio="none" role="img" aria-label="DSH 关系信任 60 天模拟，未修复与完成修复的对照，最终值 ${finalValues.map((v) => v.toFixed(3)).join(' / ')}">
      ${levels.map((v) => `<line x1="0" y1="${y(v)}" x2="600" y2="${y(v)}"/>`).join('')}
      <line x1="300" x2="300" y1="0" y2="100"/>
      <path class="routine" d="${stepPath(routine)}"/>
      <path d="${stepPath(repaired)}"/>
    </svg>
    <div class="ends">${finalValues.map((v) => `<span style="top:${y(v)}%">${v.toFixed(3)}</span>`).join('')}</div>
    <div class="days"><b>第 0 天</b><b>第 30 天</b><b>第 60 天</b></div>
  </div>`;
}
