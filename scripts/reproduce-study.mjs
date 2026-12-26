import { writeFile } from 'node:fs/promises';
import { relationshipStudy } from '../website/trust-chart.mjs';

const { routine, repaired } = relationshipStudy();
const rounded = (value) => Number(Number(value ?? 0).toFixed(6));
const simplify = (points) => points.map(({ day, trust, closeness, strain, value }) => ({
  day,
  trust: rounded(trust ?? value),
  closeness: rounded(closeness),
  strain: rounded(strain),
}));
const kept = simplify(repaired);
const ordinary = simplify(routine);
const lastKept = kept.at(-1);
const lastOrdinary = ordinary.at(-1);
const output = {
  schema: 1,
  generatedBy: 'scripts/reproduce-study.mjs',
  source: 'website/trust-chart.mjs relationshipStudy',
  profiles: ['dsh-relation-core'],
  conditions: {
    'dsh-relation-core': {
      protocol: 'same partner, breach, apology, restitution and final conflict; only days 12–16 differ',
      repaired: kept,
      routine: ordinary,
      endpointDelta: { trust: rounded(lastKept.trust - lastOrdinary.trust), closeness: rounded(lastKept.closeness - lastOrdinary.closeness), strain: rounded(lastKept.strain - lastOrdinary.strain) },
    },
  },
};
await writeFile(new URL('../website/lab/simulation-results.json', import.meta.url), JSON.stringify(output, null, 2) + '\n');
console.log(JSON.stringify({ schema: output.schema, endpointDelta: output.conditions['dsh-relation-core'].endpointDelta }, null, 2));


