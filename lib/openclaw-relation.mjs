// ../../openclaw-psyche-flow/src/core/math.ts
function clamp(v, lo, hi) {
  const n = Number(v);
  if (!Number.isFinite(n)) return lo;
  const a = Math.min(lo, hi);
  const b = Math.max(lo, hi);
  return Math.min(b, Math.max(a, n));
}
function num(v, fallback, lo, hi) {
  const n = Number(v);
  return clamp(Number.isFinite(n) ? n : fallback, lo, hi);
}

// ../../openclaw-psyche-flow/src/core/geometry.ts
var EMOTION_IDS = Object.freeze([
  "joy",
  "trust",
  "fear",
  "surprise",
  "sadness",
  "disgust",
  "anger",
  "anticipation"
]);
var EMOTION_NAMES = Object.freeze({
  joy: "Joy",
  trust: "Trust",
  fear: "Fear",
  surprise: "Surprise",
  sadness: "Sadness",
  disgust: "Disgust",
  anger: "Anger",
  anticipation: "Anticipation"
});
var AFFECT_POSITIONS = Object.freeze({
  joy: { valence: 0.8, arousal: 0.55 },
  trust: { valence: 0.65, arousal: 0.05 },
  fear: { valence: -0.65, arousal: 0.85 },
  surprise: { valence: 0.05, arousal: 0.9 },
  sadness: { valence: -0.8, arousal: -0.55 },
  disgust: { valence: -0.7, arousal: 0.05 },
  anger: { valence: -0.7, arousal: 0.75 },
  anticipation: { valence: 0.45, arousal: 0.35 }
});

// ../../openclaw-psyche-flow/src/core/config.ts
var DRIFT_SLOPE_PER_HOUR = 0.138 / (7.3 / 60);
var ZERO_BIG_FIVE = Object.freeze({
  openness: 0,
  conscientiousness: 0,
  extraversion: 0,
  agreeableness: 0,
  neuroticism: 0
});
var PROFILES = Object.freeze({
  moderate: { openness: 0.2, conscientiousness: 0.3, extraversion: 0.15, agreeableness: 0.25, neuroticism: -0.15 },
  balanced: ZERO_BIG_FIVE,
  resilient: { openness: 0.3, conscientiousness: 0.7, extraversion: 0.5, agreeableness: 0.4, neuroticism: -0.8 },
  reactive: { openness: 0.2, conscientiousness: -0.4, extraversion: 0.3, agreeableness: -0.3, neuroticism: 0.9 },
  steady: { openness: -0.2, conscientiousness: 0.8, extraversion: 0.1, agreeableness: 0.6, neuroticism: -0.4 },
  sensitive: { openness: 0.8, conscientiousness: -0.2, extraversion: -0.3, agreeableness: 0.7, neuroticism: 0.6 }
});
var DEFAULT_AFFECT = Object.freeze({
  coupling: 0.6,
  fastWeight: 0.72,
  fastRatio: 0.18,
  slowRatio: 3.5,
  gain: 1.2,
  dampK: 2.5,
  driftPerHour: DRIFT_SLOPE_PER_HOUR,
  /** Lab slope valid for minutes, not hours; clamp idle decline. 🔴 */
  driftFloor: -0.35,
  /** Sleep recovery: Walker & van der Helm 2009 / Yoo 2007 for direction; 🔴 half-life. */
  sleepRecoveryHalfLifeHours: 2.5,
  /** Mood-congruent recovery on signed valence drive; only path back from −1. */
  moodRecovery: 0.18,
  /** Drift read-out gain, independent of impulse gain. */
  driftGain: 1.2
});
var DEFAULT_SLEEP = Object.freeze({
  ceiling: 100,
  floor: 0,
  tauWake: 18.2,
  tauSleep: 4.2,
  circadianAmplitude: 8,
  /** 17:00 alerting peak → sleepiness maximum ≈ 05:00. */
  alertPeakHour: 17
});
var DEFAULT_FRICTION = Object.freeze({
  halfLifeHours: 4.5,
  saturationScale: 100
});
var BASE_HALFLIVES = Object.freeze({
  surprise: 0.2,
  fear: 0.5,
  disgust: 0.6,
  anger: 1.2,
  joy: 1.5,
  anticipation: 3,
  trust: 6,
  sadness: 8
});
var BASE_BASELINES = Object.freeze({
  joy: 0.14,
  trust: 0.16,
  fear: 0.1,
  surprise: 0.12,
  sadness: 0.1,
  disgust: 0.09,
  anger: 0.09,
  anticipation: 0.13
});
var BIG_FIVE_ALIASES = Object.freeze({
  O: "openness",
  C: "conscientiousness",
  E: "extraversion",
  A: "agreeableness",
  N: "neuroticism"
});

