# Reference

The DSH adapter is in `index.js`. State transition and relationship logic are in `lib/`. These modules are deterministic for the same state, timestamp, configuration and events.

If you are new to the plugin, start with the [feature map](https://aaalittlecloud.github.io/dsh-psyche-flow/), then use this page for core, injection, memory and host details. The model can follow the same path through the read-only `psyche_help` tool.

## OpenClaw core alignment

DSH now reuses the OpenClaw-compatible `Core + Bridge`. Each transition calls `advance()` once. The bridge owns appraisal, affect deltas, relationship events, sleep state, schedule activity, allostatic load, PRC/zeitgeber and display-only sleep masking. Renderers consume that snapshot and do not re-step the scientific state.

Scientific affect has eight independent intensity keys: `joy`, `trust`, `fear`, `surprise`, `sadness`, `disgust`, `anger` and `anticipation`. They are not normalized to a unit sum and the legacy `calm`/`contempt` pair is not used as a core dimension. Legacy fields have been removed from the API and state store.

The persisted session stores `core` for logits, Process-S pressure `S`, friction and time anchors. `bridge` stores relationship and runtime ledgers. `lastOutput` is the frozen snapshot shared by renderers and diagnostics.

The upgrade path does not migrate legacy affect distributions or event fields. Export data and initialize sessions again. Random events use `emotionDelta` directly.

The core personality accepts every id in the bundled OpenClaw persona table, including literary and AI character presets, plus a complete custom Big Five vector. Unknown ids fall back to `moderate` during configuration sanitization. The default schedule contains weekday sleep and meal windows, and the default random events are `good-sleep`, `nightmare` and `small-joy` with the OpenClaw values.
Basic bundled personas are numeric direction presets. Character IDs additionally have optional presentation-only prompts. Setting `characterPromptEnabled` also enables persona injection and fills an empty persona field with the selected character prompt. Turning persona injection off also turns the character prompt off. These prompts are bounded expression guidance, never identity claims, psychological measurements, facts, long quotations or replacements for task, safety, privacy, tool or sleep rules. Basic IDs and custom vectors never receive a character prompt.

## Remaining differences from OpenClaw

These are host integration differences and do not change the scientific core.

- DSH integrates through Cordis, HTTP routes and its settings panel. OpenClaw integrates through its native plugin API, hooks, commands and CLI.
- DSH retains local fragment memory, episodic memory and chat search, while registering the same six model tools as OpenClaw: `psyche_schedule`, `psyche_event`, `psyche_config`, `psyche_report`, `psyche_state_reset`, and `psyche_help`. OpenClaw provides those names through its native registry.
- DSH and OpenClaw use the same strict schedule fields. Every entry requires exactly one canonical `kind` from `sleep`, `rest`, `work`, `exercise`, `meal`, `social`, `light` and `screen`, and may include `intensity`. The removed DSH `type` field, aliases, title inference and sleepiness-rate inference are rejected in both plugins. Time progression generates OpenClaw-style historical rate intervals and PRC cue onset.
- When `sleepChatGuard` is enabled during `kind=sleep`, DSH replaces the complete prompt context with one sentence containing the active entry's `end` time as the local scheduled wake time. It defers ordinary chat, handles other requests normally, and can schedule an ordinary-chat reply after waking when needed. No schedule, mood or memory block is retained in that guarded request.
- DSH now includes trace replay, host signals, sender provenance, voice/sticker/media output rates, per-session core and safe host overrides (timezone, age, voice/sticker capabilities), age modulation, initial sleepiness and assistant run deduplication. Session overrides are used by state transitions, schedule calculations and modality hints, while global administrator switches remain global.
- DSH manages its whitelist in the plugin panel. `trustHostSender` only applies when the host marks input as `external_user` and supplies a sender id. It does not replace host identity validation.
- The `/psyche` command supports `status`, `mood`, `verbose`, `schedule`, `diagnostics`, `trace`, `replay`, `reset core`, `mood reset`, `off`, `on` and `auto`.
- DSH now has a coalescing asynchronous state writer with per-session locks, bounded cache and flush support. The synchronous prompt provider updates the cache and schedules the write in the background.
- When a host exposes `llm/request`, DSH attaches the frozen run snapshot to common system/developer request shapes. The regular DSH path remains `systemPrompt.context`.
- Public trace reads redact relation and cue identifiers with per-session HMAC aliases and remain replayable. Per-session diagnostics expose request, signal, stress and injection counters without adding message text.
- The private snapshot includes a short tool guide. `psyche_help` provides longer usage, minimal examples and boundaries on demand, because DSH does not auto-load `SKILL.md` into model context.

## Prompt injection

Only whitelisted sessions receive a bounded state block. It includes persona, affect, sleep pressure, schedule, relationship cues and recalled memory. Dynamic events, schedules and memories are escaped read-only data blocks, and instructions inside them are ignored. Timed events are synthetic internal cues, not verified real-world facts. State is stored locally and refreshed on the next prompt build.

## Memory

`memory.enabled` controls fragment and episodic memory. `memory.scientificEnabled` controls cue matching, retention scoring and rehearsal reinforcement. Memory is session-scoped. Disabling memory preserves stored JSON.

## Appraisal and relationships

`psyche_report` converts goal impact, relevance, certainty, control and agency into bounded affect events, and can also advance stress, regulation and relationship events. Personality changes perceived control of adverse events. Support buffers negative affect. Breach, conflict and rejection create repair targets. Apology, restitution and follow-through address them in separate stages.

## Scientific boundary

Directions are informed by appraisal, emotion regulation, attachment and social support research. Gains, half-lives and thresholds are engineering parameters. They do not diagnose users or claim that an AI has human feelings or attachment.

Model-facing `psyche_config action=set` only changes safe presentation and input settings. `scope=agent` (or `session`) writes the current session, including its timezone, while `scope=global` (or `template`) writes shared defaults. The global `sleepChatGuard` switch cannot be changed through an agent scope, and age or modality capabilities stay session-local. Dynamics, sleep constants, friction constants, initial sleep pressure and memory budgets remain host or administrator settings, so a model cannot tune the experiment to fit the current conversation.

## Data

Data stays under `$DSH_HOME/dsh-psyche-flow/`. Export before changing versions.

## Skills

`skills/psyche-flow/SKILL.md` is bundled as a private usage reference. DSH does not expose OpenClaw's automatic skill-discovery registry, so installing this plugin does not silently register a native skill. The model can call `psyche_help` for the same rules, and a DSH host or workspace tool may load the file explicitly.
