// A scripted 24 h day. Same clock and events for each profile.
import { initialState, coreConfigFor } from '../../src/core/index.ts';
import { emptyBridgeRuntime, advance, activityPlan } from '../../src/bridge/index.ts';
import { TRACE_FORMAT } from '../../src/trace.ts';

export function demo(profile = 'balanced') {
  const start = Date.UTC(2026, 0, 1, 7);
  const config = coreConfigFor(profile);
  let core = { ...initialState(config, start), S: 14 };
  let runtime = emptyBridgeRuntime(start);
  const frames = [];
  const partnerId = 'P01';
  const social = (type, intensity = 1) => ({ kind: 'relationEvent', partnerId, type, intensity });
  for (let i = 0; i <= 48; i++) {
    const now = start + i * 1_800_000;
    const localHour = (7 + i / 2) % 24;
    const affect = (deltas, source = 'self') => ({ kind: 'affectDelta', at: now, deltas, source });
    const events = {
      0: [{ kind: 'relationDefine', partnerId, model: 'communal', anxiety: 0.45, avoidance: 0.15 }],
      2: [
        {
          kind: 'appraisal',
          appraisal: {
            relevance: 0.9,
            goalImpact: 0.8,
            certainty: 0.35,
            control: 0.7,
            agency: 'self',
            unexpectedness: 0.1,
          },
        },
      ],
      5: [social('disclosure')],
      7: [affect({ surprise: 0.6, joy: 0.45 }, 'cron'), affect({ anticipation: 0.03 }, 'host')],
      9: [{ kind: 'output', runId: '', text: 380, voice: 0, sticker: 1, media: 0 }],
      12: [social('conflict', 0.9)],
      13: [{ kind: 'stressDose', at: now, level: 0.72, source: 'self' }],
      14: [
        {
          kind: 'appraisal',
          regulation: { strategy: 'distraction', strength: 1 },
          appraisal: {
            relevance: 0.95,
            goalImpact: -0.85,
            certainty: 0.91,
            control: 0.43,
            agency: 'other',
            unexpectedness: 0.15,
          },
        },
      ],
      15: [affect({ sadness: 0.3, anger: 0.26 })],
      17: [{ kind: 'regulation', strategy: 'reappraisal', strength: 0.65 }],
      19: [social('support')],
      20: [affect({ sadness: -0.42, fear: -0.25 })],
      22: [affect({ anticipation: 0.24 }, 'host')],
      23: [{ kind: 'output', runId: '', text: 280, voice: 144, sticker: 0, media: 0 }],
      25: [social('disclosure')],
      26: [social('affection')],
      27: [affect({ trust: 0.48, joy: 0.52 })],
      30: [affect({ joy: -0.12, anticipation: -0.12 })],
      47: [affect({ anticipation: 0.25 }, 'cron')],
    };
    const inputs = events[i] ?? [];
    const slot = i === 0 || i === 48 ? 'light' : i >= 32 ? 'sleep' : i >= 28 ? 'rest' : 'work';
    const input = {
      core,
      runtime,
      config,
      now,
      localHour,
      inputs,
      plan: activityPlan(slot, 1),
      cueOnset: slot === 'light',
      cueKey: slot === 'light' ? 'C01' : null,
      loadEnabled: true,
    };
    const first = inputs[0];
    const source =
      first?.kind === 'output'
        ? 'output'
        : !first || ['host', 'cron'].includes(first.source)
          ? 'prompt'
          : 'report';
    const expected = advance(input);
    frames.push({ source, input, expected });
    ({ core, runtime } = expected);
  }
  return { format: TRACE_FORMAT, frames };
}

// A matched 180-day comparison: same partner, breach, apology, silence and
// final appraisal. Only the evidence of follow-through differs. Equal numbers
// of contacts prevent inactivity alone from explaining the difference.
export function relationshipDemo(profile = 'balanced', repair = true) {
  const start = Date.UTC(2026, 0, 1, 23);
  const config = coreConfigFor(profile);
  let core = { ...initialState(config, start), S: 60 };
  let runtime = emptyBridgeRuntime(start);
  const frames = [];
  const partnerId = 'P01';
  const social = (type) => ({ kind: 'relationEvent', partnerId, type, intensity: 1 });
  const schedule = {
    0: { kind: 'relationDefine', partnerId, model: 'communal', anxiety: 0.25 },
    1: social('disclosure'),
    2: social('support'),
    3: social('followThrough'),
    4: social('disclosure'),
    5: social('affection'),
    6: social('followThrough'),
    7: social('disclosure'),
    8: social('affection'),
    9: social('followThrough'),
    10: {
      ...social('breach'),
      appraisal: {
        relevance: 0.95,
        goalImpact: -0.85,
        certainty: 1,
        control: 0.2,
        agency: 'other',
        unexpectedness: 0.7,
      },
    },
    11: social('apology'),
    // Both conditions include the same remedy.
    17: social('restitution'),
    18: social('support'),
    19: social('disclosure'),
    60: {
      ...social('conflict'),
      appraisal: {
        relevance: 0.7,
        goalImpact: -0.6,
        certainty: 0.45,
        control: 0.3,
        agency: 'unknown',
        unexpectedness: 0.2,
      },
    },
  };
  for (let i = 12; i <= 16; i++) schedule[i] = social(repair ? 'followThrough' : 'presence');
  // Each plan governs the interval that just elapsed. Observe at 07:00
  // after eight hours asleep, then at 23:00 after sixteen hours awake.
  for (let i = 0; i <= 360; i++) {
    const slept = i % 2 === 1;
    const now = start + (Math.floor(i / 2) * 24 + (slept ? 8 : 0)) * 3_600_000;
    const inputs = i % 6 === 0 && schedule[i / 6] ? [schedule[i / 6]] : [];
    const input = {
      core,
      runtime,
      config,
      now,
      localHour: slept ? 7 : 23,
      inputs,
      plan: slept ? activityPlan('sleep', 1) : null,
    };
    const expected = advance(input);
    frames.push({ source: inputs.length ? 'report' : 'prompt', input, expected });
    ({ core, runtime } = expected);
  }
  return { format: TRACE_FORMAT, frames };
}

