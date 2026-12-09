# Withdrawn changes

This directory contains changes that were removed from the active OpenSpec set because they were not true, not complete, or superseded. They are **not** archived completions.

Each withdrawn change keeps a `WITHDRAWN.md` note with:

- the withdrawal date;
- the superseding change or decision;
- the evidence for withdrawing it;
- what happens to its content.

Rules:

1. Do not apply a withdrawn change's spec deltas to `openspec/specs/`.
2. Do not count its checked tasks as project progress.
3. Do not move a withdrawn change back to `openspec/changes/` wholesale. Extract a focused item into a new change with an executable acceptance test.

Withdrawn on 2026-12-08:

- `turbosheet-complete-dominance` — roadmap presented as a change (67/290).
- `phase-0-quick-wins` — trace/video end-to-end marked done while the active runner hardcodes `None` (34/42).
- `phase-1-test-runner-core` — 0/45 but declared complete; its string-evaluation model is the false-green source.

The evidence is in [`AUDIT.md`](../../AUDIT.md) and the decisions are in [`DECISIONS.md`](../../DECISIONS.md).
