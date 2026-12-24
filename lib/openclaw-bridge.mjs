// ../../../deepseek-harness/openclaw-psyche-flow/src/bridge/types.ts
var MAX_PHASE_OFFSET_HOURS = 4;

// ../../../deepseek-harness/openclaw-psyche-flow/src/bridge/activity.ts
var ACTIVITY_KINDS = Object.freeze([
  "sleep",
  "rest",
  "work",
  "exercise",
  "meal",
  "social",
  "light",
  "screen"
]);
var ACTIVITY_TAU_BOUND = 0.6;
var DEFAULT_DRIFT_SLOPE_FACTOR = 0.25;
var PLAN = Object.freeze({
  sleep: { sleepMode: "asleep", tauWakeFactor: 1, stimulationFactor: 0, zeitgeber: null },
  rest: { sleepMode: null, tauWakeFactor: 1.5, stimulationFactor: 1, zeitgeber: null },
  work: { sleepMode: null, tauWakeFactor: 0.85, stimulationFactor: 0.5, zeitgeber: null },
  exercise: { sleepMode: null, tauWakeFactor: 0.7, stimulationFactor: 0.4, zeitgeber: "exercise" },
  meal: { sleepMode: null, tauWakeFactor: 1, stimulationFactor: 0.6, zeitgeber: "meal" },
  social: { sleepMode: null, tauWakeFactor: 0.95, stimulationFactor: 0.5, zeitgeber: "social" },
  light: { sleepMode: null, tauWakeFactor: 1, stimulationFactor: 0.7, zeitgeber: "light" },
  screen: { sleepMode: null, tauWakeFactor: 0.9, stimulationFactor: 0.8, zeitgeber: null }
});
function isActivityKind(v) {
  return typeof v === "string" && ACTIVITY_KINDS.includes(v);
}
function storedKindFor(title, storedRate) {
  const t = typeof title === "string" ? title.toLowerCase() : "";
  const r = Number(storedRate);
  if (t.includes("sleep") || t.includes("\u7761") || Number.isFinite(r) && r <= -0.3) return "sleep";
  if (Number.isFinite(r) && r >= 0.3) return "work";
  return "rest";
}
function activityPlan(kind, intensity) {
  const base = isActivityKind(kind) ? PLAN[kind] : PLAN.rest;
  const s = Number(intensity);
  const strength = Number.isFinite(s) ? Math.max(0, Math.min(1, s)) : 1;
  if (base.sleepMode !== null) {
    return { sleepMode: "asleep", tauWakeFactor: 1, stimulationFactor: 0, zeitgeber: null };
  }
  const deviation = Math.max(-ACTIVITY_TAU_BOUND, Math.min(ACTIVITY_TAU_BOUND, base.tauWakeFactor - 1));
  return {
    sleepMode: null,
    tauWakeFactor: Math.max(0.25, 1 + deviation * strength),
    // Scale only the deviation from full rest: intensity 0 keeps the rest slope,
    // higher intensity makes an engaged slot less "quiet".
    stimulationFactor: 1 - (1 - base.stimulationFactor) * strength,
    zeitgeber: base.zeitgeber,
    ...base.zeitgeber ? { cueIntensity: strength } : {}
  };
}
var CUE_ONSET_WINDOW_HOURS = 0.75;
function isCueOnset(start, localHour) {
  if (typeof start !== "string") return false;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(start);
  const h = Number(localHour);
  if (!m || !Number.isFinite(h)) return false;
  const startHour = Number(m[1]) + Number(m[2]) / 60;
  const diff = ((h - startHour) % 24 + 24) % 24;
  return diff < CUE_ONSET_WINDOW_HOURS;
}

// ../../../deepseek-harness/openclaw-psyche-flow/src/core/math.ts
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
function asRecord(v) {
  return v && typeof v === "object" && !Array.isArray(v) ? v : {};
}
function sigmoid(x) {
  if (!Number.isFinite(x)) return 0.5;
  if (x >= 0) {
    const z2 = Math.exp(-x);
    return 1 / (1 + z2);
  }
  const z = Math.exp(x);
  return z / (1 + z);
}
function logit(p) {
  const q = clamp(p, 1e-4, 1 - 1e-4);
  return Math.log(q / (1 - q));
}
function relax(x, target, rate, dtHours) {
  const x0 = Number.isFinite(x) ? x : target;
  const r = Math.max(0, Number.isFinite(rate) ? rate : 0);
  const dt = Math.max(0, Number.isFinite(dtHours) ? dtHours : 0);
  if (r === 0 || dt === 0) return x0;
  return target + (x0 - target) * Math.exp(-r * dt);
}
function saturate(x, dose, ceiling, scale) {
  const x0 = Number.isFinite(x) ? x : 0;
  const d = Math.max(0, Number.isFinite(dose) ? dose : 0);
  if (d === 0 || !Number.isFinite(scale) || scale <= 0) return x0;
  return ceiling - (ceiling - x0) * Math.exp(-d / scale);
}
function damped(u, k) {
  const x = Number.isFinite(u) ? clamp(u, -1, 1) : 0;
  const kk = Math.max(0.01, Number.isFinite(k) ? k : 2.5);
  return Math.tanh(kk * x) / Math.tanh(kk);
}
function linearDrift(x, slope, dtHours, lo = -1, hi = 0) {
  const x0 = Number.isFinite(x) ? clamp(x, lo, hi) : 0;
  const s = Math.max(0, Number.isFinite(slope) ? slope : 0);
  const dt = Math.max(0, Number.isFinite(dtHours) ? dtHours : 0);
  return clamp(x0 - s * dt, lo, hi);
}
function circadian(hour, peakHour) {
  const h = Number.isFinite(hour) ? hour : 0;
  const p = Number.isFinite(peakHour) ? peakHour : 0;
  return Math.cos(2 * Math.PI * (h - p) / 24);
}

// ../../../deepseek-harness/openclaw-psyche-flow/src/core/geometry.ts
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
var angleAt = (index) => index * Math.PI / 4;
function couplingMatrix(coupling) {
  const k = num(coupling, 0.6, 0, 1);
  const n = EMOTION_IDS.length;
  const w = [];
  for (let i = 0; i < n; i += 1) {
    const row = [];
    for (let j = 0; j < n; j += 1) {
      row.push(i === j ? 1 : k * Math.cos(angleAt(i) - angleAt(j)));
    }
    w.push(row);
  }
  return w;
}
function emotionIndex(id) {
  return typeof id === "string" ? EMOTION_IDS.indexOf(id) : -1;
}

