# Retired: roadmap-section

- **Retired:** 2026-12-08
- **Originally added:** `openspec/changes/archive/2026-07-05-add-roadmap-to-landing-page`
- **Superseded by:** [`docs/roadmap.md`](../../../docs/roadmap.md) and the `claims-ledger` capability in [`phase-0-honest-spine`](../../changes/phase-0-honest-spine/specs/claims-ledger/spec.md)
- **Evidence:** [`AUDIT.md`](../../../AUDIT.md) §2 B4, B9, B10; §4 O1, O2, O4; [`DECISIONS.md`](../../../DECISIONS.md) D7, D8

## Why this spec is retired

The spec froze a point-in-time snapshot as a requirement:

- fixed completion percentages (Chromium 65%, Test Runner 35%, overall ~35%) that are not derived from any generated status;
- a "Hard Blockers" list that repeats the withdrawn Quick Wins/Test Runner Core plan;
- a nine-item "8 phases" roadmap whose Phase 0 and Phase 1 are the changes withdrawn on the same date;
- a data-freshness date of 2026-06-18, unrelated to the code at `c8ca71e`.

Keeping it would require a landing page to display numbers and phases the project no longer stands behind. Repairing it into an honest spec would be a rewrite of the capability, not a repair, and the honest roadmap source already exists at `docs/roadmap.md`.

It is **not** archived as complete and **not** kept in `openspec/specs/`. The specification content is preserved here and in git history.

## What replaces it

- `docs/roadmap.md` is the current roadmap. It describes phases, not fabricated percentages.
- The `claims-ledger` change requires any future progress display to derive from generated status with evidence links.
- The existing `landing-page/index.html` still contains the old roadmap section. Correcting or removing that section is tracked as claims-ledger work; this retirement does not declare the page fixed.

## Reinstatement rule

Do not move this spec back into `openspec/specs/`. If the landing page needs a roadmap capability again, write a focused OpenSpec change whose requirements derive progress from generated status and whose acceptance test fails on a hardcoded percentage.
