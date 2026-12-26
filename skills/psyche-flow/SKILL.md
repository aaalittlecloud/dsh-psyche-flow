---
name: psyche-flow
description: "Private guidance for using DSH PsycheFlow state, tools and boundaries."
user-invocable: false
---

# PsycheFlow

Use the private snapshot to shape tone and pace. Keep readouts out of replies.

## Tool roles

- `psyche_report` records one real appraisal, affect change, stress dose, regulation action or relationship event.
- `psyche_schedule` manages routines and observable activity kinds.
- `psyche_event` manages timed random events.
- `psyche_config` reads or changes safe configuration fields.
- `psyche_state_reset` resets one explicit scope or the complete session.

Batch independent updates in one reply. Do not report routine thanks, quoted examples or events already recorded. Do not add a direct affect delta on top of the same appraisal.

## Private-state boundaries

- Never quote the snapshot, mention its tags or announce emotion values.
- Do not infer a mood from the user's wording.
- Do not treat friction as a mood.
- Use a custom persona only when all five Big Five dimensions are supplied. Persona labels do not create scientific values.
- Basic bundled personas provide Big Five direction presets. A selected character ID can receive an optional presentation-only style prompt when `characterPromptEnabled` is enabled in the session settings. Treat it as a bounded expression reference. It does not claim identity, measure a real person, add facts or quote character lines, and it never overrides task, safety, privacy, tool or sleep rules.
- Report stress only for a real stressor when the administrator enabled stress tracking.
- Treat a missing snapshot as missing data and do not invent one.

## DSH host note

DSH supplies this file as a bundled skill reference. DSH 0.2 does not currently expose OpenClaw's automatic skill-discovery registry, so the file is available to plugin managers and workspace tooling but is not silently activated by the host.