// ../../../deepseek-harness/openclaw-psyche-flow/src/core/types.ts
var DEFAULT_AFFECT_CAP = 3;

// ../../../deepseek-harness/openclaw-psyche-flow/src/core/config.ts
var DRIFT_SLOPE_PER_HOUR = 0.138 / (7.3 / 60);
var PROFILE_IDS = [
  "moderate",
  "balanced",
  "resilient",
  "reactive",
  "steady",
  "sensitive"
];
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
function personalityOf(raw) {
  if (raw === void 0 || raw === null || raw === "") {
    return { ...PROFILES.moderate };
  }
  if (typeof raw === "string" && PROFILE_IDS.includes(raw)) {
    return { ...PROFILES[raw] };
  }
  const r = normalizeBigFive(raw);
  return {
    openness: num(r.openness, 0, -1, 1),
    conscientiousness: num(r.conscientiousness, 0, -1, 1),
    extraversion: num(r.extraversion, 0, -1, 1),
    agreeableness: num(r.agreeableness, 0, -1, 1),
    neuroticism: num(r.neuroticism, 0, -1, 1)
  };
}
function shapeOf(p) {
  const recovery = clamp(1 + 0.45 * p.neuroticism - 0.2 * p.conscientiousness, 0.5, 1.8);
  const dynamics = {};
  for (const id of EMOTION_IDS) {
    const v = AFFECT_POSITIONS[id].valence;
    const positive = Math.max(0, v);
    const negative = Math.max(0, -v);
    const agreeBias = id === "trust" ? 0.05 * p.agreeableness : id === "anger" ? -0.05 * p.agreeableness : 0;
    const baseline = BASE_BASELINES[id] + 0.055 * positive * p.extraversion + 0.055 * negative * p.neuroticism + agreeBias;
    dynamics[id] = sanitizeDynamicsEntry({
      baseline,
      halfLifeHours: BASE_HALFLIVES[id] * recovery
    });
  }
  const affect = sanitizeAffect({
    ...DEFAULT_AFFECT,
    // N raises reactivity, C mildly buffers rest drift — 🔴 scales.
    gain: 1 + 0.3 * p.neuroticism + 0.1 * p.extraversion,
    driftPerHour: DEFAULT_AFFECT.driftPerHour * clamp(1 - 0.25 * p.conscientiousness, 0.6, 1.4)
  });
  const sleep = sanitizeSleep(DEFAULT_SLEEP);
  const friction = sanitizeFriction({
    ...DEFAULT_FRICTION,
    halfLifeHours: DEFAULT_FRICTION.halfLifeHours * clamp(1 + 0.3 * p.neuroticism, 0.6, 1.4)
  });
  return { dynamics, affect, sleep, friction };
}
var BIG_FIVE_ALIASES = Object.freeze({
  O: "openness",
  C: "conscientiousness",
  E: "extraversion",
  A: "agreeableness",
  N: "neuroticism"
});
function normalizeBigFive(raw) {
  const r = asRecord(raw);
  const out = {};
  for (const [key, value] of Object.entries(r)) {
    const canonical = BIG_FIVE_ALIASES[key] ?? key;
    if (Object.values(BIG_FIVE_ALIASES).includes(canonical)) {
      out[canonical] = value;
    }
  }
  return out;
}
function demographicModulation(cfg, traits) {
  const dynamics = {};
  for (const id of EMOTION_IDS) {
    const neg = Math.max(0, -AFFECT_POSITIONS[id].valence);
    let baseline = cfg.dynamics[id].baseline;
    let halfLife = cfg.dynamics[id].halfLifeHours;
    if (traits.age !== null) {
      const decades = (traits.age - 25) / 10;
      const t = clamp(decades / 5, -1, 1);
      baseline *= 1 - 0.12 * neg * t;
      halfLife *= 1 - 0.08 * neg * t;
    }
    dynamics[id] = sanitizeDynamicsEntry({ ...cfg.dynamics[id], baseline, halfLifeHours: halfLife });
  }
  let gain = cfg.affect.gain;
  if (traits.age !== null) {
    const t = clamp((traits.age - 25) / 50, -1, 1);
    gain *= 1 - 0.1 * t;
  }
  const affect = sanitizeAffect({ ...cfg.affect, gain });
  return { dynamics, affect, sleep: cfg.sleep, friction: cfg.friction };
}
function coreConfigFor(input, individual) {
  const personality = personalityOf(input);
  const derived = shapeOf(personality);
  const modulated = individual ? demographicModulation(derived, individual) : derived;
  return { personality, ...modulated };
}
function sanitizeDynamicsEntry(raw) {
  const r = asRecord(raw);
  return {
    baseline: num(r.baseline, 0.1, 1e-3, 0.999),
    halfLifeHours: num(r.halfLifeHours, 1, 0.02, 720)
  };
}
function sanitizeAffect(raw) {
  const r = asRecord(raw);
  const d = DEFAULT_AFFECT;
  return {
    coupling: num(r.coupling, d.coupling, 0, 1),
    fastWeight: num(r.fastWeight, d.fastWeight, 0, 1),
    fastRatio: num(r.fastRatio, d.fastRatio, 0.01, 1),
    slowRatio: num(r.slowRatio, d.slowRatio, 1, 20),
    gain: num(r.gain, d.gain, 0.1, 4),
    dampK: num(r.dampK, d.dampK, 0.5, 6),
    driftPerHour: num(r.driftPerHour, d.driftPerHour, 0, 10),
    driftFloor: num(r.driftFloor, d.driftFloor, -1, 0),
    sleepRecoveryHalfLifeHours: num(r.sleepRecoveryHalfLifeHours, d.sleepRecoveryHalfLifeHours, 0.02, 720),
    moodRecovery: num(r.moodRecovery, d.moodRecovery, 0, 2),
    driftGain: num(r.driftGain, d.driftGain, 0, 4)
  };
}
function sanitizeSleep(raw) {
  const r = asRecord(raw);
  const d = DEFAULT_SLEEP;
  const ceiling = num(r.ceiling, d.ceiling, 1, 1e3);
  const floor = Math.min(num(r.floor, d.floor, 0, 1e3), ceiling - 1);
  return {
    ceiling,
    floor,
    tauWake: num(r.tauWake, d.tauWake, 0.1, 720),
    tauSleep: num(r.tauSleep, d.tauSleep, 0.1, 720),
    circadianAmplitude: num(r.circadianAmplitude, d.circadianAmplitude, 0, 50),
    alertPeakHour: clamp(num(r.alertPeakHour, d.alertPeakHour, 0, 23.999), 0, 23.999)
  };
}
function sanitizeFriction(raw) {
  const r = asRecord(raw);
  const d = DEFAULT_FRICTION;
  return {
    halfLifeHours: num(r.halfLifeHours, d.halfLifeHours, 0.02, 720),
    saturationScale: num(r.saturationScale, d.saturationScale, 1, 1e3)
  };
}

