# dsh-psyche-flow

**English** · [中文](README.zh-CN.md)

The DeepSeek Harness port of OpenClaw PsycheFlow. It maintains persona, eight-emotion affect, two-process sleep, output friction, schedules, relationship evolution and local memory for whitelisted sessions, then injects a bounded state snapshot into the next prompt.

## Features

- OpenClaw-compatible pure state core and time progression.
- `psyche_appraise` for cognitive appraisal events.
- `psyche_relation` for trust, closeness, strain, breach, apology, restitution and follow-through.
- Two local memory tiers with scientific retrieval scoring and episodic compression.
- Relationship expression cues that respond to trust, closeness, strain and attachment orientation.
- Schedules, random events, sleepiness, session whitelist and `/psyche` command.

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

## Development

```bash
npm ci
npm test
node scripts/build-site.mjs
```

Data is stored under `$DSH_HOME/dsh-psyche-flow/`. The plugin does not upload session data.

## License and thanks

MIT. Thanks to GPT-6.3 Astra and DeepSeek V4 Pro for their help during development.
