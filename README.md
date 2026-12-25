# dsh-psyche-flow

**English** · [中文](README.zh-CN.md)

The DeepSeek Harness port of PsycheFlow. It maintains persona, the OpenClaw-compatible eight-dimensional Plutchik affect core, two-process sleep pressure, friction, schedules, relationship evolution and local memory for whitelisted sessions, then injects a bounded state snapshot into the next prompt. DSH keeps its host routes and memory features while routing core state through the same single-transition Bridge facade used by OpenClaw.

## Features

- Pure state core and time progression.
- OpenClaw-compatible Core + Bridge semantics with independent affect intensities, Big Five modulation, appraisal, relationship gates, allostatic load, sleep state and friction.
- Unified `psyche_report` for appraisal, affect, stress, regulation and relationship events.
- Two local memory tiers with scientific retrieval scoring and episodic compression.
- Relationship expression cues that respond to trust, closeness, strain and attachment orientation.
- Schedules, random events, sleepiness, session whitelist and `/psyche` command.
- OpenClaw capabilities are also available through unified `psyche_schedule`, `psyche_event`, `psyche_config`, `psyche_report`, `psyche_state_reset`, and read-only `psyche_help`, plus trace/replay, host signals, output metering, schedule `kind/intensity`, historical rate intervals, per-session overrides, and sender admission.
- The core accepts the complete bundled OpenClaw persona table and custom Big Five vectors. New installations use the OpenClaw weekday sleep and meal schedule and its three default random events.
- Host parity layers include coalescing async state persistence, common `llm/request` snapshot attachment, HMAC-redacted replayable traces and per-session diagnostics.
- Models see a compact always-on tool guide in the private snapshot and can call the read-only `psyche_help` tool for detailed usage and boundaries.

The scientific part of session state uses the OpenClaw canonical structure `core`, `bridge` and `lastOutput`, with host metadata stored alongside it. Legacy affect, energy and automatic write-back fields have been removed. Export data before upgrading and initialize sessions again.

Model-facing configuration is limited to safe presentation and input settings. Scientific dynamics, sleep and friction constants, initial sleep pressure and memory budgets remain host-admin settings. Timed events are synthetic internal cues and are never evidence of a real-world event.

## Memory switches

```json
{
  "memory": {
    "enabled": true,
    "scientificEnabled": true
  }
}
```

`enabled` disables the complete memory pipeline. `scientificEnabled` disables scientific retrieval scoring while preserving local memory files.

## Install

Add this local directory in DSH settings, or install `dsh-psyche-flow` with the plugin manager. Restart DSH and whitelist sessions in PsycheFlow settings.

## Documentation and page

- [Reference](docs/REFERENCE.md)
- [Appraisal and relationships](docs/APPRAISAL.md)
- [GitHub Pages](https://aaalittlecloud.github.io/dsh-psyche-flow/)
- [Bundled skill reference](skills/psyche-flow/SKILL.md)

## Development

```bash
npm ci
npm test
node scripts/build-site.mjs
```

Data is stored under `$DSH_HOME/dsh-psyche-flow/`. The plugin does not upload session data.

## License and thanks

MIT. Thanks to GPT-6.3 Astra and DeepSeek V4 Pro for their help during development.