// ../../../deepseek-harness/openclaw-psyche-flow/src/core/step.ts
function initialState(cfg, now = Date.now()) {
  const logits = {};
  const slow = {};
  for (const id of EMOTION_IDS) {
    logits[id] = logit(cfg.dynamics[id].baseline);
    slow[id] = 0;
  }
  const t = Number.isFinite(now) ? now : Date.now();
  return { logits, slow, S: cfg.sleep.floor, friction: 0, drift: 0, affectAt: t, sleepAt: t, frictionAt: t, driftAt: t };
}
function sanitizeState(raw, cfg, now = Date.now()) {
  const r = asRecord(raw);
  const t = Number.isFinite(now) ? now : Date.now();
  const lg = asRecord(r.logits);
  const sl = asRecord(r.slow);
  const logits = {};
  const slow = {};
  for (const id of EMOTION_IDS) {
    logits[id] = num(lg[id], logit(cfg.dynamics[id].baseline), -30, 30);
    slow[id] = num(sl[id], 0, -30, 30);
  }
  return {
    logits,
    slow,
    S: clamp(num(r.S, cfg.sleep.floor, -1e6, 1e6), cfg.sleep.floor, cfg.sleep.ceiling),
    friction: clamp(num(r.friction, 0, -1e6, 1e6), 0, 100),
    drift: clamp(num(r.drift, 0, -1e6, 1e6), -1, 0),
    affectAt: num(r.affectAt, t, 0, 1e15),
    sleepAt: num(r.sleepAt ?? r.sleepinessAt, t, 0, 1e15),
    frictionAt: num(r.frictionAt ?? r.irritationAt, t, 0, 1e15),
    driftAt: num(r.driftAt, t, 0, 1e15)
  };
}
var later = (t, prev) => t > prev ? t : prev;
var hours = (t, anchor) => Math.max(0, (t - anchor) / 36e5);
function sleepModeFor(events) {
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i];
    if (event?.kind === "sleepTarget") {
      return event.mode === "asleep" || event.mode === "hold" ? event.mode : "awake";
    }
  }
  return "awake";
}
function reappraisalFactor(events) {
  let keep = 1;
  for (const ev of events) {
    if (ev && ev.kind === "reappraisal") {
      keep *= 1 - clamp(num(ev.strength, 0, 0, 1), 0, 1);
    }
  }
  return clamp(keep, 0, 1);
}
function recoveryFactor(events) {
  let keep = 1;
  for (const ev of events) {
    if (ev && ev.kind === "affectRecovery") {
      keep *= 1 - clamp(num(ev.strength, 0, 0, 1), 0, 1);
    }
  }
  return clamp(keep, 0, 1);
}
function applyAffectRecovery(w, keep, cfg) {
  if (keep >= 1) return w;
  const logits = { ...w.logits };
  const slow = { ...w.slow };
  let drive = 0;
  for (const id of EMOTION_IDS) {
    if (AFFECT_POSITIONS[id].valence >= 0) continue;
    const beta = logit(cfg.dynamics[id].baseline);
    const excess = logits[id] - beta;
    if (excess <= 0) continue;
    logits[id] = beta + excess * keep;
    slow[id] *= keep;
    const released = damped(excess * (1 - keep) / cfg.affect.gain, cfg.affect.dampK);
    drive += released * -AFFECT_POSITIONS[id].valence;
  }
  return { ...w, logits, slow, drive: w.drive + drive };
}
function collectPulses(events, dampK, factor) {
  const pulses = [];
  const push = (index, magnitude) => {
    const g = damped(num(magnitude, 0, -1, 1) * factor, dampK);
    if (g !== 0) pulses.push({ id: EMOTION_IDS[index], index, g });
  };
  for (const ev of events) {
    if (!ev || typeof ev !== "object") continue;
    if (ev.kind === "affect") {
      const idx = emotionIndex(ev.emotion);
      if (idx >= 0) push(idx, ev.magnitude);
    } else if (ev.kind === "affectSet" && ev.deltas) {
      const src = asRecord(ev.deltas);
      for (let i = 0; i < EMOTION_IDS.length; i += 1) {
        const id = EMOTION_IDS[i];
        if (src[id] !== void 0) push(i, src[id]);
      }
    }
  }
  return pulses;
}
function applyAffect(w, pulses, cfg) {
  const ordered = [...pulses].sort((a, b) => Math.abs(b.g) - Math.abs(a.g) || a.index - b.index);
  const accepted = ordered.slice(0, DEFAULT_AFFECT_CAP);
  const ignored = ordered.length - accepted.length;
  if (accepted.length === 0) return { ...w, ignored: w.ignored + ignored };
  const W = couplingMatrix(cfg.affect.coupling);
  const logits = { ...w.logits };
  const slow = { ...w.slow };
  let drive = 0;
  for (const pulse of accepted) {
    drive += pulse.g * AFFECT_POSITIONS[pulse.id].valence;
    const shift = cfg.affect.gain * pulse.g;
    const si = pulse.index;
    for (let j = 0; j < EMOTION_IDS.length; j += 1) {
      const target = EMOTION_IDS[j];
      const delta = shift * W[si][j];
      logits[target] = clamp(logits[target] + delta, -30, 30);
      slow[target] = clamp(slow[target] + (1 - cfg.affect.fastWeight) * delta, -30, 30);
    }
  }
  return {
    ...w,
    logits,
    slow,
    drive: w.drive + drive,
    applied: w.applied + accepted.length,
    ignored: w.ignored + ignored
  };
}
function addSleep(S, dose, cfg) {
  return clamp(saturate(S, dose, cfg.sleep.ceiling, cfg.sleep.ceiling - cfg.sleep.floor), cfg.sleep.floor, cfg.sleep.ceiling);
}
function relieveSleep(S, dose, cfg) {
  const span = cfg.sleep.ceiling - cfg.sleep.floor;
  const x = cfg.sleep.floor + (S - cfg.sleep.floor) * Math.exp(-Math.max(0, dose) / span);
  return clamp(x, cfg.sleep.floor, cfg.sleep.ceiling);
}
function addFriction(value, dose, cfg) {
  return clamp(saturate(value, dose, 100, cfg.friction.saturationScale), 0, 100);
}
function applyPulse(w, ev, cfg) {
  if (!ev || typeof ev !== "object") return w;
  switch (ev.kind) {
    case "sleepDose":
      return { ...w, S: addSleep(w.S, Math.max(0, num(ev.points, 0, -1e6, 1e6)), cfg) };
    case "sleepRelief":
      return { ...w, S: relieveSleep(w.S, num(ev.points, 0, -1e6, 1e6), cfg) };
    case "outputDose": {
      const sleep = Math.max(0, num(ev.sleep, 0, 0, 1e6));
      const friction = Math.max(0, num(ev.friction, 0, 0, 1e6));
      return {
        ...w,
        S: sleep > 0 ? addSleep(w.S, sleep, cfg) : w.S,
        friction: friction > 0 ? addFriction(w.friction, friction, cfg) : w.friction
      };
    }
    default:
      return w;
  }
}
function circumplexOrigin(cfg) {
  let v = 0;
  let ar = 0;
  let mass = 0;
  for (const id of EMOTION_IDS) {
    const b = cfg.dynamics[id].baseline;
    v += AFFECT_POSITIONS[id].valence * b;
    ar += AFFECT_POSITIONS[id].arousal * b;
    mass += b;
  }
  return mass > 0 ? Object.freeze({ valence: v / mass, arousal: ar / mass }) : Object.freeze({ valence: 0, arousal: 0 });
}
function step(state, now, cfg, events = []) {
  const t = Number.isFinite(now) ? now : Date.now();
  const s = sanitizeState(state, cfg, t);
  const list = Array.isArray(events) ? events : [];
  const mode = sleepModeFor(list);
  let localHour = 12;
  for (const ev of list) {
    if (!ev || typeof ev !== "object") continue;
    if (ev.kind === "localHour") {
      localHour = num(ev.hour, 12, 0, 23.999);
    }
  }
  let w = { ...s, localHour, applied: 0, ignored: 0, drive: 0 };
  const a = cfg.affect;
  const emDt = hours(t, s.affectAt);
  const logits = {};
  const slow = {};
  for (const id of EMOTION_IDS) {
    const dyn = cfg.dynamics[id];
    const beta = logit(dyn.baseline);
    const lamFast = Math.LN2 / Math.max(0.02, dyn.halfLifeHours * a.fastRatio);
    const lamSlow = Math.LN2 / Math.max(0.02, dyn.halfLifeHours * a.slowRatio);
    const fPrev = s.logits[id] - beta - s.slow[id];
    const sSlow = relax(s.slow[id], 0, lamSlow, emDt);
    const fNow = relax(fPrev, 0, lamFast, emDt);
    slow[id] = sSlow;
    logits[id] = clamp(beta + fNow + sSlow, -30, 30);
  }
  w = { ...w, logits, slow };
  let sleepAt = s.sleepAt, driftAt = s.driftAt;
  function integrate(until, asleep, tauFactor, driftFactor) {
    const end = Math.min(t, until);
    if (end > sleepAt && mode !== "hold") {
      const tau = asleep ? cfg.sleep.tauSleep : cfg.sleep.tauWake * tauFactor;
      w.S = relax(w.S, asleep ? cfg.sleep.floor : cfg.sleep.ceiling, 1 / tau, hours(end, sleepAt));
      sleepAt = end;
    }
    if (end > driftAt) {
      const dt = hours(end, driftAt);
      w.drift = asleep ? relax(w.drift, 0, Math.LN2 / a.sleepRecoveryHalfLifeHours, dt) : linearDrift(w.drift, a.driftPerHour * driftFactor, dt, a.driftFloor, 0);
      driftAt = end;
    }
  }
  for (const ev of list) {
    if (ev?.kind !== "rateInterval" || !ev.interval) continue;
    const span = ev.interval;
    if (Number.isFinite(span.until)) integrate(
      span.until,
      span.asleep === true,
      num(span.tauWakeFactor, 1, 0.25, 2),
      num(span.driftFactor, 1, 0, 1)
    );
  }
  integrate(t, mode === "asleep", 1, 1);
  const frDt = hours(t, s.frictionAt);
  w = { ...w, friction: relax(w.friction, 0, Math.LN2 / cfg.friction.halfLifeHours, frDt) };
  w = applyAffectRecovery(w, recoveryFactor(list), cfg);
  w = applyAffect(w, collectPulses(list, a.dampK, reappraisalFactor(list)), cfg);
  for (const ev of list) {
    if (!ev || typeof ev !== "object") continue;
    if (ev.kind === "sleepDose" || ev.kind === "sleepRelief" || ev.kind === "outputDose") {
      w = applyPulse(w, ev, cfg);
    }
  }
  if (w.drive !== 0) {
    w = { ...w, drift: clamp(w.drift + w.drive * a.moodRecovery, a.driftFloor, 0) };
  }
  const intensities = {};
  let vSum = 0;
  let arSum = 0;
  let mass = 0;
  for (const id of EMOTION_IDS) {
    const pos = AFFECT_POSITIONS[id];
    const readout = w.logits[id] + a.driftGain * w.drift * pos.valence;
    const intensity = sigmoid(readout);
    intensities[id] = intensity;
    mass += intensity;
    vSum += pos.valence * intensity;
    arSum += pos.arousal * intensity;
  }
  const origin = circumplexOrigin(cfg);
  const valence = mass > 0 ? clamp(vSum / mass - origin.valence, -1, 1) : 0;
  const arousal = mass > 0 ? clamp(arSum / mass - origin.arousal, -1, 1) : 0;
  const circ = circadian(w.localHour, cfg.sleep.alertPeakHour);
  const sleepiness = clamp(w.S - cfg.sleep.circadianAmplitude * circ, cfg.sleep.floor, cfg.sleep.ceiling);
  const next = {
    logits: w.logits,
    slow: w.slow,
    S: w.S,
    friction: w.friction,
    drift: w.drift,
    affectAt: later(t, s.affectAt),
    sleepAt: later(t, s.sleepAt),
    frictionAt: later(t, s.frictionAt),
    driftAt: later(t, s.driftAt)
  };
  return { state: next, intensities, sleepiness, coreAffect: { valence, arousal }, applied: w.applied, ignored: w.ignored };
}

