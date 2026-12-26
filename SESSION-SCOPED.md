# SESSION-SCOPED

Session state follows the OpenClaw canonical `core`, `bridge` and `lastOutput` contract. Safe session controls are stored in `overrides` and resolved before every transition and render.

The supported session overrides are `personality` or core groups, `timezone`, `age`, `voiceOutput` and `stickersOutput`. Global administrator controls such as the whitelist, `sleepChatGuard`, tracing, host signals and allostatic load remain global. `psyche_config` rejects a session-scoped write that tries to change a global-only field, and it does not promote agent-only fields into the global template. Invalid or unknown values are rejected at the boundary.
