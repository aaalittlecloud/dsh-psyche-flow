# Verification and deterministic simulation report

[中文](EXPERIMENTS.zh-CN.md) · [Usage](../README.md) · [Experiment chart](https://aaalittlecloud.github.io/dsh-psyche-flow/#experience)

## Scope

This report covers deterministic checks and the relationship simulation shown on the Pages research panel. It does not claim that the plugin improves conversational naturalness or reproduces human psychology.

## Reproduce the page data

From a source checkout with dependencies installed, run

```bash
npm run experiment
```

The command executes `scripts/reproduce-study.mjs`. The script calls `website/trust-chart.mjs` and the real DSH relation transition path. It writes `website/lab/simulation-results.json`, including the source module, schema, daily observations, and endpoint differences. `npm run build:site` then bundles that file into the bilingual research pages.

The protocol keeps the same partner, clock, breach, apology, restitution, and day-60 conflict in both conditions. Days 12–16 contain either five follow-through events or five ordinary-presence events. The comparison therefore changes one planned input while holding the rest of the event sequence constant.

## Reading the result

The page reports day-60 trust, closeness, and strain for both conditions and the repaired-minus-ordinary difference. Trust is the primary contrast because the relation core explicitly updates it from breach and follow-through evidence. Closeness and strain are secondary state variables and may show smaller differences under this protocol.

This is a deterministic state simulation. It does not call a model, collect ratings, fit parameters, or hand-tune values. The generated JSON is the audit artifact for the displayed numbers.

## Verification checks

| Command | Scope |
| --- | --- |
| `node scripts/build-site.mjs && npm test` | Build the site and run the DSH unit tests |
| `npm run experiment` | Regenerate the deterministic research JSON |

## Evidence boundaries

- The simulation validates the implemented transition path under a scripted input sequence.
- It does not establish external validity, model behavior, subjective experience, or real-world relationship outcomes.
- Any change to the relation core or protocol requires regenerating the JSON and reviewing the resulting page.