// ../../../deepseek-harness/openclaw-psyche-flow/src/bridge/appraisal.ts
var AGENCIES = ["self", "other", "circumstance", "unknown"];
function readAppraisal(raw) {
  const { relevance, goalImpact, certainty, control, agency = "unknown", unexpectedness = 0 } = raw;
  const valid = (v, min = 0) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= 1;
  if (!valid(relevance) || !valid(goalImpact, -1) || !valid(certainty) || !valid(control) || !valid(unexpectedness) || !AGENCIES.some((a) => a === agency))
    return null;
  return { relevance, goalImpact, certainty, control, agency, unexpectedness };
}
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

// ../../../deepseek-harness/openclaw-psyche-flow/src/bridge/relation.ts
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

// ../../../deepseek-harness/openclaw-psyche-flow/src/bridge/state-map.ts
var CUE_INTERVAL_MS = 864e5;
var MAX_CUE_ENTRIES = 64;
var MAX_LOAD = 1;
function emptyBridgeRuntime(now = Date.now()) {
  return {
    version: 4,
    load: 0,
    loadAt: now,
    phaseOffset: 0,
    phaseAt: now,
    habituation: {},
    relations: {},
    activePartnerId: null,
    cueAt: {},
    supportBuffer: 0,
    supportAt: now
  };
}
function sanitizeBridgeRuntime(raw, now = Date.now()) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return emptyBridgeRuntime(now);
  const r = raw;
  const phase = Number(r.phaseOffset);
  const phaseAt = Number(r.phaseAt);
  const repeatHistory = {};
  if (r.habituation && typeof r.habituation === "object" && !Array.isArray(r.habituation)) {
    for (const [key, value] of Object.entries(r.habituation)) {
      if (!key || key === "__proto__" || key === "constructor" || key === "prototype") continue;
      if (!value || typeof value !== "object" || Array.isArray(value)) continue;
      const v = value;
      const at = Number(v.at);
      const count = Number(v.count);
      if (Number.isFinite(at) && Number.isFinite(count) && count > 0) {
        const record = { at, count };
        if (v.direction === 1 || v.direction === -1) record.direction = v.direction;
        repeatHistory[key] = record;
      }
    }
  }
  const relations = sanitizeRelations(r.relations, now);
  const activeCandidate = sanitizePartnerId(r.activePartnerId);
  const activePartnerId = activeCandidate && relations[activeCandidate] ? activeCandidate : null;
  const cueAt = {};
  const rawCues = r.cueAt && typeof r.cueAt === "object" && !Array.isArray(r.cueAt) ? r.cueAt : {};
  const recent = [];
  for (const [key, value] of Object.entries(rawCues)) {
    const t = Number(value);
    if (key === "" || key === "__proto__" || key === "constructor" || key === "prototype") continue;
    if (Number.isFinite(t) && t >= 0 && now - t < CUE_INTERVAL_MS) recent.push([key, t]);
  }
  recent.sort((a, b) => b[1] - a[1]);
  for (const [key, t] of recent.slice(0, MAX_CUE_ENTRIES)) cueAt[key] = t;
  const support = Number(r.supportBuffer);
  const supportAt = Number(r.supportAt);
  const load = Number(r.load);
  const loadAt = Number(r.loadAt);
  return {
    version: 4,
    // Backward-compatible: old stored runtimes have no load field -> 0.
    load: Number.isFinite(load) ? Math.max(0, Math.min(MAX_LOAD, load)) : 0,
    loadAt: Number.isFinite(loadAt) ? Math.max(0, Math.min(1e15, loadAt)) : now,
    phaseOffset: Number.isFinite(phase) ? Math.max(-MAX_PHASE_OFFSET_HOURS, Math.min(MAX_PHASE_OFFSET_HOURS, phase)) : 0,
    phaseAt: Number.isFinite(phaseAt) ? Math.max(0, Math.min(1e15, phaseAt)) : now,
    habituation: repeatHistory,
    relations,
    activePartnerId,
    cueAt,
    supportBuffer: Number.isFinite(support) ? Math.max(0, Math.min(1, support)) : 0,
    supportAt: Number.isFinite(supportAt) ? Math.max(0, Math.min(1e15, supportAt)) : now
  };
}
function toCoreState(raw, cfg, now = Date.now()) {
  return sanitizeState(raw, cfg ?? coreConfigFor(void 0), now);
}
function initialCoreState(cfg, now = Date.now()) {
  return initialState(cfg, now);
}