// ../../openclaw-psyche-flow/src/bridge/appraisal.ts
function perceivedControl(d, traits) {
  const c = d.control;
  if (d.goalImpact >= 0 || d.relevance === 0) return c;
  const bias = 0.06 * num(traits.openness, 0, -1, 1) - 0.12 * num(traits.neuroticism, 0, -1, 1);
  return c + bias * (1 - d.certainty) * 4 * c * (1 - c);
}
function appraisalAttenuation(r, obstruction) {
  const high = clamp((obstruction - 0.25) / 0.6, 0, 1);
  const peak = r.strategy === "distraction" ? 0.35 : 0.29;
  return num(r.strength, 0, 0, 1) * (0.27 + (peak - 0.27) * high);
}
function evaluate(dimensions, intensity = 1, threatGain = 1, basis = "reported", context = {}) {
  const { relevance, goalImpact, certainty, agency, unexpectedness } = dimensions;
  const control = context.personality ? perceivedControl(dimensions, context.personality) : dimensions.control;
  const weight = relevance * intensity;
  const gain = weight * Math.max(0, goalImpact);
  const obstruction = weight * Math.max(0, -goalImpact);
  const regulation = obstruction > 0 && context.regulation ? { ...context.regulation, attenuation: appraisalAttenuation(context.regulation, obstruction) } : void 0;
  const loss = obstruction * threatGain * (1 - (regulation?.attenuation ?? 0));
  const other = agency === "other";
  const deltas = {};
  const add2 = (id, value) => {
    if (Number.isFinite(value) && value > 0) deltas[id] = clamp(value, 0, 1);
  };
  add2("joy", gain * certainty * 0.65);
  add2("anticipation", gain * (1 - certainty) * 0.6);
  if (other) add2("trust", gain * certainty * 0.24);
  add2("fear", loss * (1 - certainty) * (0.75 - 0.4 * control));
  add2("sadness", loss * certainty * (0.65 - 0.5 * control));
  if (other) add2("anger", loss * certainty * (0.23 + 0.42 * control));
  add2("surprise", weight * unexpectedness * 0.45);
  return {
    basis,
    dimensions,
    intensity,
    threatGain,
    deltas,
    ...context.personality ? { effectiveControl: control } : {},
    ...regulation ? { regulation } : {}
  };
}

