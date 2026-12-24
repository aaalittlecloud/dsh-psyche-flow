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
var angleAt = (index) => index * Math.PI / 4;
function wheelAngle(id) {
  return angleAt(EMOTION_IDS.indexOf(id));
}
function oppositeOf(id) {
  return EMOTION_IDS[(EMOTION_IDS.indexOf(id) + 4) % 8];
}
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

// ../../openclaw-psyche-flow/src/core/types.ts
var DEFAULT_AFFECT_CAP = 3;

// ../../openclaw-psyche-flow/src/core/config.ts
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
function mergeCoreConfig(base, overrides, individual) {
  const o = asRecord(overrides);
  const personality = o.personality === void 0 ? base.personality : personalityOf(o.personality);
  const seed = o.personality === void 0 ? base : coreConfigFor(personality, individual);
  const dynamics = {};
  const dynRaw = asRecord(o.dynamics);
  for (const id of EMOTION_IDS) {
    dynamics[id] = sanitizeDynamicsEntry({ ...seed.dynamics[id], ...asRecord(dynRaw[id]) });
  }
  const sleep = sanitizeSleep({ ...seed.sleep, ...asRecord(o.sleep) });
  const friction = sanitizeFriction({ ...seed.friction, ...asRecord(o.friction) });
  return {
    personality,
    dynamics,
    affect: sanitizeAffect({ ...seed.affect, ...asRecord(o.affect) }),
    sleep,
    friction
  };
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
function profileLine(id) {
  const p = personalityOf(id);
  return `Big Five: O ${p.openness.toFixed(2)}, C ${p.conscientiousness.toFixed(2)}, E ${p.extraversion.toFixed(2)}, A ${p.agreeableness.toFixed(2)}, N ${p.neuroticism.toFixed(2)}.`;
}

// ../../openclaw-psyche-flow/src/core/step.ts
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
export {
  AFFECT_POSITIONS,
  DEFAULT_AFFECT,
  DEFAULT_AFFECT_CAP,
  DEFAULT_FRICTION,
  DEFAULT_SLEEP,
  DRIFT_SLOPE_PER_HOUR,
  EMOTION_IDS,
  EMOTION_NAMES,
  PROFILE_IDS,
  asRecord,
  circadian,
  clamp,
  coreConfigFor,
  couplingMatrix,
  damped,
  emotionIndex,
  initialState,
  linearDrift,
  logit,
  mergeCoreConfig,
  normalizeBigFive,
  num,
  oppositeOf,
  personalityOf,
  profileLine,
  relax,
  sanitizeAffect,
  sanitizeDynamicsEntry,
  sanitizeFriction,
  sanitizeSleep,
  sanitizeState,
  saturate,
  sigmoid,
  sleepModeFor,
  step,
  wheelAngle
};