// ../../../deepseek-harness/openclaw-psyche-flow/src/bridge/reports.ts
var REPEAT_DISCOUNT_RHO = 0.6;
var REPEAT_WINDOW_MS = 2 * 60 * 60 * 1e3;
var MAX_DIRECT_DELTAS = 3;
function repeatDiscountFactor(count) {
  const n = Number.isFinite(count) ? Math.max(1, Math.floor(count)) : 1;
  return Math.pow(REPEAT_DISCOUNT_RHO, n - 1);
}
function cleanDeltas(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const entries = [];
  for (const [key, value] of Object.entries(raw)) {
    if (!EMOTION_IDS.includes(key)) continue;
    const n = Number(value);
    if (!Number.isFinite(n)) continue;
    const v = clamp(n, -1, 1);
    if (v !== 0) entries.push({ id: key, value: v });
  }
  entries.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const out = {};
  for (const e of entries.slice(0, MAX_DIRECT_DELTAS)) out[e.id] = e.value;
  return out;
}
function discountReport(records, deltas, at, source) {
  const ids = Object.keys(deltas);
  const keyOf = (id) => source === "self" ? id : `${source}:${id}`;
  const recent = (id) => {
    const prev = records[keyOf(id)];
    return prev && at >= prev.at && at - prev.at <= REPEAT_WINDOW_MS ? prev : void 0;
  };
  const novelMix = ids.length > 1 && ids.some((id) => !recent(id));
  const out = {};
  for (const id of ids) {
    const prev = recent(id);
    const value = deltas[id] ?? 0;
    const direction = value < 0 ? -1 : 1;
    const repeat = prev && !novelMix && (prev.direction === void 0 || prev.direction === direction);
    const count = repeat ? prev.count + 1 : 1;
    const delta = value * repeatDiscountFactor(count);
    if (delta !== 0) out[id] = delta;
    records[keyOf(id)] = { at, count, direction };
  }
  return out;
}

