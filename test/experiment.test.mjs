import test from 'node:test';
import assert from 'node:assert/strict';
import { relationshipStudy } from '../website/trust-chart.mjs';

test('relationship study exposes finite three-axis endpoints for both conditions', () => {
  const study = relationshipStudy();
  assert.ok(study.routine.length > 0);
  assert.ok(study.repaired.length > 0);
  for (const series of [study.routine, study.repaired]) {
    for (const point of series) {
      for (const key of ['trust', 'closeness', 'strain']) assert.equal(Number.isFinite(point[key]), true);
    }
  }
  const routine = study.routine.at(-1);
  const repaired = study.repaired.at(-1);
  assert.ok(repaired.trust - routine.trust > 0.2);
  assert.equal(Number.isFinite(repaired.closeness - routine.closeness), true);
  assert.equal(Number.isFinite(repaired.strain - routine.strain), true);
});