// ../../openclaw-psyche-flow/src/bridge/relation.ts
var SUPPORT_BUFFER_MAX = 0.6;
var SUPPORT_BUFFER_HALFLIFE_HOURS = 6;
var SUPPORT_RECOVERY_FRACTION = 0.4;
var INITIAL_CLOSENESS = 0.25;
var PRESENCE_TRUST_PULSE = 0.06;
var CONFLICT_GOAL_OBSTRUCTION = 0.3;
var REJECTION_GOAL_OBSTRUCTION = 0.45;
var ANXIETY_THREAT_GAIN = 0.8;
var DISCLOSURE_CLOSENESS_GAIN = 0.12;
var AFFECTION_CLOSENESS_GAIN = 0.15;
var CONFLICT_CLOSENESS_COST = 0.1;
var AVOIDANCE_DISCLOSURE_DISCOUNT = 0.75;
var INCLUSIVE_CLOSENESS = 0.6;
var DISCLOSURE_PERSONAL = 0.35;
var DISCLOSURE_INTIMATE = 0.7;
var MAX_PARTNERS = 64;
var MAX_LABEL_CHARS = 40;
var LABEL_MODEL = Object.freeze({
  romantic: "communal",
  love: "communal",
  partner: "communal",
  family: "communal",
  kin: "communal",
  friend: "equality",
  buddy: "equality",
  colleague: "equality",
  coworker: "equality",
  acquaintance: "market",
  stranger: "market",
  client: "market",
  customer: "market",
  boss: "authority",
  teacher: "authority",
  mentor: "authority"
});
var MODELS = ["communal", "authority", "equality", "market"];
var RELATION_EVENTS = [
  "support",
  "presence",
  "conflict",
  "rejection",
  "disclosure",
  "affection",
  "breach",
  "apology",
  "restitution",
  "followThrough"
];
function isRelationalModel(v) {
  return typeof v === "string" && MODELS.includes(v);
}
function isRelationalEvent(v) {
  return typeof v === "string" && RELATION_EVENTS.includes(v);
}
function modelForLabel(label) {
  const key = typeof label === "string" ? label.trim().toLowerCase() : "";
  return Object.hasOwn(LABEL_MODEL, key) ? LABEL_MODEL[key] : "equality";
}
function cleanKey(raw) {
  if (typeof raw !== "string") return "";
  const key = raw.trim().slice(0, 80);
  if (!key || Object.hasOwn(Object.prototype, key) || key === "prototype") return "";
  return key;
}
var APOLOGY_RELIEF = 0.35;
var RESTITUTION_RELIEF = 0.55;
function readRepair(raw, strain) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  const r = raw;
  return {
    remaining: num(r.remaining, 0, 0, strain),
    relief: num(r.relief, 0, 0, RESTITUTION_RELIEF),
    restitutionUsed: r.restitutionUsed === true
  };
}
function sanitizeRelationalState(raw, now = Date.now()) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw;
  const partnerId = sanitizePartnerId(r.partnerId ?? r.id);
  if (!partnerId) return null;
  const label = typeof r.label === "string" ? r.label.trim().slice(0, MAX_LABEL_CHARS) : "";
  const model = isRelationalModel(r.model) ? r.model : modelForLabel(label);
  const att = r.orientation && typeof r.orientation === "object" && !Array.isArray(r.orientation) ? r.orientation : {};
  const createdAt = clamp(num(r.createdAt, now, 0, 1e15), 0, 1e15);
  const lastContactAt = num(r.lastContactAt, createdAt, 0, 1e15);
  const strain = num(r.strain, 0, 0, 1);
  const repair = readRepair(r.repair, strain);
  return {
    partnerId,
    label: label || partnerId,
    model,
    orientation: {
      anxiety: clamp(num(att.anxiety, 0, 0, 1), 0, 1),
      avoidance: clamp(num(att.avoidance, 0, 0, 1), 0, 1)
    },
    closeness: clamp(num(r.closeness, 0, 0, 1), 0, 1),
    trust: num(r.trust ?? 0.5, 0.5, 0, 1),
    strain,
    ...repair ? { repair } : {},
    apologyUsed: r.apologyUsed === true,
    evolvedAt: Math.max(lastContactAt, num(r.evolvedAt, lastContactAt, 0, 1e15)),
    interactions: Math.floor(clamp(num(r.interactions, 0, 0, 1e6), 0, 1e6)),
    createdAt,
    lastContactAt
  };
}
function sanitizeRelations(raw, now = Date.now()) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [, value] of Object.entries(raw)) {
    if (Object.keys(out).length >= MAX_PARTNERS) break;
    const state = sanitizeRelationalState(value, now);
    if (state) out[state.partnerId] = state;
  }
  return out;
}
function sanitizePartnerId(raw) {
  return cleanKey(raw);
}
function upsertRelation(relations, patch, now = Date.now()) {
  const partnerId = sanitizePartnerId(patch.partnerId);
  if (!partnerId) return { ...relations };
  const prev = relations[partnerId];
  const base = prev ? { ...prev, orientation: { ...prev.orientation } } : {
    partnerId,
    label: "",
    model: "equality",
    orientation: { anxiety: 0, avoidance: 0 },
    closeness: INITIAL_CLOSENESS,
    trust: 0.5,
    strain: 0,
    apologyUsed: false,
    evolvedAt: now,
    interactions: 0,
    createdAt: now,
    lastContactAt: now
  };
  const label = patch.label !== void 0 && typeof patch.label === "string" ? patch.label.trim().slice(0, MAX_LABEL_CHARS) || base.label : base.label;
  const model = patch.model !== void 0 && isRelationalModel(patch.model) ? patch.model : prev ? base.model : modelForLabel(label);
  const strain = num(patch.strain ?? base.strain, 0, 0, 1);
  const repair = readRepair(patch.repair ?? base.repair, strain);
  const next = {
    ...base,
    label,
    model,
    trust: num(patch.trust ?? base.trust, 0.5, 0, 1),
    strain,
    ...repair ? { repair } : {},
    apologyUsed: patch.apologyUsed ?? base.apologyUsed ?? false,
    evolvedAt: patch.evolvedAt ?? base.evolvedAt ?? base.lastContactAt,
    orientation: {
      anxiety: patch.orientation?.anxiety !== void 0 ? clamp(num(patch.orientation.anxiety, base.orientation.anxiety, 0, 1), 0, 1) : base.orientation.anxiety,
      avoidance: patch.orientation?.avoidance !== void 0 ? clamp(num(patch.orientation.avoidance, base.orientation.avoidance, 0, 1), 0, 1) : base.orientation.avoidance
    },
    closeness: patch.closeness !== void 0 ? clamp(num(patch.closeness, base.closeness, 0, 1), 0, 1) : base.closeness,
    interactions: patch.interactions !== void 0 ? Math.floor(clamp(num(patch.interactions, base.interactions, 0, 1e6), 0, 1e6)) : base.interactions,
    createdAt: base.createdAt,
    lastContactAt: patch.lastContactAt !== void 0 ? clamp(num(patch.lastContactAt, now, 0, 1e15), 0, 1e15) : base.lastContactAt
  };
  const out = { ...relations };
  out[partnerId] = next;
  return out;
}
var STYLE = Object.freeze({
  communal: "warm",
  authority: "deferential",
  equality: "reciprocal",
  market: "transactional"
});
function effectiveCloseness(state) {
  const safety = Math.min(1, 0.5 + (state.trust ?? 0.5)) * (1 - 0.55 * (state.strain ?? 0));
  return clamp(state.closeness * safety * (1 - AVOIDANCE_DISCLOSURE_DISCOUNT * state.orientation.avoidance), 0, 1);
}
function expressionFor(state) {
  if (!state) return null;
  const eff = effectiveCloseness(state);
  const disclosure = eff >= DISCLOSURE_INTIMATE ? "intimate" : eff >= DISCLOSURE_PERSONAL ? "personal" : "surface";
  return Object.freeze({
    partnerId: state.partnerId,
    label: state.label,
    model: state.model,
    closeness: state.closeness,
    trust: state.trust ?? 0.5,
    strain: state.strain ?? 0,
    ...state.repair && state.repair.remaining >= 0.04 && state.repair.relief > 0 ? { repair: state.repair.restitutionUsed ? "action" : "words" } : {},
    disclosure,
    suppression: clamp(state.orientation.avoidance, 0, 1),
    inclusive: state.model === "communal" && eff >= INCLUSIVE_CLOSENESS,
    style: STYLE[state.model]
  });
}
var add = (d, id, value) => {
  if (!Number.isFinite(value) || value === 0) return;
  const next = clamp(num(d[id], 0, -1, 1) + value, -1, 1);
  if (next !== 0) d[id] = next;
};
function isNegative(id) {
  return AFFECT_POSITIONS[id].valence < 0;
}
var DAY = 864e5;
var CONTACT_GRACE_DAYS = 14;
var CLOSENESS_HALF_LIFE_DAYS = 120;
var STRAIN_HALF_LIFE_DAYS = 14;
var DEFAULT_TRUST_RATES = Object.freeze({
  breach: 0.55,
  followThrough: 0.15
});
function learnTrust(prior, event, evidence, rates = DEFAULT_TRUST_RATES) {
  if (event === "breach") return prior * (1 - rates.breach * evidence);
  if (event === "followThrough") return prior + (1 - prior) * rates.followThrough * evidence;
  if (event === "support") return prior + (1 - prior) * 0.06 * evidence;
  return prior;
}
function evolveRelation(r, now) {
  const start = Math.max(r.lastContactAt, r.evolvedAt ?? r.lastContactAt);
  const end = Math.max(start, now);
  const idle = Math.max(0, end - Math.max(start, r.lastContactAt + CONTACT_GRACE_DAYS * DAY));
  const floor = Math.min(r.closeness, INITIAL_CLOSENESS);
  const decay = 2 ** (-(end - start) / (STRAIN_HALF_LIFE_DAYS * DAY));
  return {
    ...r,
    evolvedAt: end,
    trust: r.trust ?? 0.5,
    apologyUsed: r.apologyUsed ?? false,
    strain: (r.strain ?? 0) * decay,
    ...r.repair ? { repair: { ...r.repair, remaining: r.repair.remaining * decay } } : {},
    closeness: floor + (r.closeness - floor) * 2 ** (-idle / (CLOSENESS_HALF_LIFE_DAYS * DAY))
  };
}
var THREAT_PRIORS = {
  conflict: { relevance: 1, goalImpact: -CONFLICT_GOAL_OBSTRUCTION, certainty: 0.55, control: 0.4, agency: "unknown", unexpectedness: 0 },
  rejection: { relevance: 1, goalImpact: -REJECTION_GOAL_OBSTRUCTION, certainty: 0.75, control: 0.15, agency: "unknown", unexpectedness: 0 },
  breach: { relevance: 1, goalImpact: -0.65, certainty: 0.9, control: 0.35, agency: "other", unexpectedness: 0.3 }
};
function gateRelations(ops, relations, activePartnerId, now = Date.now(), context = {}) {
  let next = {};
  for (const [id, state] of Object.entries(relations)) next[id] = evolveRelation(state, now);
  const evaluations = [];
  let active = sanitizePartnerId(activePartnerId) || null;
  let keep = 1;
  const deltas = {};
  for (const op of ops) {
    const partnerId = sanitizePartnerId(op.partnerId);
    if (!partnerId) continue;
    if (!next[partnerId] && Object.keys(next).length >= MAX_PARTNERS) continue;
    if (op.op === "define") {
      next = upsertRelation(next, {
        partnerId,
        label: op.label,
        model: op.model,
        orientation: {
          anxiety: op.anxiety,
          avoidance: op.avoidance
        }
      }, now);
      active = partnerId;
      continue;
    }
    if (op.op === "select") {
      if (next[partnerId]) active = partnerId;
      continue;
    }
    if (op.op === "remove") {
      if (Object.prototype.hasOwnProperty.call(next, partnerId)) {
        const pruned = { ...next };
        delete pruned[partnerId];
        next = pruned;
        if (active === partnerId) active = null;
      }
      continue;
    }
    const event = op.eventType;
    const intensity = num(op.intensity, 1, 0, 1);
    if (!isRelationalEvent(event) || intensity === 0) continue;
    if (!next[partnerId]) {
      next = upsertRelation(next, { partnerId, label: partnerId }, now);
    }
    const cur = next[partnerId];
    let { closeness, trust, strain, apologyUsed, repair } = cur;
    const appraisal = op.appraisal ?? THREAT_PRIORS[event];
    if (appraisal) {
      const history = 1 + 0.3 * strain + 0.3 * Math.max(0, 0.5 - trust);
      const gain = history * (1 + ANXIETY_THREAT_GAIN * cur.orientation.anxiety);
      const evaluation = evaluate(appraisal, intensity, gain, op.appraisal ? "reported" : "eventPrior", {
        personality: context.personality,
        regulation: op.regulation
      });
      evaluations.push(evaluation);
      for (const id of EMOTION_IDS) add(deltas, id, evaluation.deltas[id] ?? 0);
    }
    const evidence = op.appraisal ? intensity * op.appraisal.relevance * (0.35 + 0.65 * op.appraisal.certainty) : intensity;
    const responsibility = op.appraisal?.agency;
    const blame = responsibility === "self" || responsibility === "circumstance" ? 0.25 : 1;
    const openness = (1 - strain) * Math.min(1, 0.5 + trust);
    switch (event) {
      case "support":
        keep *= 1 - SUPPORT_BUFFER_MAX * closeness * openness * evidence;
        trust = learnTrust(trust, event, evidence);
        closeness += (1 - closeness) * 0.04 * openness * evidence;
        break;
      case "presence":
        if (!appraisal) add(deltas, "trust", PRESENCE_TRUST_PULSE * intensity);
        break;
      case "conflict":
      case "rejection":
      case "breach": {
        const harm = evidence * blame;
        const added = (1 - strain) * harm * (event === "breach" ? 0.65 : event === "rejection" ? 0.45 : 0.25);
        if (harm > 0) {
          apologyUsed = false;
          if (!context.legacy40) repair = { remaining: added, relief: 0, restitutionUsed: false };
        }
        strain += added;
        closeness *= 1 - CONFLICT_CLOSENESS_COST * harm * (event === "breach" ? 2 : 1);
        trust = learnTrust(trust, event, harm);
        break;
      }
      case "disclosure":
      case "affection": {
        const shared = event === "disclosure";
        if (!appraisal) {
          add(deltas, "trust", (shared ? 0.04 : 0.08) * intensity * openness);
          if (!shared) add(deltas, "joy", 0.05 * intensity * openness);
        }
        const rate = shared ? DISCLOSURE_CLOSENESS_GAIN : AFFECTION_CLOSENESS_GAIN;
        closeness += (1 - closeness) * rate * evidence * openness;
        break;
      }
      case "apology":
      case "restitution": {
        const words = event === "apology";
        if (!strain || !evidence || (words ? apologyUsed : repair?.restitutionUsed)) break;
        if (!repair) {
          if (words) {
            strain *= 1 - APOLOGY_RELIEF * evidence;
            apologyUsed = true;
          }
          break;
        }
        const relief = Math.max(repair.relief, (words ? APOLOGY_RELIEF : RESTITUTION_RELIEF) * evidence);
        const released = repair.remaining * (relief - repair.relief) / (1 - repair.relief);
        strain -= released;
        apologyUsed ||= words;
        repair = { remaining: repair.remaining - released, relief, restitutionUsed: repair.restitutionUsed || !words };
        break;
      }
      case "followThrough":
        trust = learnTrust(trust, event, evidence);
        strain *= 1 - 0.3 * evidence;
        if (repair) repair = { ...repair, remaining: repair.remaining * (1 - 0.3 * evidence) };
        if (!appraisal) add(deltas, "trust", 0.08 * evidence);
        break;
    }
    next = upsertRelation(next, {
      partnerId,
      closeness,
      trust,
      strain,
      apologyUsed,
      repair,
      interactions: cur.interactions + 1,
      lastContactAt: cur.evolvedAt
    }, now);
    active = partnerId;
  }
  keep = clamp(keep, 0, 1);
  for (const id of EMOTION_IDS) {
    if (deltas[id] !== void 0) deltas[id] = clamp(num(deltas[id], 0, -1, 1), -1, 1);
  }
  return Object.freeze({
    deltas,
    evaluations,
    negativeKeep: keep,
    supportGain: 1 - keep,
    relations: next,
    activePartnerId: active,
    expression: expressionFor(active ? next[active] : void 0)
  });
}
function applyNegativeBuffer(deltas, negativeKeep) {
  if (negativeKeep >= 1 || Object.keys(deltas).length === 0) return deltas;
  const out = {};
  for (const id of Object.keys(deltas)) {
    const v = num(deltas[id], 0, -1, 1);
    out[id] = isNegative(id) && v > 0 ? v * negativeKeep : v;
  }
  return out;
}
export {
  AFFECTION_CLOSENESS_GAIN,
  ANXIETY_THREAT_GAIN,
  AVOIDANCE_DISCLOSURE_DISCOUNT,
  CLOSENESS_HALF_LIFE_DAYS,
  CONFLICT_CLOSENESS_COST,
  CONFLICT_GOAL_OBSTRUCTION,
  CONTACT_GRACE_DAYS,
  DEFAULT_TRUST_RATES,
  DISCLOSURE_CLOSENESS_GAIN,
  DISCLOSURE_INTIMATE,
  DISCLOSURE_PERSONAL,
  INCLUSIVE_CLOSENESS,
  INITIAL_CLOSENESS,
  MAX_LABEL_CHARS,
  MAX_PARTNERS,
  PRESENCE_TRUST_PULSE,
  REJECTION_GOAL_OBSTRUCTION,
  RELATION_EVENTS,
  STRAIN_HALF_LIFE_DAYS,
  SUPPORT_BUFFER_HALFLIFE_HOURS,
  SUPPORT_BUFFER_MAX,
  SUPPORT_RECOVERY_FRACTION,
  applyNegativeBuffer,
  effectiveCloseness,
  evolveRelation,
  expressionFor,
  gateRelations,
  isRelationalEvent,
  isRelationalModel,
  learnTrust,
  modelForLabel,
  sanitizePartnerId,
  sanitizeRelationalState,
  sanitizeRelations,
  upsertRelation
};