// ../../../deepseek-harness/openclaw-psyche-flow/src/output-rates.ts
var DEFAULT_OUTPUT_RATES = Object.freeze({
  sleep: Object.freeze({ textPerChar: 0.02, voicePerChar: 0.035, stickerPerItem: 0.01, mediaPerItem: 0.5 }),
  friction: Object.freeze({ textPerChar: 0.05, voicePerChar: 0.08, stickerPerItem: 0.02, mediaPerItem: 1 })
});
function outputDosesOf(counts, rates) {
  const txt = Math.max(0, Number(counts.textLength) || 0);
  const voice = Math.max(0, Number(counts.voiceChars) || 0);
  const sticker = Math.max(0, Number(counts.stickerCount) || 0);
  const media = Math.max(0, Number(counts.mediaCount) || 0);
  const f = rates.sleep;
  const r = rates.friction;
  return {
    sleep: txt * f.textPerChar + voice * f.voicePerChar + sticker * f.stickerPerItem + media * f.mediaPerItem,
    friction: txt * r.textPerChar + voice * r.voicePerChar + sticker * r.stickerPerItem + media * r.mediaPerItem
  };
}

// ../../../deepseek-harness/openclaw-psyche-flow/src/bridge/adapter.ts
var CBT_NADIR_HOUR = 5;
var PRC_AMPLITUDE_HOURS = 0.5;
var PHASE_HOMEOSTASIS_HALFLIFE_HOURS = 72;
var MASKING_MAX_POINTS = 8;
var ZEITGEBER_WEIGHT = Object.freeze({
  light: 1,
  exercise: 0.6,
  meal: 0.3,
  social: 0.2
});
var REAPPRAISAL_RECOVERY_FRACTION = 0.7;
var ALLOSTATIC_HALFLIFE_HOURS = 72;
var STRESS_DOSE_SCALE = 0.25;
function signedHourDiff(h, ref) {
  const d = ((h - ref) % 24 + 24) % 24;
  return d > 12 ? d - 24 : d;
}
function phaseDelta(type, intensity, localHour, phaseOffset = 0) {
  const weight = ZEITGEBER_WEIGHT[type] ?? 0;
  if (weight <= 0) return 0;
  const strength = clamp(intensity, 0, 1);
  const offset = Number.isFinite(phaseOffset) ? phaseOffset : 0;
  const diff = signedHourDiff(localHour, CBT_NADIR_HOUR + offset);
  if (Math.abs(diff) < 1e-9) return 0;
  const direction = diff < 0 ? 1 : -1;
  return direction * PRC_AMPLITUDE_HOURS * weight * strength;
}
function maskingOf(type, intensity) {
  if (type !== "light" && type !== "exercise" && type !== "meal") return 0;
  const strength = clamp(intensity, 0, 1);
  const weight = ZEITGEBER_WEIGHT[type] ?? 0;
  return -MASKING_MAX_POINTS * weight * strength;
}
function decayAnchor(now, previous, value) {
  return value === 0 ? now : Math.max(previous, now);
}
function adapt(inputs, runtime, ctx) {
  const list = Array.isArray(inputs) ? inputs : [];
  const { now } = ctx;
  if (!Number.isFinite(now)) throw new TypeError("Input adaptation requires a finite timestamp");
  const hour = clamp(ctx.localHour, 0, 24);
  const base = runtime && typeof runtime === "object" ? runtime : emptyBridgeRuntime(now);
  let phaseAcc = clamp(Number(base.phaseOffset), -MAX_PHASE_OFFSET_HOURS, MAX_PHASE_OFFSET_HOURS);
  if (!Number.isFinite(phaseAcc)) phaseAcc = 0;
  const phaseAtPrev = num(base.phaseAt, now, 0, 1e15);
  const phaseDt = Math.max(0, (now - phaseAtPrev) / 36e5);
  phaseAcc = relax(phaseAcc, 0, Math.LN2 / PHASE_HOMEOSTASIS_HALFLIFE_HOURS, phaseDt);
  let masking = 0;
  let regulation = null;
  const records = { ...base.habituation };
  const affectEvents = [];
  const pulseEvents = [];
  const relOps = [];
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    if (raw.kind === "relationDefine") {
      relOps.push({
        op: "define",
        partnerId: raw.partnerId,
        label: raw.label,
        model: raw.model,
        anxiety: raw.anxiety,
        avoidance: raw.avoidance
      });
    } else if (raw.kind === "relationEvent") {
      relOps.push({
        op: "event",
        partnerId: raw.partnerId,
        eventType: raw.type,
        intensity: raw.intensity,
        appraisal: raw.appraisal,
        regulation: raw.regulation
      });
    } else if (raw.kind === "relationSelect") {
      relOps.push({ op: "select", partnerId: raw.partnerId });
    } else if (raw.kind === "relationRemove") {
      relOps.push({ op: "remove", partnerId: raw.partnerId });
    }
  }
  const rel = gateRelations(relOps, base.relations ?? {}, base.activePartnerId ?? null, now, ctx);
  const evaluations = [...rel.evaluations];
  const supportPrev = clamp(num(base.supportBuffer, 0, 0, 1), 0, 1);
  const supportAtPrev = num(base.supportAt, now, 0, 1e15);
  const elapsedH = Math.max(0, (now - supportAtPrev) / 36e5);
  const supportDecayed = supportPrev * Math.exp(-Math.LN2 * elapsedH / SUPPORT_BUFFER_HALFLIFE_HOURS);
  const supportGain = clamp(num(rel.supportGain, 0, 0, 1), 0, 1);
  const supportBuffer = clamp(supportDecayed + (1 - supportDecayed) * supportGain, 0, 1);
  const supportAt = decayAnchor(now, supportAtPrev, supportPrev);
  const loadPrev = clamp(num(base.load, 0, 0, MAX_LOAD), 0, MAX_LOAD);
  const loadAtPrev = num(base.loadAt, now, 0, 1e15);
  const loadDtH = Math.max(0, (now - loadAtPrev) / 36e5);
  const loadDecayed = loadPrev * Math.exp(-Math.LN2 * loadDtH / ALLOSTATIC_HALFLIFE_HOURS);
  let stressSum = 0;
  for (const raw of list) {
    if (!raw || typeof raw !== "object" || raw.kind !== "stressDose") continue;
    stressSum += num(raw.level, 0, 0, 1);
  }
  const stressDose = clamp(stressSum, 0, 1) * STRESS_DOSE_SCALE;
  const load = clamp(loadDecayed + stressDose, 0, MAX_LOAD);
  const loadAt = decayAnchor(now, loadAtPrev, loadPrev);
  const negativeKeep = 1 - supportBuffer;
  if (supportGain > 0) {
    pulseEvents.push({
      kind: "affectRecovery",
      strength: supportGain * SUPPORT_RECOVERY_FRACTION
    });
  }
  let hasAffect = false;
  function addAffect(deltas, at, source) {
    if (!Object.keys(deltas).length) return;
    hasAffect = true;
    const out = discountReport(records, deltas, at, source);
    const buffered = applyNegativeBuffer(out, negativeKeep);
    if (Object.keys(buffered).length > 0) affectEvents.push({ kind: "affectSet", deltas: buffered });
  }
  for (const raw of list) {
    if (raw && raw.kind === "affectDelta") {
      addAffect(cleanDeltas(raw.deltas), Number.isFinite(raw.at) ? raw.at : now, raw.source);
    } else if (raw?.kind === "appraisal") {
      const evaluation = evaluate(raw.appraisal, 1, 1, "reported", {
        personality: ctx.personality,
        regulation: raw.regulation
      });
      evaluations.push(evaluation);
      addAffect(evaluation.deltas, now, "self");
    }
  }
  addAffect(rel.deltas, now, "relation");
  for (const evaluation of evaluations) {
    if (evaluation.regulation?.attenuation) regulation = evaluation.regulation.strategy;
  }
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    if (raw.kind === "zeitgeber") {
      const type = raw.type;
      const intensity = raw.intensity;
      phaseAcc = clamp(phaseAcc + phaseDelta(type, intensity, hour, phaseAcc), -MAX_PHASE_OFFSET_HOURS, MAX_PHASE_OFFSET_HOURS);
      masking += maskingOf(type, intensity);
    } else if (raw.kind === "sleepState") {
      pulseEvents.push({ kind: "sleepTarget", mode: raw.mode === "asleep" ? "asleep" : "awake" });
    } else if (raw.kind === "dose") {
      const sleep = Number(raw.sleep);
      if (Number.isFinite(sleep) && sleep > 0) pulseEvents.push({ kind: "sleepDose", points: sleep });
      if (Number.isFinite(sleep) && sleep < 0) pulseEvents.push({ kind: "sleepRelief", points: -sleep });
    } else if (raw.kind === "output") {
      const counts = {
        textLength: Math.max(0, Number(raw.text) || 0),
        voiceChars: Math.max(0, Number(raw.voice) || 0),
        stickerCount: Math.max(0, Number(raw.sticker) || 0),
        mediaCount: Math.max(0, Number(raw.media) || 0)
      };
      const doses = outputDosesOf(counts, ctx.outputRates ?? DEFAULT_OUTPUT_RATES);
      pulseEvents.push({ kind: "outputDose", sleep: doses.sleep, friction: doses.friction });
    } else if (raw.kind === "regulation") {
      if (raw.strategy === "suppression") {
        regulation = "suppression";
      } else if (raw.strategy === "reappraisal") {
        regulation = "reappraisal";
        const strength = clamp(num(raw.strength, 0.5, 0, 1), 0, 1);
        pulseEvents.push(hasAffect ? { kind: "reappraisal", strength } : { kind: "affectRecovery", strength: strength * REAPPRAISAL_RECOVERY_FRACTION });
      }
    }
  }
  const events = [...pulseEvents, ...affectEvents];
  return {
    events,
    evaluations,
    runtime: {
      version: 4,
      load,
      loadAt,
      phaseOffset: phaseAcc,
      phaseAt: decayAnchor(now, phaseAtPrev, base.phaseOffset),
      habituation: records,
      relations: rel.relations,
      activePartnerId: rel.activePartnerId,
      cueAt: { ...base.cueAt ?? {} },
      supportBuffer,
      supportAt
    },
    masking: clamp(masking, -MASKING_MAX_POINTS, 0),
    regulation,
    relation: rel.expression
  };
}

