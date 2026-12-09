# Withdrawn

- **Withdrawn:** 2026-12-08
- **Superseded by:** `openspec/changes/phase-0-honest-spine`
- **Evidence:** `AUDIT.md` (§1 R18, §4 O2, §4 O4), `DECISIONS.md` (D7)

## Why this change is withdrawn

The change claims end-to-end trace and video wiring as complete, but the active two-phase runner does not use that path:

- `src/runtime/worker-entry.ts:614-654` (`runPlan`) returns only status/error/duration; it does not return `trace_data` or `video_paths`.
- `src/test_runner/executor.rs:418-419`, `:441-442`, and `:504-505` hardcode `trace_data: None` and `video_paths: None`.
- The wiring that exists in `executeTestFile` is used only for setup/teardown files, not for tests.

At withdrawal it has **34 checked and 8 open tasks**. The checked trace/video tasks are not true for the runner that actually executes tests.

The genuinely useful parts (keyboard implementations are present in all three engines; the assertion engine has five tests) are carried into the Phase 0 verification work rather than treated as proof that this change is complete.

## What happens to the content

- The full proposal, design, specs, and task inventory remain here and in git history.
- It is **not archived** and **not applied** to the main specs.
- The current executable plan is `openspec/changes/phase-0-honest-spine`.
