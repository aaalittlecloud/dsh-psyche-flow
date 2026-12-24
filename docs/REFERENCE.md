# Reference

The DSH adapter is in `index.js`. The OpenClaw-compatible state transition is in `lib/openclaw-core.mjs`. Relationship logic is in `lib/openclaw-relation.mjs`. These modules are deterministic for the same state, timestamp, configuration and events.

## Prompt injection

Only whitelisted sessions receive a bounded state block. It includes persona, affect, sleep pressure, schedule, relationship cues and recalled memory. State is stored locally and refreshed on the next prompt build.

## Memory

`memory.enabled` controls fragment and episodic memory. `memory.scientificEnabled` controls cue matching, retention scoring and rehearsal reinforcement. Memory is session-scoped. Disabling memory preserves stored JSON.

## Appraisal and relationships

`psyche_appraise` converts goal impact, relevance, certainty, control and agency into bounded affect events. Personality changes perceived control of adverse events. `psyche_relation` evolves trust, closeness and strain. Support buffers negative affect. Breach, conflict and rejection create repair targets. Apology, restitution and follow-through address them in separate stages.

## Scientific boundary

Directions are informed by appraisal, emotion regulation, attachment and social support research. Gains, half-lives and thresholds are engineering parameters. They do not diagnose users or claim that an AI has human feelings or attachment.

## Data

Data stays under `$DSH_HOME/dsh-psyche-flow/`. Export before changing versions.