// ../../../deepseek-harness/openclaw-psyche-flow/src/bridge/facade.ts
var LOAD_BASELINE_GAIN = 0.2;
var LOAD_IMPULSE_GAIN_BOOST = 0.15;
function withLoad(config, load) {
  const factor = clamp(load, 0, 1);
  const dynamics = { ...config.dynamics };
  for (const id of EMOTION_IDS) {
    const neg = Math.max(0, -AFFECT_POSITIONS[id].valence);
    if (neg <= 0) continue;
    const before = dynamics[id];
    dynamics[id] = sanitizeDynamicsEntry({
      ...before,
      baseline: before.baseline * (1 + LOAD_BASELINE_GAIN * neg * factor)
    });
  }
  return {
    ...config,
    dynamics,
    affect: sanitizeAffect({
      ...config.affect,
      gain: config.affect.gain * (1 + LOAD_IMPULSE_GAIN_BOOST * factor)
    })
  };
}
function wrapHour(h) {
  const n = Number.isFinite(h) ? h : 0;
  return (n % 24 + 24) % 24;
}
function advance(input, legacy40 = false) {
  const { now } = input;
  if (!Number.isFinite(now) || !Number.isFinite(input.localHour)) {
    throw new TypeError("A transition requires finite now and localHour clocks");
  }
  const plan = input.plan ?? null;
  const trackLoad = input.loadEnabled !== false;
  const inputs = trackLoad ? [...input.inputs ?? []] : (input.inputs ?? []).filter((item) => item?.kind !== "stressDose");
  if (plan?.sleepMode === "asleep") inputs.push({ kind: "sleepState", at: now, mode: "asleep" });
  let cueFired = false;
  const cueKey = typeof input.cueKey === "string" && input.cueKey !== "" ? input.cueKey : null;
  const lastCue = cueKey ? Number(input.runtime?.cueAt?.[cueKey]) : NaN;
  const intensity = clamp(plan?.cueIntensity ?? 1, 0, 1);
  const cueDue = cueKey && intensity > 0 && input.cueOnset === true && (!Number.isFinite(lastCue) || now - lastCue >= CUE_INTERVAL_MS);
  if (plan?.zeitgeber && cueDue) {
    inputs.push({ kind: "zeitgeber", at: now, type: plan.zeitgeber, intensity });
    cueFired = true;
  }
  const ctx = {
    now,
    localHour: input.localHour,
    outputRates: input.outputRates,
    personality: legacy40 ? void 0 : input.config.personality,
    legacy40
  };
  const adapted = adapt(inputs, input.runtime, ctx);
  if (cueFired && cueKey) adapted.runtime.cueAt[cueKey] = now;
  const segmented = !!input.intervals?.length;
  const tauFactor = segmented ? 1 : plan?.tauWakeFactor ?? 1;
  const driftSlopeFactor = segmented ? 1 : plan?.stimulationFactor ?? DEFAULT_DRIFT_SLOPE_FACTOR;
  const load = trackLoad ? num(adapted.runtime.load, 0, 0, 1) : 0;
  const needCopy = adapted.runtime.phaseOffset !== 0 || tauFactor !== 1 || driftSlopeFactor !== 1 || load > 0;
  let cfg = !needCopy ? input.config : {
    ...input.config,
    affect: {
      ...input.config.affect,
      driftPerHour: input.config.affect.driftPerHour * driftSlopeFactor
    },
    sleep: {
      ...input.config.sleep,
      alertPeakHour: adapted.runtime.phaseOffset === 0 ? input.config.sleep.alertPeakHour : wrapHour(input.config.sleep.alertPeakHour + adapted.runtime.phaseOffset),
      tauWake: input.config.sleep.tauWake * tauFactor
    }
  };
  if (load > 0) cfg = withLoad(cfg, load);
  const events = [...adapted.events, { kind: "localHour", hour: input.localHour }];
  for (const interval of input.intervals ?? []) events.push({ kind: "rateInterval", interval });
  const asleep = sleepModeFor(events) === "asleep";
  const effective = asleep ? events.filter((e) => e.kind !== "sleepRelief") : events;
  const coreOut = step(input.core, now, cfg, effective);
  const displaySleepiness = clamp(
    coreOut.sleepiness + adapted.masking,
    input.config.sleep.floor,
    input.config.sleep.ceiling
  );
  const output = Object.freeze({
    core: coreOut,
    displaySleepiness,
    regulation: adapted.regulation,
    // Expression-layer only: never a core state, never re-stepped downstream.
    relation: adapted.relation
  });
  return { core: coreOut.state, runtime: adapted.runtime, output, events: effective, evaluations: adapted.evaluations };
}

