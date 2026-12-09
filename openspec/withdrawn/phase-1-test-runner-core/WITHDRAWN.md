# Withdrawn

- **Withdrawn:** 2026-12-08
- **Superseded by:** `openspec/changes/phase-0-honest-spine`
- **Evidence:** `AUDIT.md` (§1 R1-R8, §2 B9, §4 O2), `DECISIONS.md` (D1, D3, D7)

## Why this change is withdrawn

This change has **0 checked and 45 open tasks**, yet `PROGRESS.md:856` and `:996` declare "Phase 1 Test Runner Core ✅ COMPLETE". That contradiction is the reason it cannot be archived.

More fundamentally, its execution model is the source of the false green:

- test and hook functions are serialized with `fn.toString()` (`src/runtime/worker-entry.ts:591`, `:596`);
- the source is pasted inside a new arrow function instead of invoked (`:666-675`, `:692`);
- a throwing test is reported `passed` (`:739`);
- user hooks are never called, and `afterAll` is emitted twice (`:719-720`, `:743-744`);
- the normal response omits `PlanResponse.name` (`ipc.rs:126-132`), so the orchestrator rejects every normal plan (`worker.rs:292-298`).

Trying to "complete" this change by fixing the schema would expose the false green. The execution model has to be replaced, not finished. That replacement is `phase-0-honest-spine`.

## What happens to the content

- The full proposal, design, specs, and task inventory remain here and in git history.
- It is **not archived** and **not applied** to the main specs.
- The real runner is specified in `openspec/changes/phase-0-honest-spine/specs/real-module-execution/spec.md` and `specs/test-outcomes/spec.md`.