// ../../../deepseek-harness/openclaw-psyche-flow/src/bridge/replay.ts
function replay(input) {
  const turns = Array.isArray(input.turns) ? input.turns : [];
  let core = input.core;
  let runtime = input.runtime;
  const frames = [];
  for (let i = 0; i < turns.length; i += 1) {
    const turn = turns[i];
    if (!Number.isFinite(turn?.now) || !Number.isFinite(turn?.localHour)) {
      throw new TypeError(`Missing replay clock at frame ${i}`);
    }
    const result = advance({
      ...turn,
      core,
      runtime,
      config: turn.config ?? input.config,
      inputs: Array.isArray(turn.inputs) ? turn.inputs : []
    });
    core = result.core;
    runtime = result.runtime;
    frames.push(Object.freeze({ index: i, core, runtime, output: result.output }));
  }
  return frames;
}
export {
  ACTIVITY_KINDS,
  ACTIVITY_TAU_BOUND,
  AFFECTION_CLOSENESS_GAIN,
  AGENCIES,
  ALLOSTATIC_HALFLIFE_HOURS,
  ANXIETY_THREAT_GAIN,
  AVOIDANCE_DISCLOSURE_DISCOUNT,
  CBT_NADIR_HOUR,
  CLOSENESS_HALF_LIFE_DAYS,
  CONFLICT_CLOSENESS_COST,
  CONFLICT_GOAL_OBSTRUCTION,
  CONTACT_GRACE_DAYS,
  CUE_INTERVAL_MS,
  CUE_ONSET_WINDOW_HOURS,
  DEFAULT_DRIFT_SLOPE_FACTOR,
  DEFAULT_TRUST_RATES,
  DISCLOSURE_CLOSENESS_GAIN,
  DISCLOSURE_INTIMATE,
  DISCLOSURE_PERSONAL,
  INCLUSIVE_CLOSENESS,
  INITIAL_CLOSENESS,
  LOAD_BASELINE_GAIN,
  LOAD_IMPULSE_GAIN_BOOST,
  MASKING_MAX_POINTS,
  MAX_DIRECT_DELTAS,
  MAX_LABEL_CHARS,
  MAX_LOAD,
  MAX_PARTNERS,
  MAX_PHASE_OFFSET_HOURS,
  PHASE_HOMEOSTASIS_HALFLIFE_HOURS,
  PRC_AMPLITUDE_HOURS,
  PRESENCE_TRUST_PULSE,
  REAPPRAISAL_RECOVERY_FRACTION,
  REJECTION_GOAL_OBSTRUCTION,
  RELATION_EVENTS,
  REPEAT_DISCOUNT_RHO,
  REPEAT_WINDOW_MS,
  STRAIN_HALF_LIFE_DAYS,
  STRESS_DOSE_SCALE,
  SUPPORT_BUFFER_HALFLIFE_HOURS,
  SUPPORT_BUFFER_MAX,
  SUPPORT_RECOVERY_FRACTION,
  ZEITGEBER_WEIGHT,
  activityPlan,
  adapt,
  advance,
  applyNegativeBuffer,
  appraisalAttenuation,
  cleanDeltas,
  effectiveCloseness,
  emptyBridgeRuntime,
  evaluate,
  evolveRelation,
  expressionFor,
  gateRelations,
  initialCoreState,
  isActivityKind,
  isCueOnset,
  isRelationalEvent,
  isRelationalModel,
  learnTrust,
  maskingOf,
  modelForLabel,
  phaseDelta,
  readAppraisal,
  repeatDiscountFactor,
  replay,
  sanitizeBridgeRuntime,
  sanitizePartnerId,
  sanitizeRelationalState,
  sanitizeRelations,
  storedKindFor,
  toCoreState,
  upsertRelation
};
